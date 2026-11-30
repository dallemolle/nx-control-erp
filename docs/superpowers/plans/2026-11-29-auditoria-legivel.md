# Auditoria legível — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a Auditoria mostra o nome do registro alterado e o "o que mudou" em português, com painel lateral campo a campo e exportação legível (item 55 do backlog).

**Architecture:** um dicionário de campos e funções puras em `src/lib/auditoria/` transformam `valorAnterior`/`valorNovo` em linhas legíveis, usando um mapa de nomes que um serviço novo monta com uma consulta por tabela (sempre filtrada pela empresa). A página monta tudo no servidor e passa as linhas prontas a um componente cliente com o painel; o export usa as mesmas funções.

**Tech Stack:** Next.js (App Router, server components), Prisma 7 com `@prisma/adapter-pg`, Base UI Dialog, Vitest (testes de serviço contra o banco local).

**Spec:** [docs/superpowers/specs/2026-11-29-auditoria-legivel-design.md](../specs/2026-11-29-auditoria-legivel-design.md)

## Global Constraints

- Nenhuma mudança no schema do banco nem nas chamadas de `registrarAuditoria`.
- Todo texto de tela, exportação e ajuda em pt-BR.
- Moeda "R$ 1.234,56"; kg "1.234,5 kg"; percentual "1,5%"; Sim/Não; vazio/ausente "—".
- Data de calendário (`data`, ISO à meia-noite UTC) formatada pelas partes UTC ("09/11/2026", nunca 08/11); instante (`dataHora`) no fuso `America/Sao_Paulo`.
- Toda busca de nome filtrada pela empresa da sessão (direto, pela filial ou pelo vínculo). `Banco` é global e não precisa de filtro.
- Campo sem rótulo nunca some: rótulo = nome separado em palavras, valor como texto.
- Página: o painel não faz requisição; o detalhe dos 50 registros vem pronto do servidor.
- Antes de mexer em código do Next, ler o guia relevante em `node_modules/next/dist/docs/` (AGENTS.md).
- Arquivos CRLF: ver a memória "Armadilhas do ambiente dev" se um diff mostrar o arquivo inteiro mudado.

## Review Focus

1. `false` e `0` aparecem como "Não" e "0" (ou "R$ 0,00"), nunca "—": teste em Task 1.
2. Decimal gravado como string (`"1000.5"`) num campo `moeda` sai "R$ 1.000,50": teste em Task 1.
3. Data `"2026-11-09T00:00:00.000Z"` num campo `data` sai "09/11/2026", não 08/11: teste em Task 1.
4. Campo que existia em log antigo e não existe mais no código (ex.: `Empresa.corPrimaria`, `cnpj` x `cnpjCpf`) tem rótulo ou cai no fallback sem quebrar: teste em Task 2.
5. Tema da empresa (objeto com dezenas de folhas, quase todas iguais) mostra só as folhas que mudaram, e a lista de cores `graficos` compara por posição: teste em Task 2.

---

### Task 1: Dicionário de campos e formatação de valores

**Files:**
- Create: `src/lib/auditoria/campos.ts`
- Create: `src/lib/auditoria/valores.ts`
- Test: `src/lib/auditoria/campos.test.ts`, `src/lib/auditoria/valores.test.ts`
- Modify: `src/server/audit/registrar.ts` (só o comentário apontando o dicionário)

**Interfaces:**
- Produces:
  ```ts
  // campos.ts
  export type TipoCampo =
    | "texto" | "moeda" | "kg" | "percentual" | "numero" | "data" | "dataHora"
    | "booleano" | "opcao" | "referencia" | "listaDeReferencias" | "cor" | "objeto";
  export type DefinicaoCampo = {
    rotulo: string;
    tipo: TipoCampo;
    opcoes?: Readonly<Record<string, string>>;   // tipo "opcao"
    entidade?: string;                            // "referencia"/"listaDeReferencias": chave de resolvedor (Task 3), ex. "Banco", "LinhaExtrato"
    chave?: string;                               // "objeto" que é lista de objetos: campo que casa itens (ex. "modalidade")
    campos?: Readonly<Record<string, DefinicaoCampo>>; // filhos de "objeto"
  };
  export const CAMPOS_COMUNS: Readonly<Record<string, DefinicaoCampo>>;
  export const CAMPOS_POR_ENTIDADE: Readonly<Record<string, Readonly<Record<string, DefinicaoCampo>>>>;
  export function definicaoDoCampo(entidade: string, campo: string): DefinicaoCampo & { conhecido: boolean };
  export function rotuloPorPalavras(campo: string): string; // "custoPadraoKg" → "custo padrao kg"
  // valores.ts
  export function formatarValorDoCampo(valor: unknown, definicao: DefinicaoCampo): string; // não trata referência (Task 2)
  ```

- [ ] **Step 1: Testes de `valores.test.ts`**

  `formatarValorDoCampo` com: `moeda` 2.1 → "R$ 2,10", `"1000.5"` → "R$ 1.000,50", 0 → "R$ 0,00"; `kg` 1234.5 → "1.234,5 kg"; `percentual` 1.5 → "1,5%"; `booleano` false → "Não", true → "Sim"; `data` "2026-11-09T00:00:00.000Z" → "09/11/2026"; `dataHora` "2026-11-21T12:15:40.000Z" → "21/11/2026 09:15:40"; `opcao` com `{ PENDENTE: "Pendente" }` → "Pendente" e código desconhecido "XPTO" → "XPTO"; `cor` "#1f4d2e" → "#1f4d2e"; `numero` 0 → "0"; `null`/`undefined` em qualquer tipo → "—"; `texto` "" → "—".

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/lib/auditoria/valores.test.ts` → FAIL (módulo não existe).

- [ ] **Step 3: Implementar `valores.ts`** com `Intl.NumberFormat("pt-BR")`; `data` pelas partes UTC; `dataHora` com o mesmo formato de `formatarData` da página (`dateStyle: "short", timeStyle: "medium"`, Brasília) — exportar esse formatador daqui e usar na página na Task 4.

- [ ] **Step 4: Testes de `campos.test.ts`**

  - `definicaoDoCampo("Fruta", "custoPadraoKg")` → `{ rotulo: "Custo padrão (kg)", tipo: "moeda", conhecido: true }`.
  - `definicaoDoCampo("Titulo", "parcelas").rotulo` === "Nº de parcelas" e `tipo` "numero"; `definicaoDoCampo("Cliente", "nome").rotulo` === "Nome" (vem de `CAMPOS_COMUNS`).
  - `definicaoDoCampo("Cliente", "bancoId")` → `tipo: "referencia", entidade: "Banco"`; `definicaoDoCampo("Conciliacao", "linhaIds")` → `tipo: "listaDeReferencias", entidade: "LinhaExtrato"`.
  - `definicaoDoCampo("Fruta", "campoInventado")` → `{ rotulo: "campo inventado", tipo: "texto", conhecido: false }`.
  - **Cobertura:** constante `CAMPOS_CONHECIDOS: [entidade, campo][]` no teste com todos os pares abaixo, e `expect(pares.filter(([e, c]) => !definicaoDoCampo(e, c).conhecido)).toEqual([])`.
    Pares encontrados no banco de dev (2026-11-29):
    `Cliente`: nome,email,cnpjCpf,contato,telefone,conta,agencia,bancoId,titularConta,meioPagamento,tipoContaTerceiro,chavePix,tipoChavePix,municipio,canalVenda,enderecoEntrega,retiraNaPropriedade,classificacaoFiscalPadrao ·
    `Fornecedor`: nome,email,cnpjCpf,contato,telefone,chavePix,tipoChavePix,meioPagamento,conta,agencia,bancoId,titularConta,tipoContaTerceiro ·
    `CategoriaFinanceira`: nome,tipo,parentId · `CentroCusto`: nome,codigo,parentId · `CentroLucro`: nome,codigo ·
    `Safra`: nome,status,dataFim,dataInicio · `Projeto`: nome,codigo,status ·
    `ContaBancaria`: tipo,conta,moeda,agencia,bancoId,saldoInicial ·
    `Titulo`: tipo,parcelas,documento,classificacaoFiscal ·
    `Baixa`: parcelaId,valorPago,statusAprovacao,lancamentoBancarioId,motivoRejeicao ·
    `Filial`: cnpj,nome,cnpjCpf · `UsuarioEmpresaFilial`: temAcesso,podeAlterar,filialId ·
    `LancamentoBancario`: data,tipo,valor,origem,filialId,descricao,usuarioId,contaBancariaId,categoriaFinanceiraId,safraId,projetoId,centroCustoId,centroLucroId,conciliado,tipoComprovante,numeroComprovante,classificacaoFiscal,contaOrigemId,contaDestinoId,transferenciaId ·
    `CenarioEstrategico`: taxaJurosAnual,crescimentoCustos,crescimentoReceita,capexPercentualReceita,novoEndividamentoAnual ·
    `Orcamento`: valor · `OrcamentoSafra`: valor · `UsuarioEmpresa`: email,perfil,usuarioId,ativo ·
    `Conciliacao`: status,lancamentoBancarioId,linhaIds,lancamentoIds,grupoConciliacaoId ·
    `Empresa`: razaoSocial,corPrimaria,ativo,cnpj,moedaPadrao,nomeFantasia,tema,cnpjCpf ·
    `Insumo`: nome,unidade,custoUnitario ·
    `ExtratoImportado`: linhasNovas,nomeArquivo,totalLinhas,contaBancariaId,linhasIgnoradas ·
    `ConfiguracaoProducao`: toleranciaBalancoMassa,categoriaCompraFrutoId,prazoPagamentoProdutorDias ·
    `RecepcaoFruto`: lote,origem,precoKg,tituloId,liquidoKg,valorTotal,status,motivo ·
    `GrupoConciliacao`: linhaIds,totalLinhas,lancamentoIds,totalLancamentos,lancamentoDiferencaId ·
    `AjusteEstoque`: lote,motivo,observacao,quantidadeKg · `Lote`: localId ·
    da ajuda: `Fruta`: custoPadraoKg · `OperadoraCartao`: condicoes.
    **Além desses**, percorrer as ~107 chamadas de `registrarAuditoria` em `src/server` (objetos `anterior`/`novo`, inclusive os montados em variáveis/funções `auditar` locais) e acrescentar ao teste e ao dicionário todo campo que faltar (OP, pedido, entrega, lote, produto, talhão, local, configuração de produção, operadora, usuário, anexo, chave de API, saldo informado, estornos, dispensa de rejeição etc.).

- [ ] **Step 5: Rodar e ver falhar** — `npx vitest run src/lib/auditoria/campos.test.ts` → FAIL.

- [ ] **Step 6: Implementar `campos.ts`**

  - Opções reaproveitam os `ROTULOS_*` de `src/lib/schemas/enums.ts`, `src/lib/schemas/usuario.ts` (`ROTULOS_PERFIL`), `src/lib/producao/*`; status sem mapa existente (aprovação da baixa, conciliação, origem do lançamento, meio de pagamento, tipo de chave Pix…) ganham mapa aqui, com o rótulo que a tela correspondente usa (procurar o texto na tela antes de inventar).
  - Tipos: conferir no `schema.prisma` e no formulário se um número é moeda, kg, percentual (ex.: `taxaPercentual`, `toleranciaBalancoMassa`, `taxaJurosAnual`) ou contagem.
  - `entidade` das referências usa as chaves de resolvedor da Task 3: `Banco`, `ContaBancaria`, `CategoriaFinanceira`, `CentroCusto`, `CentroLucro`, `Safra`, `Projeto`, `Filial`, `Usuario`, `Parcela`, `Titulo`, `LancamentoBancario`, `LinhaExtrato`, `GrupoConciliacao`, `LocalArmazenamento`, `Lote`, `Fruta`, `Produto`, `Insumo`, `Talhao`, `Cliente`, `Fornecedor`, `OperadoraCartao`. `parentId` aponta para a própria entidade (sobreposição em `CategoriaFinanceira` e `CentroCusto`); `lancamentoIds` → `LancamentoBancario`.
  - `OperadoraCartao.condicoes`: `tipo: "objeto"`, `chave: "modalidade"`, filhos `modalidade` (opção, `ROTULOS_MODALIDADE_CARTAO`), `parcelasDe`, `parcelasAte`, `taxaPercentual` (percentual), `prazoDias`. `Empresa.tema`: `tipo: "objeto"` com filhos para `nome`, `raio`, `cores` (`claro` = "Cores claras", `escuro` = "Cores escuras", cada cor `tipo: "cor"` com rótulo em português: primária, fundo, texto…), `fontes`; filho sem definição cai no fallback.

- [ ] **Step 7: Comentário em `registrar.ts`** acima de `registrarAuditoria`: "Campo novo em anterior/novo? Ponha rótulo e tipo em src/lib/auditoria/campos.ts (o teste lista os conhecidos)."

- [ ] **Step 8: Rodar** — `npx vitest run src/lib/auditoria` → PASS.

- [ ] **Step 9: Commit** — `git commit -m "feat: dicionário de campos da Auditoria (item 55)"`.

---

### Task 2: Mudanças legíveis de um registro (funções puras)

**Files:**
- Create: `src/lib/auditoria/mudancas.ts`
- Test: `src/lib/auditoria/mudancas.test.ts`

**Interfaces:**
- Consumes: `definicaoDoCampo`, `formatarValorDoCampo`, `DefinicaoCampo` (Task 1).
- Produces:
  ```ts
  export type LogParaLeitura = {
    entidade: string; entidadeId: string; acao: string;
    valorAnterior: unknown; valorNovo: unknown;   // Json do Prisma
  };
  export type NomesDaAuditoria = {
    nomes: Record<string, Record<string, string>>; // chave de resolvedor → id → nome
    links: Record<string, Record<string, string>>; // chave de resolvedor → id → href
  };
  export type ItemDaMudanca = { id: string; nome: string };
  export type Mudanca = {
    rotulo: string;                 // "Banco", "Débito · Taxa", "Cores claras · Primária"
    antes: string | null;           // null = sem coluna "Antes" (criação)
    depois: string;
    itens?: { antes: ItemDaMudanca[]; depois: ItemDaMudanca[] }; // só listaDeReferencias
  };
  export type RegistroDaAuditoria = { nome: string; excluido: boolean; link?: string };
  export function entidadeDoRegistro(entidade: string): string; // "Conciliacao" → "LinhaExtrato"; demais → a própria
  export function referenciasDoLog(log: LogParaLeitura): Map<string, Set<string>>; // inclui entidadeDoRegistro(entidade) → entidadeId
  export function ehCriacao(log: LogParaLeitura): boolean;
  export function mudancasDoRegistro(log: LogParaLeitura, n: NomesDaAuditoria): Mudanca[];
  export function resumoDoRegistro(log: LogParaLeitura, n: NomesDaAuditoria): string;
  export function textoDasMudancas(log: LogParaLeitura, n: NomesDaAuditoria): string;
  export function registroDaAuditoria(log: LogParaLeitura, n: NomesDaAuditoria): RegistroDaAuditoria;
  ```

- [ ] **Step 1: Testes** (logs montados à mão; `n` com nomes fixos):

  - `ehCriacao`: `valorAnterior: null` e `valorNovo` com campos → true; `{}`/`{}` → false.
  - Edição de Fruta `custoPadraoKg` 4 → 4.2: `mudancasDoRegistro` = `[{ rotulo: "Custo padrão (kg)", antes: "R$ 4,00", depois: "R$ 4,20" }]`; `resumoDoRegistro` = "Custo padrão (kg): R$ 4,00 → R$ 4,20".
  - Cliente com `bancoId` A → B e `agencia` "0101" → "2233", nomes `{ Banco: { A: "Sicredi", B: "Banco do Brasil" } }`: resumo "2 campos alterados"; `textoDasMudancas` = "Banco: Sicredi → Banco do Brasil; Agência: 0101 → 2233".
  - Referência sem nome no mapa → "(excluído)"; referência `null` → "—".
  - Criação (`CategoriaFinanceira`, novo `{ nome, tipo, parentId }`): todas as `Mudanca` com `antes: null`; resumo "Criado"; texto "Nome: Taxas de cartão; Tipo: Despesa; Categoria pai: <nome>".
  - Sem campos (`INATIVAR` com `{}`/`{}` ou ambos null) → `[]`, resumo "—", texto "".
  - Operadora: `condicoes` com DEBITO 1,5 → 1,4 e prazo igual → uma `Mudanca` `{ rotulo: "Débito · Taxa", antes: "1,5%", depois: "1,4%" }`; item só no novo (CREDITO) → `{ rotulo: "Crédito", antes: "—", depois: "incluído" }`; item só no anterior → `depois: "removido"`.
  - Tema: anterior/novo iguais exceto `cores.claro.primaria` e `graficos[1]` → exatamente duas mudanças, rótulos "Cores claras · Primária" e "Cores claras · Gráficos · 2"; resumo "2 campos alterados". (Review Focus 5)
  - Lista de referências: Conciliação `linhaIds` [L1, L2] → [] com nomes de L1/L2: `depois: "nenhuma"`, `antes: "2 linhas do extrato"`, `itens.antes` = os dois nomes; na criação de `GrupoConciliacao` só `itens.depois`. O texto do export lista os nomes: "Linhas do extrato: 09/11/2026 · Pix Mercado · R$ 50,00, …".
  - Campo desconhecido `corAntiga` "#fff" → "#000" na Empresa → `{ rotulo: "cor antiga", antes: "#fff", depois: "#000" }`; `corPrimaria` antigo (conhecido) mostra rótulo do dicionário. (Review Focus 4)
  - `registroDaAuditoria`: nome no mapa → `{ nome, excluido: false, link }`; ausente com `valorAnterior.nome` → `{ nome: <nome>, excluido: true }`; ausente com só `documento` ou `descricao` → usa esse; sem nada → `{ nome: "Registro excluído", excluido: true }`. Para `Conciliacao` busca em `LinhaExtrato`.
  - `referenciasDoLog` do log de Cliente acima → `Cliente → {id}`, `Banco → {A, B}`; de Conciliação → `LinhaExtrato → {entidadeId, L1, L2}`, `LancamentoBancario → {…}`; referências dentro de `objeto` também entram.

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/lib/auditoria/mudancas.test.ts`.

- [ ] **Step 3: Implementar `mudancas.ts`**

  Algoritmo de achatamento (não determinado pelos tipos):
  - Percorre a união das chaves de anterior e novo, na ordem em que aparecem (novo primeiro, depois as só do anterior).
  - `objeto` sem `chave`, valor objeto → recursão nos filhos com rótulo `"<pai> · <filho>"`; valor lista → itens por posição, rótulo `"<pai> · <n>"` (1-based).
  - `objeto` com `chave` e valor lista de objetos → casa itens por `item[chave]`; rótulo do item = valor da chave formatado pela definição do filho-chave; recursão nos outros filhos; item só de um lado → incluído/removido.
  - Valor objeto/lista num campo que não é `objeto` (fallback) → compara por `JSON.stringify` e mostra o JSON (raro; não quebra).
  - Folhas iguais (`JSON.stringify`) não entram. Em criação, nenhuma comparação: todas as folhas não nulas do novo entram com `antes: null`.
  - Plural das listas: "1 linha do extrato"/"N linhas do extrato", "N lançamentos"; vazia → "nenhuma"/"nenhum". Rótulo-unidade por entidade da lista (`LinhaExtrato`, `LancamentoBancario`; demais "N itens").

- [ ] **Step 4: Rodar** — `npx vitest run src/lib/auditoria` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: mudanças legíveis da Auditoria (item 55)"`.

---

### Task 3: Serviço de nomes

**Files:**
- Create: `src/server/services/auditoriaNomes.ts`
- Test: `src/server/services/auditoriaNomes.test.ts`

**Interfaces:**
- Consumes: `referenciasDoLog`, `NomesDaAuditoria`, `LogParaLeitura` (Task 2); `formatarValorDoCampo` para datas/valores nos nomes.
- Produces:
  ```ts
  export async function buscarNomesDaAuditoria(
    empresaId: string,
    logs: LogParaLeitura[],
    db?: ClientePrisma,          // mesmo tipo de src/server/audit/registrar.ts
  ): Promise<NomesDaAuditoria>;
  ```

- [ ] **Step 1: Testes** (fixture de `financeiroTestFixtures.ts`, como `auditoria.test.ts`; criar o que faltar e apagar no `afterAll`):

  - Resolve: Cliente → nome; Banco → nome; ContaBancaria → "Sicredi · ag. 0101 · cc 12345"; Titulo → "<documento> · <contraparte>" com link `/financeiro/contas-a-pagar?titulo=<id>` (PAGAR) ou `contas-a-receber` (RECEBER); Parcela → "<documento> · parcela 2/3" com o link do título; LancamentoBancario → "09/11/2026 · <descrição> · R$ 123,45"; LinhaExtrato idem com os campos da linha; UsuarioEmpresa → nome da pessoa.
  - **Isolamento:** um Cliente de outra empresa (segunda fixture) e uma ContaBancaria de filial de outra empresa, citados nos logs → ausentes do mapa.
  - Id inexistente → ausente (sem erro). Chave de resolvedor desconhecida → ignorada.
  - Lote: 1.200 ids de Cliente (só alguns existem) → uma ou mais consultas em lotes de até 500, sem erro, e os existentes resolvidos.

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/server/services/auditoriaNomes.test.ts`.

- [ ] **Step 3: Implementar**

  - `const RESOLVEDORES: Record<string, { buscar(ids: string[], empresaId: string, db): Promise<{ id: string; nome: string; link?: string }[]> }>` com uma entrada por chave da Task 1 e por entidade gravada em `ROTULOS_ENTIDADE_AUDITORIA` (`Conciliacao` não precisa: `entidadeDoRegistro` já mapeia para `LinhaExtrato`).
  - Filtro de empresa por modelo: `empresaId` direto (Cliente, Fornecedor, Fruta, Produto, Insumo, Filial, UsuarioEmpresa, CenarioEstrategico); `filial: { empresaId }` (modelos com `filialId`); por relação (Parcela/Baixa → título → filial; LinhaExtrato → extrato → filial; Entrega/Item → pedido → filial; Usuario → `vinculos some { empresaId }`; Empresa → `id: empresaId`; Banco sem filtro).
  - Nomes: regras da spec ("Nomes buscados no servidor", item 4). Os não detalhados lá: OP "OP <numero>"; pedido "Pedido <numero> · <cliente>"; recepção "Lote <lote> · <produtor>"; entrega "Pedido <numero> · <cliente>"; Orçamento "<categoria> · <mm/aaaa>"; OrcamentoSafra "<categoria> · <safra>"; Configuração de produção "Configuração · <filial>"; Acesso à filial "<pessoa> · <filial>"; Anexo nome do arquivo; ApiKey `nome`; SaldoBancarioInformado "<conta> · <data>"; AjusteEstoque "Lote <lote> · <data>"; ExtratoImportado `nomeArquivo`; GrupoConciliacao "Conciliação em grupo · <data>". Conferir no schema os nomes reais dos campos.
  - Links: Titulo/Parcela (acima), OrdemProducao `/producao/processamento/<numero>`, PedidoVenda `/vendas/pedidos/<numero>`, Empresa `/empresas/<id>/tema`.
  - Consultas das chaves em paralelo (`Promise.all`); ids em lotes de 500.

- [ ] **Step 4: Rodar** — `npx vitest run src/server/services/auditoriaNomes.test.ts` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: nomes dos registros na Auditoria (item 55)"`.

---

### Task 4: Tela com painel e exportação

**Files:**
- Modify: `src/app/(dashboard)/auditoria/page.tsx`
- Create: `src/app/(dashboard)/auditoria/tabela-auditoria.tsx` (cliente: lista + painel)
- Modify: `src/app/(dashboard)/auditoria/export/route.ts`
- Modify: `src/server/services/auditoria.ts` (só o comentário de `LIMITE_PDF_AUDITORIA`)
- Test: `src/app/(dashboard)/auditoria/export/route.test.ts` (ou o teste que já cobre o export, se existir)

**Interfaces:**
- Consumes: `buscarNomesDaAuditoria` (Task 3); `mudancasDoRegistro`, `resumoDoRegistro`, `textoDasMudancas`, `registroDaAuditoria` (Task 2); formatador de data e hora (Task 1).
- Produces:
  ```ts
  // tabela-auditoria.tsx
  export type LinhaDaAuditoria = {
    id: string; dataHora: string; usuario: string; filial: string;
    entidade: string; acao: string;         // já com rótulo
    registro: RegistroDaAuditoria; resumo: string;
    mudancas: Mudanca[]; criacao: boolean;
  };
  export function TabelaAuditoria(props: { linhas: LinhaDaAuditoria[]; filtroAtivo: boolean }): JSX.Element;
  ```

- [ ] **Step 1: Teste do export** — chamar `GET` com sessão de Admin (seguir o padrão de outros testes de rota do repo; se não houver, testar uma função `colunasDoExport(formato)` extraída do `route.ts`): CSV tem cabeçalho `Data/hora;Usuário;Filial;Entidade;Registro;Ação;O que mudou;ID do registro;Valor anterior;Valor novo` e a linha de um log de Cliente com "Banco: Sicredi → Banco do Brasil"; para `pdf`, as colunas são as sete primeiras (sem ID e JSON).

- [ ] **Step 2: Rodar e ver falhar.**

- [ ] **Step 3: Export** — `route.ts` busca os nomes com `buscarNomesDaAuditoria(sessao.empresaId, logs)` e escolhe a lista de colunas pelo formato (`formatoExportDaUrl(formato) === "pdf"`). Comentário de `LIMITE_PDF_AUDITORIA`: "com o texto de 'O que mudou', 10.000 registros viram centenas de páginas…".

- [ ] **Step 4: Rodar o teste do export** → PASS.

- [ ] **Step 5: Página** — `page.tsx` busca os nomes depois de `listarAuditoria`, monta `LinhaDaAuditoria[]` e renderiza `<TabelaAuditoria>`. Colunas: Data/hora · Usuário · Filial · Entidade · Ação · Registro · O que mudou. Manter a mensagem de lista vazia e a paginação. Registro excluído em `text-muted-foreground`.

- [ ] **Step 6: `TabelaAuditoria`** — linha clicável (`cursor-pointer`, `hover`), botão na célula Registro com `aria-label="Ver detalhes: <entidade> <registro>"` que abre o painel; resumo com `line-clamp-1` e `title` completo. Painel: `Dialog` controlado com `DialogContent` sobrescrito por `className` para lateral direita (`top-0 right-0 left-auto h-full translate-x-0 translate-y-0 sm:max-w-lg rounded-none overflow-y-auto`, animação de entrada lateral). Cabeçalho: "<entidade> · <registro>" (`DialogTitle`), link "Abrir" (`next/link`) quando `registro.link`, linha "<ação> · <usuário> · <data/hora> · <filial>"; registro excluído mostra o `entidadeId` abaixo em texto apagado. Tabela Campo | Antes | Depois (sem "Antes" se `criacao`); `itens` como lista de nomes dentro da célula; sem mudanças → "Nenhum campo registrado para esta ação."

- [ ] **Step 7: Verificação** — `npx tsc --noEmit`, `npm run lint`, `npx vitest run src/lib/auditoria src/server/services/auditoria src/app/\(dashboard\)/auditoria` → sem erros.

- [ ] **Step 8: Conferir no navegador** (login local: memória "Armadilhas do ambiente dev"): Auditoria da Empresa Demonstração — registro de Cliente com dados bancários, Título (link abre Contas a pagar no título), Conciliação (linhas do extrato pelo nome), Empresa/tema (só as cores alteradas), registro excluído; Esc e clique fora fecham o painel; exportar CSV e PDF.

- [ ] **Step 9: Commit** — `git commit -m "feat: Auditoria com registro, o que mudou e painel (item 55)"`.

---

### Task 5: Ajuda e backlog

**Files:**
- Modify: `src/ajuda/auditoria/index.tsx`
- Modify: `src/ajuda/auditoria/auditoria.test.ts`
- Modify: `docs/backlog.md` (item 55)

**Interfaces:**
- Consumes: `resumoDoRegistro`, `mudancasDoRegistro`, `registroDaAuditoria`, `NomesDaAuditoria` (Task 2). A cena usa as funções reais para que a ajuda não divirja da tela.

- [ ] **Step 1: Testes da ajuda**
  - Os três roteiros continuam; ids dos passos alterados: `quem-alterou` tem os alvos `linha.registro` ("Abra o registro") e `painel.campos` ("Leia campo a campo") no lugar de `linha.anterior`/`linha.novo`; o teste existente de "alvo na cena" cobre.
  - A cena mostra "Custo padrão (kg): R$ 4,00 → R$ 4,20" na linha do açaí e "Débito · Taxa" no painel da operadora (renderizar a cena com o painel aberto no registro).
  - O texto do passo "Escolha o formato" cita "Registro", "O que mudou" e que CSV/Excel trazem também o ID e o JSON.

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/ajuda/auditoria`.

- [ ] **Step 3: Ajuda**
  - `REGISTROS` ganham `entidadeId` fictício; um `NOMES_DO_EXEMPLO: NomesDaAuditoria` fixo (Fruta Açaí, Insumo Energia elétrica, Operadora Cartões Rurais, Rita, Pedro, Categoria Taxas de cartão com pai "Despesas financeiras", Baixa "NF 4512 · parcela 1/1", lançamento da baixa).
  - Cena da lista com as colunas novas (espelho de `tabela-auditoria.tsx`) e o painel simulado quando `valores["painel"]` estiver preenchido (o passo "Abra o registro" usa `preenche: { painel: "acai" }`).
  - Passos novos: "Abra o registro" — "Clique na linha. O painel mostra o registro alterado e, para título, parcela, OP, pedido e tema, o link Abrir." · "Leia campo a campo" — "Antes e depois de cada campo que mudou, em português e formatado: Custo padrão (kg) de R$ 4,00 para R$ 4,20. Num registro criado só há a coluna Depois." com dica "Campos que apontam para outro registro mostram o nome dele; se ele foi excluído, aparece “(excluído)”."
  - Passo "Escolha o formato": "Excel e CSV trazem as colunas Registro e O que mudou e, no fim, o ID do registro e os valores anterior e novo em JSON, para conferência técnica. O PDF traz só as colunas legíveis e os filtros usados no cabeçalho." `quandoUsar` do roteiro: tirar "ou para ler os valores inteiros".
  - Comentário do topo: deixar de dizer que a tela mostra JSON.

- [ ] **Step 4: Rodar** — `npx vitest run src/ajuda/auditoria` → PASS.

- [ ] **Step 5: Backlog** — item 55 com "**Status:** feito na branch `feat/auditoria-legivel`." e "**Correção:**" de 2–3 linhas (colunas Registro/O que mudou, painel, nomes buscados na hora filtrados pela empresa, export legível + JSON); remover a referência à "seção 8.4 do manual" (não existe mais).

- [ ] **Step 6: Verificação final** — `npx vitest run`, `npx tsc --noEmit`, `npm run lint` → sem falhas novas (anotar as que já falhavam na staging, se houver).

- [ ] **Step 7: Commit** — `git commit -m "docs: ajuda da Auditoria com o painel e item 55 feito"`.
