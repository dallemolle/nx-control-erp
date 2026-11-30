# Auditoria legível

Data: 2026-11-29 · Status: aprovada para plano

Item 55 do [backlog](../../backlog.md) ("Valor anterior e novo da Auditoria são
difíceis de ler").

## Problema

A tela da Auditoria mostra o valor anterior e o novo como JSON cortado
(`truncate`), com o nome interno do campo (`custoPadraoKg`,
`statusAprovacao`) e, nos campos que apontam para outro registro, o código
(`contaBancariaId`, `parentId`). Não dá para abrir a linha nem saber qual
título ou cliente foi alterado: o "ID do registro" só sai no export. A tela
responde "quem e quando", mas o "o quê" pede export e conhecimento técnico, e
o Auditor (contador) não tem esse conhecimento.

Hoje há cerca de 107 chamadas de `registrarAuditoria` em 40 arquivos. O banco
de dev tem 329 registros com 90 nomes de campo distintos, 22 deles referências
(`bancoId`, `parentId`, `linhaIds`, `contaBancariaId`…), e valores aninhados
(tema da empresa, condições da operadora, listas de códigos da conciliação).

## Escopo (decisões do usuário)

- **Feito nesta entrega:**
  1. Lista com colunas **Registro** e **O que mudou** no lugar de "Valor
     anterior"/"Valor novo".
  2. **Painel lateral** ao clicar na linha, com o campo a campo.
  3. Nomes **buscados na hora** (nome atual do cadastro), sem mudar o banco
     nem as chamadas de `registrarAuditoria`.
  4. Exportação **legível + JSON**: CSV/Excel ganham "Registro" e "O que
     mudou" e mantêm ID e JSON no fim; o PDF fica só com o legível.
  5. Ajuda da Auditoria atualizada.
- **Descartado:**
  - Gravar o nome da época na auditoria (nova coluna preenchida em todas as
    chamadas): registros antigos ficariam sem nome e toda chamada mudaria. A
    tela mostra o nome de hoje; quem renomeia vê o nome novo nos registros
    antigos, e a própria renomeação aparece no histórico.
  - Página própria por registro (`/auditoria/<id>`).
  - Filtrar a Auditoria por registro (ex.: "tudo do título NF 123").
  - Linha que expande na lista (o usuário escolheu o painel lateral).

## Tela

### Lista

Colunas: Data/hora · Usuário · Filial · Entidade · Ação · **Registro** ·
**O que mudou**.

- **Registro:** o nome do que foi alterado ("Fruta Açaí", "NF 123 · Mercado
  Sol", "Sicredi · ag. 0101 · cc 12345"). Registro que não existe mais: o
  nome guardado no próprio log (ver "Registro excluído"); senão "Registro
  excluído".
- **O que mudou** (uma linha, sem cortar no meio de palavra):
  - um campo alterado → `Rótulo: antes → depois` (ex.: "Custo padrão (kg):
    R$ 2,10 → R$ 2,30");
  - vários → "N campos alterados";
  - criação (`valorAnterior` nulo e `valorNovo` com campos) → "Criado";
  - sem campos (ação autoexplicativa como Estornar, Inativar) → "—".
- A linha inteira é clicável (e acessível por teclado: botão na célula
  Registro com `aria-label`), e abre o painel.

### Painel lateral

Construído com o `Dialog` já existente (`src/components/ui/dialog.tsx`),
posicionado à direita, largura de painel, rolagem interna.

- **Cabeçalho:** entidade e nome do registro; link "Abrir" quando houver tela
  que abre aquele registro (ver "Links"); ação; usuário; data/hora em Brasília;
  filial.
- **Tabela Campo | Antes | Depois**, uma linha por campo alterado, na ordem em
  que os campos aparecem no log. Na criação, sem a coluna "Antes". Valor ausente
  aparece como "—".
- **Valores aninhados:** achatados em caminhos, e só o que mudou aparece:
  - objeto → rótulo com o caminho ("Cores claras · Primária");
  - lista de objetos com chave natural (ex.: `modalidade` nas condições da
    operadora, `numero` nas parcelas) → itens casados pela chave ("Débito ·
    Taxa: 1,5% → 1,4%"); item só de um lado → "incluído"/"removido";
  - lista de objetos sem chave natural → casados pela posição;
  - lista de códigos (`linhaIds`, `lancamentoIds`) → "2 linhas do extrato"
    na lista; no painel, uma linha por item com o nome (data · descrição ·
    valor);
  - lista de valores simples → texto separado por vírgula.
- O detalhe dos 50 registros da página é montado no servidor e passado ao
  componente cliente; abrir o painel não faz nova requisição.

## Rótulos e formatação

### Dicionário de campos

`src/lib/auditoria/campos.ts`:

- Cada campo: `rotulo` e `tipo`. Tipos: `texto`, `moeda`, `kg`,
  `percentual`, `numero`, `data` (data de calendário, sem fuso),
  `dataHora` (instante, Brasília), `booleano` (Sim/Não), `opcao` (mapa de
  código → rótulo, ex.: status, tipo, perfil, classificação fiscal),
  `referencia` (entidade apontada, ex.: `bancoId` → `Banco`), `listaDeReferencias`,
  `cor` (hex), `objeto`.
- Campos comuns definidos uma vez (`nome`, `status`, `valor`, `descricao`,
  `contaBancariaId`, `categoriaFinanceiraId`, `ativo`…); sobreposição por
  entidade quando o sentido muda (ex.: `Titulo.parcelas` = "Nº de parcelas",
  número; `UsuarioEmpresaFilial.filialId` = "Filial").
- Rótulos de opção reaproveitam os que as telas já usam, quando existirem
  (status da parcela, da baixa, da OP etc.); onde não houver, ficam no
  dicionário.
- **Campo sem rótulo:** não some. Aparece com o nome separado em palavras
  ("custo padrao kg") e o valor como texto. Um teste lista os campos
  conhecidos (os encontrados nas chamadas de `registrarAuditoria` e no banco
  de dev) e falha se algum não tiver rótulo, como já faz o teste de
  `rotulos.ts`.
- Valores vindos do diff: datas chegam como string ISO, Decimal como string,
  números como número. A formatação aceita os dois.

### Funções puras

Em `src/lib/auditoria/` (sem banco, testadas isoladamente):

- `linhasDoRegistro(log, nomes)` → linhas do painel (`{ rotulo, antes,
  depois }`, já formatados, ou com itens de lista para referências).
- `resumoDoRegistro(log, nomes)` → texto da coluna "O que mudou".
- `textoDasMudancas(log, nomes)` → texto completo da exportação
  ("Banco: Sicredi → Banco do Brasil; Agência: 0101 → 2233").
- `nomes` é um mapa `entidade → id → nome` (e, para o registro alterado,
  `link` opcional), preenchido pelo serviço.

## Nomes buscados no servidor

`src/server/services/auditoriaNomes.ts` (nome definido no plano):

1. Recebe os logs (página ou export).
2. Junta os códigos por entidade: o `entidadeId` de cada log e os valores dos
   campos `referencia`/`listaDeReferencias` dos dois lados.
3. Uma consulta por tabela (`findMany` com `id in [...]`), **sempre filtrada
   pela empresa da sessão** (direto ou pela filial), para um código nunca
   revelar nome de outra empresa. No export, a lista de ids vai em lotes.
4. Cada entidade tem a sua regra de nome:
   - cadastros com `nome` → o nome (Fruta, Cliente, Fornecedor, Safra,
     Categoria, Centro, Projeto, Insumo, Produto, Local, Talhão, Banco,
     Filial, Operadora…);
   - Empresa → nome fantasia ou razão social;
   - Título → "documento · contraparte";
   - Parcela → "documento · parcela N/total";
   - Baixa → nome da parcela;
   - Conta bancária → "banco · ag. X · cc Y";
   - Lançamento bancário e linha do extrato → "data · descrição · valor";
   - OP, pedido, recepção, entrega → número/lote com a contraparte quando
     houver;
   - Usuário (vínculo) e login → nome da pessoa;
   - Acesso à filial → "pessoa · filial";
   - Orçamento, orçamento da safra, cenário, configuração → descrição curta
     (ex.: "Categoria X · 11/2026"); detalhes no plano.
5. **Registro excluído:** sem achado no banco, usa `nome`, `documento` ou
   `descricao` do próprio log (`valorAnterior` ou `valorNovo`); senão
   "Registro excluído" (no painel, com o código abaixo em texto apagado).
   Referência não achada em campo: "(excluído)".

### Links

Só onde uma tela abre aquele registro:

- Título e parcela → `/financeiro/contas-a-pagar` ou `/contas-a-receber`
  com `?titulo=<id>` (já existe, item 21);
- Ordem de produção → `/producao/processamento/<numero>`;
- Pedido de venda → `/vendas/pedidos/<numero>`;
- Tema da empresa → `/empresas/<id>/tema`.

Cadastros não têm link: a tela deles é uma lista sem abrir um item.

## Exportação

`auditoria/export/route.ts` usa o mesmo serviço de nomes e as mesmas funções:

- **CSV e Excel:** Data/hora · Usuário · Filial · Entidade · **Registro** ·
  Ação · **O que mudou** · ID do registro · Valor anterior (JSON) · Valor
  novo (JSON).
- **PDF:** Data/hora · Usuário · Filial · Entidade · Registro · Ação · O que
  mudou. O comentário de `LIMITE_PDF_AUDITORIA` passa a falar do texto, não
  do JSON; o limite fica.

## Ajuda

`src/ajuda/auditoria/index.tsx`:

- Roteiro `quem-alterou`: os passos "Leia o valor anterior" e "Leia o valor
  novo" viram "Abra o registro" e "Leia campo a campo", com a cena da lista
  nas colunas novas e o painel simulado.
- Roteiro `exportar`, passo "Escolha o formato": explicar as colunas legíveis
  e que CSV/Excel trazem também o JSON e o ID.
- A cena da tabela (colunas "Valor anterior"/"Valor novo") passa às colunas
  novas; o teste da ajuda acompanha.
- A "seção 8.4 do manual" citada no backlog não existe mais no repositório
  (o Passo a passo foi aposentado em 2026-11-21); nada a mudar ali.
- Backlog: item 55 marcado como feito, com o resumo.

## Testes

- Funções puras: cada tipo de campo; campo sem rótulo; criação; nada
  alterado; objeto aninhado (tema); lista de objetos com chave (condições) e
  sem chave; lista de códigos; referência resolvida e não resolvida; registro
  excluído com e sem nome no log.
- Dicionário: todo campo conhecido tem rótulo.
- Serviço de nomes (banco de teste): resolve as entidades principais; não
  devolve nome de registro de outra empresa; lote no export.
- Página/export: o export tem as colunas novas nos três formatos.
- Ajuda: o teste existente da Auditoria.
- Conferência no navegador com registros de Cliente (dados bancários), Título,
  Conciliação (listas de códigos) e Tema (objeto aninhado).

## Riscos

- **Campos novos sem rótulo:** quem criar um campo novo em
  `registrarAuditoria` precisa pôr o rótulo; o fallback evita sumir e o teste
  pega os conhecidos, mas não os futuros. Comentário em `registrar.ts`
  apontando o dicionário.
- **Export grande:** até 10.000 logs viram algumas consultas extras em lote;
  aceitável para um export.
