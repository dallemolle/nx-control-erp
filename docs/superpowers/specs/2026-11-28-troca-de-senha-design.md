# Troca e redefinição de senha

Data: 2026-11-28 · Status: implementada (2026-11-28)

Item 43 do [backlog](../../backlog.md), seção Administração ("Não há troca nem
redefinição de senha").

## Problema

A senha é definida pelo Administrador ao cadastrar o usuário e nunca mais
muda (`criarUsuarioEVincular` é o único lugar que grava `senhaHash`). A pessoa
não troca a própria senha, o Administrador não consegue redefini-la e não há
"Esqueci minha senha". Uma senha que vazou não tem como ser trocada, e quem
esquece a senha só volta a entrar se alguém mexer direto no banco.

## Escopo (decisão do usuário)

- **Feito nesta entrega:** (1) "Minha conta": a pessoa troca a própria
  senha informando a atual; (2) "Redefinir senha" na tela de Usuários, com
  senha temporária e troca obrigatória no próximo login; (3) troca
  obrigatória também no primeiro login de um usuário novo.
- **Backlog (item 67):** "Esqueci minha senha" por email. O sistema não envia
  email hoje: é preciso escolher e configurar um provedor, um token com
  validade e a tela de nova senha.
- **Descartado nesta entrega:** limite de tentativas na senha atual. O login
  também não tem esse limite, então os dois devem ser tratados juntos se um
  dia entrarem.

## Regras

### Quem redefine (decisão do usuário: "só quem administra todas")

A mesma pessoa pode ter vínculo com empresas de clientes diferentes, e
qualquer Administrador consegue vincular um email que já existe sem saber a
senha. Se qualquer Administrador pudesse redefinir, o Administrador da
empresa A vincularia o email de alguém da empresa B, redefiniria a senha e
entraria na B como essa pessoa.

Regra: o Administrador só redefine a senha de quem tem **todos** os vínculos
(ativos ou não, em empresa ativa ou não) em empresas onde ele mesmo é
Administrador com vínculo ativo. Se a pessoa também acessa uma empresa que
ele não administra, a ação é recusada com a mensagem:

> Este usuário também acessa empresas que você não administra. Ele mesmo deve
> trocar a senha em Minha conta.

Não se redefine a própria senha por essa ação (para isso existe Minha
conta). Os vínculos inativos contam, porque reativar o
vínculo ou a empresa devolveria o acesso a quem tomou a conta (decisão do
usuário na revisão final).

### Senha temporária (decisão do usuário: "o sistema gera")

- Gerada pelo servidor com `crypto.randomInt`: 12 caracteres de um alfabeto
  sem os ambíguos (`0 O o 1 l I`), misturando maiúsculas, minúsculas e
  dígitos.
- Devolvida **uma única vez** à tela, que a mostra com o botão Copiar e o
  aviso "Esta senha não aparece de novo". Só o hash fica gravado.
- Marca `trocarSenha = true`.

### Troca obrigatória (decisão do usuário: inclusive o usuário novo)

- `criarUsuarioEVincular` cria o usuário **novo** com `trocarSenha = true`.
  O vínculo de um email que já existe não mexe na senha nem no campo.
- Os usuários que já existem não são marcados pela migration.
- Com `trocarSenha`, a pessoa só acessa `/minha-conta` (e Sair) até trocar a
  senha.

### Troca da própria senha

- Pede a senha atual, a nova e a confirmação.
- A nova senha precisa ter ao menos 8 caracteres (a mesma regra do cadastro)
  e ser diferente da atual. A confirmação precisa ser igual à nova.
- Senha atual errada: "Senha atual incorreta" (sem detalhar mais).
- Grava o hash novo, `trocarSenha = false` e `senhaAlteradaEm = agora`.

### Sessões

- Quando a senha muda (troca ou redefinição), **todas as sessões emitidas
  antes da mudança caem** na próxima requisição.
- Quem trocou a própria senha continua logado: a action termina com um
  `signIn` usando a senha nova, que emite um token novo.
- As chaves de API não mudam: são credenciais separadas e já têm a própria
  revogação.

### Auditoria

- Entidade `Usuario`, ações `TROCAR_SENHA` (a própria pessoa) e
  `REDEFINIR_SENHA` (o Administrador), com rótulos "Trocar senha" e "Redefinir
  senha" em `src/lib/auditoria/rotulos.ts`. O teste de rótulos já exige isso.
- Uma linha para **cada empresa ativa** da pessoa (`empresaId` da empresa,
  `filialId` nulo), para que o Administrador de cada uma veja a mudança na
  Auditoria. Na redefinição entra sempre também a empresa de quem redefine
  (mesmo com o vínculo da pessoa inativo nela). Na troca da própria senha,
  sem nenhum vínculo ativo, grava uma linha com `empresaId` nulo.
- Na redefinição, a pessoa precisa ter vínculo (ativo ou não) com a empresa
  de quem redefine; senão, "Usuário não encontrado".
- `valorNovo` traz só `{ email, trocarSenha }`. **Nunca** a senha nem o hash.

## Desenho

### Dados

Migration em `Usuario`:

- `trocarSenha Boolean @default(false)`
- `senhaAlteradaEm DateTime?`

### Sessão (`src/server/auth/config.ts`)

- O callback `jwt` já grava `token.id` e passa a gravar `token.emitidoEm`
  (segundos) **só no login**. O `iat` do Auth.js não serve: ele é renovado
  sempre que o token é regravado, e uma sessão antiga ganharia um `iat` novo.
- O callback `session` (que já relê o usuário a cada requisição) passa a:
  - invalidar a sessão (como faz com o usuário inativo) quando
    `senhaAlteradaEm` é posterior à emissão do token. A comparação fica numa
    função pura `tokenAnteriorASenha(emitidoEm, senhaAlteradaEm)`, que
    compara em segundos (`Math.floor(ms / 1000) > emitidoEm`) para o token
    emitido no mesmo segundo da troca continuar valendo. Token sem
    `emitidoEm` (de antes desta versão) cai só se a senha já mudou;
  - expor `session.user.trocarSenha` (tipo em `src/server/auth/types.d.ts`).

### Serviço (`src/server/services/senha.ts`, novo)

- `trocarPropriaSenha(usuarioId, { atual, nova })`.
- `redefinirSenha(sessao, usuarioId): Promise<{ senhaTemporaria: string }>`:
  exige `usuario:gerenciar`, aplica a regra "quem administra todas" e recusa
  a própria conta.
- `podeRedefinirSenha(sessao, usuarioId): Promise<{ pode: true } | { pode:
  false; motivo: string }>`: a mesma regra, usada também pela tela para
  desabilitar a opção e mostrar o motivo.
- `gerarSenhaTemporaria()`: pura, testável (tamanho e alfabeto).
- A escrita (hash, campos e auditoria) fica numa transação. O hash é
  calculado antes da transação para não segurá-la durante o bcrypt.

Schemas em `src/lib/schemas/usuario.ts`: `trocarSenhaSchema` (atual, nova,
confirmação, com `refine` para "as senhas não conferem" e "a nova senha deve
ser diferente da atual").

### Redirecionamento

- `requireUsuarioAutenticado` (`src/server/auth/sessao.ts`) passa a mandar
  para `/minha-conta` quando `trocarSenha` está marcado. Por isso
  `requireSessaoAtiva`, as páginas de seleção de empresa e filial e as
  actions do dashboard ficam fechadas até a troca.
- `/minha-conta` usa uma variante que **não** redireciona
  (`requireUsuarioAutenticado({ permitirTrocaPendente: true })`), senão cairia
  em loop.
- A action `entrar` do login continua mandando para `/selecionar-empresa`. O
  redirecionamento acima já leva a pessoa para `/minha-conta`.
- Depois da troca obrigatória, a action leva para `/selecionar-empresa`.

### Telas

- **`/minha-conta`** (`src/app/minha-conta/`, página de topo como
  `/selecionar-empresa`, sem o layout do dashboard):
  - nome e email só para leitura;
  - formulário "Trocar senha" (atual, nova e confirmação) com
    `useFormularioDaAcao`;
  - na troca obrigatória: aviso no topo "Defina uma senha nova para continuar"
    e nenhum link além de Sair. Fora dela: link "Voltar".
  - Sucesso sem troca obrigatória: mensagem "Senha alterada" e as outras
    sessões encerradas.
- **Menu do usuário** (`src/app/(dashboard)/layout.tsx`): item "Minha conta"
  junto de Trocar empresa e Trocar filial.
- **Usuários** (`src/app/(dashboard)/usuarios/`): opção "Redefinir senha" na
  linha:
  - desabilitada na própria linha e quando `podeRedefinirSenha` diz que não,
    com o motivo à mostra;
  - confirmação ("A senha atual de <nome> deixa de valer e as sessões dele
    são encerradas");
  - depois, um diálogo com a senha temporária, o botão Copiar e o aviso de
    que ela não aparece de novo.

### Ajuda e documentação

- `src/ajuda/usuarios/roteiros.ts`: a dica do passo "Defina a senha inicial"
  passa a dizer que a pessoa troca a senha no primeiro acesso, e entra um
  roteiro novo `redefinir-senha` com cenas e alvos.
- Manual (fora do repositório), seção 8.3: atualizar à mão. Lembrar o
  usuário na entrega.
- `docs/backlog.md`: o item 43 passa a "Feito" e entra o item 67 ("Esqueci
  minha senha" por email).

## Testes

- `gerarSenhaTemporaria`: tamanho, alfabeto, sem caracteres ambíguos.
- `tokenAnteriorASenha`: sem `senhaAlteradaEm`, token antes, mesmo segundo,
  depois.
- `trocarPropriaSenha`: senha atual errada recusa e não grava; sucesso grava o
  hash, zera `trocarSenha`, preenche `senhaAlteradaEm`; auditoria por empresa
  ativa sem senha nem hash.
- `redefinirSenha`: sem permissão recusa; própria conta recusa; usuário com
  vínculo ativo em empresa não administrada recusa; vínculo inativo em outra
  empresa não impede; sucesso marca `trocarSenha` e a senha devolvida
  confere com o hash.
- `criarUsuarioEVincular`: usuário novo nasce com `trocarSenha`; vincular um
  email que já existe não mexe no campo.
- Conferência no navegador:
  - cadastrar usuário, primeiro login cai em Minha conta, não dá para sair
    dela sem trocar;
  - redefinir senha e ver a sessão antiga da pessoa cair;
  - trocar a própria senha e continuar logado;
  - a opção desabilitada para quem está em outra empresa.
