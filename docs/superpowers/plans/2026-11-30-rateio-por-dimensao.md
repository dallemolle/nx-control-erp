# Rateio por dimensão — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Título e lançamento manual passam a dividir cada uma das quatro dimensões (centro de custo, centro de lucro, safra, projeto) em percentuais, e os relatórios somam a fração de cada valor.

**Architecture:** Tabelas `rateios_titulo` e `rateios_lancamento` substituem as quatro colunas de `Titulo` e `LancamentoBancario`. Lançamento de baixa não tem rateio: usa o atual do título. Uma função pura (`dividirPorRateio`) faz a divisão em centavos para relatórios e prévia. A migration vem em duas: a primeira cria e copia (colunas ficam, o app segue compilando entre as tarefas); a última apaga as colunas.

**Tech Stack:** Next.js (App Router, server actions), Prisma + PostgreSQL 16, zod 4, Vitest, Base UI.

**Spec:** `docs/superpowers/specs/2026-11-30-rateio-por-dimensao-design.md`

## Global Constraints

- Textos, mensagens e nomes de domínio em pt-BR; nomes de código seguem o padrão do repo (português).
- Percentual: 2 casas, 0,01 a 100; soma por dimensão exatamente 100,00 (comparar em centésimos inteiros, nunca float).
- Dinheiro em centavos inteiros dentro de `dividirPorRateio`; a sobra vai para a linha de maior percentual (empate: a primeira).
- Nomes fixos: enum `DimensaoRateio` (`CENTRO_CUSTO`, `CENTRO_LUCRO`, `SAFRA`, `PROJETO`); campos de formulário e de auditoria `rateioCentroCusto`, `rateioCentroLucro`, `rateioSafra`, `rateioProjeto`.
- Ambiente: Vitest pelo PowerShell (`Set-Location D:\Projetos\nx-control-erp; npx vitest run <arquivo>`); testes usam o Postgres de dev (docker `nx-control-erp-db`). Migration: criar a pasta à mão, `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script --output <pasta>/migration.sql`, completar o SQL à mão, `npx prisma migrate deploy`, `npx prisma generate`, conferir com `migrate diff ... --exit-code`. Nunca `prisma format` nem prettier. Preferir a ferramenta Edit (arquivos CRLF).
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nada de push.

## Review Focus

1. **Título editado depois da baixa aprovada:** o realizado da baixa vai para o rateio novo no Fluxo por dimensão (teste na Tarefa 6).
2. **Rateio com sobra de centavo num valor pequeno, zero ou negativo:** a soma das linhas é sempre igual ao total (Tarefa 1).
3. **Mesmo valor escolhido duas vezes na mesma dimensão, ou linha com select vazio no formulário:** recusado com mensagem, não 500 nem violação de índice (Tarefas 3 e 8).
4. **Inativo já gravado numa linha do rateio e a pessoa só muda o percentual:** continua aceito; inativo novo é recusado (Tarefa 3).
5. **API mandando `centroCusto` e `rateio.centroCusto` juntos, ou `percentual` como string "50,5":** 422 com `campos`, nunca 500 (Tarefa 7).

---

### Tarefa 0: Contagem antes da migration

- [ ] **Step 1:** Subir o Docker Desktop (se parado) e rodar pelo `docker exec -i nx-control-erp-db psql -U postgres -d nx_control_erp` as contagens: títulos com alguma dimensão; lançamentos `MANUAL` com dimensão; `TRANSFERENCIA` com dimensão; lançamentos `BAIXA` com alguma dimensão própria **não nula** diferente da do título (join baixa → parcela → título, `IS DISTINCT FROM` só onde a do lançamento não é nula); lançamentos com `origem <> 'BAIXA'` e `baixaId` não nulo.
- [ ] **Step 2:** Anotar os números no fim deste plano (seção "Contagens"). Se transferência com dimensão ou manual com `baixaId` for > 0, parar e mostrar ao usuário.

### Tarefa 1: Núcleo puro do rateio

**Files:**
- Create: `src/lib/financeiro/rateio.ts`, `src/lib/financeiro/rateio.test.ts`
- Create: `src/lib/schemas/rateio.ts`, `src/lib/schemas/rateio.test.ts`

**Interfaces — Produces:**
```ts
export type DimensaoRateio = "CENTRO_CUSTO" | "CENTRO_LUCRO" | "SAFRA" | "PROJETO"; // espelha o enum Prisma
export const DIMENSOES_RATEIO: readonly DimensaoRateio[];
export const ROTULO_DIMENSAO: Record<DimensaoRateio, string>;          // "Centro de custo", "Centro de lucro", "Safra", "Projeto"
export const CAMPO_RATEIO: Record<DimensaoRateio, "rateioCentroCusto" | "rateioCentroLucro" | "rateioSafra" | "rateioProjeto">;
export const COLUNA_RATEIO: Record<DimensaoRateio, "centroCustoId" | "centroLucroId" | "safraId" | "projetoId">;
export type LinhaRateio = { id: string; percentual: number };
export type RateioPorDimensao = Record<DimensaoRateio, LinhaRateio[]>;
export function rateioVazio(): RateioPorDimensao;
export function rateioUnico(id: string | null | undefined): LinhaRateio[];   // null → [], id → [{id, percentual: 100}]
export function dividirPorRateio(centavos: number, linhas: LinhaRateio[]): Map<string | null, number>;
export function problemaDaSoma(linhas: LinhaRateio[]): string | null;        // null = ok
export function idUnico(linhas: LinhaRateio[]): string | null;              // uma linha de 100 → id; senão null
export function textoDoRateio(linhas: LinhaRateio[], nome: (id: string) => string): string; // "" | "Lavoura" | "Lavoura 50% · Pomar 50%"
export function formatarPercentualRateio(p: number): string;                 // 33.33 → "33,33%", 50 → "50%"
// src/lib/schemas/rateio.ts
export const campoRateio: z.ZodType<LinhaRateio[]>; // aceita ausente/""/SEM_VALOR → [], id simples → rateioUnico, JSON '[{"id","percentual"}]' ou array
export const camposRateio: { rateioCentroCusto: typeof campoRateio; rateioCentroLucro: ...; rateioSafra: ...; rateioProjeto: ... };
export function rateioDosDados(dados: Record<(typeof CAMPO_RATEIO)[DimensaoRateio], LinhaRateio[]>): RateioPorDimensao;
```

- [ ] **Step 1: Testes que falham** (`rateio.test.ts`):
  - `dividirPorRateio(10000, [33.33, 33.33, 33.34])` → `3333, 3333, 3334`.
  - `dividirPorRateio(1, [50 (a), 50 (b)])` → `a: 1, b: 0` (empate: a primeira).
  - `dividirPorRateio(300000, [50, 50])` → `150000, 150000`.
  - `dividirPorRateio(1000, [])` → `Map { null => 1000 }`; `dividirPorRateio(0, [100])` → `id => 0`.
  - `dividirPorRateio(10, [33.33, 33.33, 33.34])`: soma dos valores = 10.
  - `dividirPorRateio(-10001, [50, 50])`: soma dos valores = -10001.
  - `problemaDaSoma([])` → `null`; `[50, 30]` → `"a soma dá 80,00%; precisa dar 100,00%"`; `[0]` e `[100.5]` → `"percentual deve ficar entre 0,01% e 100%"`; `[33.333, ...]` → `"use no máximo 2 casas no percentual"`; ids repetidos → `"o mesmo valor aparece duas vezes"`.
  - `textoDoRateio` com uma linha de 100 → só o nome; com duas → `"Lavoura 50% · Pomar 50%"`.
  - `rateio.test.ts` (schema): `campoRateio.parse(undefined)` → `[]`; `"__nenhum__"` → `[]`; `"abc"` → `[{id:"abc",percentual:100}]`; `'[{"id":"a","percentual":"33,33"}]'` → percentual `33.33` (aceita vírgula); JSON inválido → erro zod `"Rateio inválido"`.
- [ ] **Step 2:** Rodar `npx vitest run src/lib/financeiro/rateio.test.ts src/lib/schemas/rateio.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar. Percentual em centésimos inteiros (`Math.round(p * 100)`) para soma e conferência de casas (`Math.abs(p*100 - round) > 1e-9` → mais de 2 casas). `dividirPorRateio`: cada linha `Math.round(centavos * centesimos / 10000)`, sobra para a linha de maior centésimo (primeira no empate). O `campoRateio` usa `z.preprocess` sem `.optional()` interno (ver armadilha do zod 4.6 em `src/lib/schemas/campos.ts`).
- [ ] **Step 4:** Rodar de novo → PASS.
- [ ] **Step 5:** Commit `feat: núcleo do rateio por dimensão (item 19)`.

### Tarefa 2: Tabelas de rateio e cópia dos dados (migration 1)

**Files:**
- Modify: `prisma/schema.prisma` (enum `DimensaoRateio`, modelos `RateioTitulo` e `RateioLancamento` como na spec; relações inversas `rateios RateioTitulo[]` em `Titulo`, `rateios RateioLancamento[]` em `LancamentoBancario`, e `rateiosTitulo`/`rateiosLancamento` em `CentroCusto`, `CentroLucro`, `Safra`, `Projeto`). **As quatro colunas continuam.**
- Create: `prisma/migrations/20261130090000_rateio_por_dimensao/migration.sql`
- Modify: `src/server/services/financeiroTestFixtures.ts` (e `producaoTestFixtures.ts`/`cartaoTestFixtures.ts` se apagarem cadastros antes dos títulos): limpar `rateioTitulo`/`rateioLancamento` da filial antes de apagar centros, safras e projetos.

- [ ] **Step 1:** Gerar o SQL pelo `migrate diff` e acrescentar à mão: os `CHECK` (campo da dimensão preenchido, os outros três nulos; `percentual > 0 AND percentual <= 100`), os 8 índices únicos parciais (`(tituloId, centroCustoId) WHERE "centroCustoId" IS NOT NULL` etc.), e os `INSERT ... SELECT gen_random_uuid(), id, 'CENTRO_CUSTO', "centroCustoId", ..., 100 FROM titulos WHERE "centroCustoId" IS NOT NULL` (quatro por tabela; em `lancamentos_bancarios` só `origem = 'MANUAL'`).
- [ ] **Step 2:** `npx prisma migrate deploy`, `npx prisma generate`, `migrate diff ... --exit-code` → sem diferença.
- [ ] **Step 3:** Conferir no psql: `count(*)` de `rateios_titulo` por dimensão = títulos com a coluna preenchida (números da Tarefa 0); idem lançamentos manuais.
- [ ] **Step 4:** Rodar a suíte inteira (`npx vitest run`) → mesmo resultado de antes (nada lê as tabelas ainda; limpeza das fixtures não pode quebrar).
- [ ] **Step 5:** Commit `feat: tabelas de rateio com cópia das dimensões (item 19)`.

### Tarefa 3: Validação e gravação do rateio no servidor

**Files:**
- Create: `src/server/services/rateio.ts`, `src/server/services/rateio.test.ts`
- Modify: `src/server/services/referenciasDoLancamento.ts`, `src/server/api/executarRotaApi.ts` (mapear `ErroRateio` → 422 com `campos`)

**Interfaces — Consumes:** Tarefa 1. **Produces:**
```ts
export class ErroRateio extends Error { campos: string[] }   // campos = [CAMPO_RATEIO[dimensao]]
export async function validarRateio(filialId: string, rateio: RateioPorDimensao,
  opcoes?: { db?: ClientePrisma; atual?: Partial<RateioPorDimensao> }): Promise<void>;
export async function gravarRateioDoTitulo(db: ClientePrisma, tituloId: string, rateio: RateioPorDimensao): Promise<void>;
export async function gravarRateioDoLancamento(db: ClientePrisma, lancamentoId: string, rateio: RateioPorDimensao): Promise<void>;
export const SELECT_RATEIO: { dimensao, centroCustoId, centroLucroId, safraId, projetoId, percentual } (Prisma select)
export function rateioDasLinhas(linhas: LinhaDoBanco[]): RateioPorDimensao;   // percentual Decimal → number, ordem estável por id
export async function textosDoRateio(db: ClientePrisma, rateio: RateioPorDimensao): Promise<Record<CampoRateio, string>>; // para auditoria, busca nomes
// referenciasDoLancamento.ts passa a ser:
export type ReferenciasDoLancamento = { categoriaFinanceiraId: string | null; rateio: RateioPorDimensao };
export async function validarReferenciasDoLancamento(filialId, referencias,
  opcoes?: { db?; atual?: { categoriaFinanceiraId?: string | null; rateio?: Partial<RateioPorDimensao> } }): Promise<void>;
```

- [ ] **Step 1: Testes que falham** (`rateio.test.ts`, fixture `criarFixtureFinanceiro`):
  - soma 80 → `ErroRateio` com mensagem `"Centro de custo: a soma dá 80,00%; precisa dar 100,00%"` e `campos: ["rateioCentroCusto"]`.
  - id repetido → `"Centro de custo: o mesmo valor aparece duas vezes"`.
  - centro de outra filial → `"Centro de custo não pertence à filial ativa"`.
  - centro inativo novo → `"Centro de custo inativo: escolha outra ou reative o cadastro"` (texto atual de `referenciasDoLancamento.ts`); o mesmo inativo presente em `atual.CENTRO_CUSTO` → passa (mesmo com percentual mudado).
  - `gravarRateioDoTitulo` duas vezes com listas diferentes → só a segunda fica no banco.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. `validarRateio` usa `problemaDaSoma` (prefixo `ROTULO_DIMENSAO`), depois busca cada id na tabela da dimensão (`where: { id, filialId }`, `select: { ativo }`) com a regra de inativo do arquivo atual (gênero do "inativo/inativa" igual ao de hoje). `gravar*`: `deleteMany` por registro + `createMany`. `validarReferenciasDoLancamento` mantém a categoria e chama `validarRateio`.
- [ ] **Step 4:** Rodar → PASS. Rodar `npx tsc --noEmit` e anotar os erros de chamadores de `validarReferenciasDoLancamento` (resolvidos nas Tarefas 4 e 5; nesta tarefa, adaptar os chamadores passando `rateio` montado das colunas atuais com `rateioUnico`, para a suíte seguir verde).
- [ ] **Step 5:** Commit `feat: validação e gravação do rateio (item 19)`.

### Tarefa 4: Título usa o rateio (serviço, schema, recepção, importação, baixa)

**Files:**
- Modify: `src/lib/schemas/titulo.ts` (troca `centroCustoId`/`centroLucroId`/`safraId`/`projetoId` por `...camposRateio`)
- Modify: `src/server/services/titulo.ts` (`camposNormalizados` sem as dimensões; `validarReferenciasDoTitulo` com `rateio`; `criarTituloInterno` e `atualizarTitulo` gravam com `gravarRateioDoTitulo` na mesma transação; auditoria com `textosDoRateio` em `anterior`/`novo` de ATUALIZAR e em `novo` de CRIAR; `FiltroTitulos` mantém os nomes `centroCustoId` etc., mas `whereListagemTitulos` vira `rateios: { some: { centroCustoId } }`; `INCLUDE_LISTAGEM_TITULOS` troca as quatro relações por `rateios: { select: { ...SELECT_RATEIO, centroCusto: {select:{nome}}, centroLucro: {select:{nome}}, safra: {select:{nome}}, projeto: {select:{nome}} } }`)
- Modify: `src/server/services/recepcaoFruto.ts` (`rateioSafra: rateioUnico(dados.safraId)`), `src/server/services/pedidoVenda.ts` (dimensões vazias), `src/server/services/importacaoTitulo.ts` (códigos resolvidos → `rateioUnico`)
- Modify: `src/server/services/baixa.ts:273-276` (não copia mais as dimensões para o lançamento)
- Modify: `src/lib/auditoria/campos.ts` (rótulos `rateioCentroCusto` = "Centro de custo" etc.; manter os antigos)
- Test: `src/server/services/titulo.test.ts`, `src/server/services/baixa.test.ts`, `src/server/services/recepcaoFruto.test.ts`, `src/server/services/importacaoTitulo.test.ts`

**Interfaces — Consumes:** Tarefas 1 e 3. **Produces:** `TituloFormValues`/`TituloHeaderFormValues` com `rateioCentroCusto: LinhaRateio[]` (e as outras três); títulos listados com `rateios` (forma de `SELECT_RATEIO` + nome).

- [ ] **Step 1: Testes que falham:**
  - criar título com `rateioCentroCusto: [{A,50},{B,50}]` → `rateioTitulo.findMany` tem duas linhas de 50.
  - editar trocando para `[{A,100}]` → uma linha; auditoria ATUALIZAR com `anterior.rateioCentroCusto = "A 50% · B 50%"`, `novo.rateioCentroCusto = "A"`.
  - `listarTitulos(..., { centroCustoId: B })` acha o título dividido A/B.
  - recepção com safra → título com uma linha SAFRA de 100.
  - importação com código de centro → linha de 100.
  - baixa aprovada → lançamento sem `centroCustoId` (colunas nulas).
- [ ] **Step 2:** Rodar esses arquivos → FAIL.
- [ ] **Step 3:** Implementar. Ajustar os testes existentes que passavam `centroCustoId` no título para `rateioCentroCusto: rateioUnico(id)`.
- [ ] **Step 4:** Rodar os arquivos → PASS.
- [ ] **Step 5:** Commit `feat: título grava e filtra pelo rateio (item 19)`.

### Tarefa 5: Lançamento manual e avulso usam o rateio

**Files:**
- Modify: `src/lib/schemas/lancamentoBancario.ts`, `src/lib/schemas/conciliacao.ts` (`...camposRateio` no lugar das quatro)
- Modify: `src/server/services/lancamentoBancario.ts` (criar/editar grava com `gravarRateioDoLancamento` em transação — hoje a edição usa `updateMany` com o filtro do grupo: manter o filtro e gravar o rateio na mesma `$transaction`; `camposEditaveis` da auditoria com `textosDoRateio`; listagem inclui `rateios` com nomes; lançamento `BAIXA` traz `baixa.parcela.titulo.rateios`)
- Modify: `src/server/services/conciliacao.ts` (~517–680: avulso e lançamento da linha gravam rateio)
- Modify: `src/lib/lancamentoEditavel.ts` (`LancamentoDaLista` e `LancamentoEditavel` trocam as quatro por `rateio: RateioPorDimensao`)
- Test: `src/server/services/lancamentoBancario.test.ts`, `src/server/services/conciliacao.test.ts`, `src/lib/lancamentoEditavel.test.ts` (se existir)

- [ ] **Step 1: Testes que falham:** lançamento manual com safra 70/30 grava duas linhas; editar lançamento ligado ao extrato só trocando o rateio passa e audita `rateioSafra`; avulso da Conciliação com centro de custo 50/50 grava duas linhas; transferência não grava rateio.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat: lançamento manual e avulso com rateio (item 19)`.

### Tarefa 6: Relatórios somam a fração

**Files:**
- Modify: `src/server/services/fluxoDeCaixaPorDimensao.ts`, `src/server/services/orcamentoSafra.ts` (só se a forma de retorno mudar)
- Test: `src/server/services/fluxoDeCaixaPorDimensao.test.ts`, `src/server/services/orcamentoSafra.test.ts`

**Interfaces — Consumes:** `dividirPorRateio`, `rateioDasLinhas`, `SELECT_RATEIO`. Assinaturas públicas de `buscar*` e `listarFluxoDeCaixaPorDimensao` **não mudam**.

- [ ] **Step 1: Testes que falham:**
  - título a pagar R$ 3.000,00, centro A 50% / B 50%, baixa aprovada no mês → realizado: A saídas 1500, B saídas 1500.
  - mesmo título editado para A 100% depois da baixa → realizado: A 3000, B ausente (Review Focus 1).
  - projetado de parcela em aberto R$ 100,00 em 33,33/33,33/33,34 → 33,33 / 33,33 / 33,34.
  - lançamento manual com projeto 70/30 → realizado por projeto 70/30.
  - `buscarRealizadoPorSafras([S1])` com título S1 60% / S2 40% → S1 recebe 60%, S2 não aparece.
  - orçamento por safra com o mesmo título → realizado da S1 = 60% do valor.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Realizado: `include` com `rateios` do lançamento (filtrados pela dimensão) e `baixa.parcela.titulo.rateios`; `MANUAL` usa os próprios, `BAIXA` usa os do título; valor em centavos (`Math.round(Number(valor) * 100)`), `dividirPorRateio`, somar de volta em reais (`/100`). Filtro das safras: `OR: [{ rateios: { some: { safraId: { in } } } }, { baixa: { parcela: { titulo: { rateios: { some: { safraId: { in } } } } } } }]`, e na soma ignorar ids fora de `safraIds`. Projetado: o mesmo com `titulo.rateios`. Sem transação aqui, então o `include` com várias relações não dispara o aviso do pg.
- [ ] **Step 4:** Rodar → PASS (incluindo os testes antigos do arquivo, ajustados para criar títulos com `rateioUnico`).
- [ ] **Step 5:** Commit `feat: relatórios por dimensão somam a fração do rateio (item 19)`.

### Tarefa 7: API aceita e devolve rateio

**Files:**
- Create: `src/server/api/rateioDaApi.ts`, `src/server/api/rateioDaApi.test.ts`
- Modify: `src/app/api/v1/titulos/route.ts`, `src/app/api/v1/lancamentos-bancarios/route.ts`, `docs/api-v1.md`
- Test: `src/app/api/v1/titulos/route.test.ts`, `src/app/api/v1/lancamentos-bancarios/route.test.ts`

**Interfaces — Produces:**
```ts
type RateioNaApi = Partial<Record<"centroCusto" | "centroLucro" | "safra" | "projeto", { codigo: string; percentual: number }[]>>;
export function resolverRateioDaApi(cadastros, corpo: { centroCusto?; centroLucro?; safra?; projeto?; rateio?: RateioNaApi },
  erros: string[], camposComErro: Set<string>): RateioPorDimensao;
export function dimensoesParaApi(linhas: LinhaDoBancoComCadastro[]): {
  centroCustoId: string | null; centroLucroId: string | null; safraId: string | null; projetoId: string | null;
  rateio: Record<"centroCusto" | "centroLucro" | "safra" | "projeto", { id: string; codigo: string | null; nome: string; percentual: number }[]>;
};
```

- [ ] **Step 1: Testes que falham:**
  - POST título com `rateio.centroCusto` LAV 50 / POM 50 → 201; resposta com `centroCustoId: null` e `rateio.centroCusto` de duas linhas.
  - POST com `centroCusto: "LAV"` → `centroCustoId` = id de LAV e `rateio.centroCusto` de uma linha de 100.
  - POST com `centroCusto` e `rateio.centroCusto` → 422, `campos: ["rateio.centroCusto"]`, mensagem `"Informe centroCusto ou rateio.centroCusto, não os dois"`.
  - POST com soma 90 → 422 com `campos: ["rateioCentroCusto"]` (vem do `ErroRateio`).
  - POST com `percentual: "50,5"` ou código desconhecido → 422 (Review Focus 5).
  - GET títulos e GET lançamentos: dimensão dividida → id `null` + `rateio`; lançamento de baixa traz o rateio do título.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. POST e GET devolvem o registro sem as relações de rateio cruas: `{ ...semRateios, ...dimensoesParaApi(rateios) }`. Documentar o campo `rateio` (entrada e saída) e os 422 em `docs/api-v1.md`.
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat: API de títulos e lançamentos com rateio (item 19)`.

### Tarefa 8: Componente de rateio e telas do título

**Files:**
- Create: `src/components/campo-dimensao-com-rateio.tsx`, `src/components/campo-dimensao-com-rateio.test.ts` (só a lógica pura extraída: `estadoDoRodape(linhas)`, `linhasIniciais(selecionado)`, `serializarRateio(linhas)`)
- Modify: `src/app/(dashboard)/financeiro/_titulos/titulo-dialog-form.tsx`, `titulo-table.tsx` (coluna e detalhe), `titulos-para-cliente.ts` (rateio para o cliente), `descrever-filtro-titulos.ts`, exportação da lista (onde as colunas de dimensão são montadas)

**Interfaces — Produces:**
```tsx
<CampoDimensaoComRateio
  dimensao: DimensaoRateio
  nome: "rateioCentroCusto" | ...          // nome do <input type="hidden"> com o JSON
  opcoes: Opcao[]                           // com a marcação "(inativo)" já resolvida pelo chamador
  atual: LinhaRateio[]                      // valor gravado
  valorTotal?: number                       // em reais, para a prévia; ausente = só percentuais
  rotuloVazio: string                       // "Nenhum" / "Nenhuma"
/>
export function estadoDoRodape(linhas): { tipo: "ok" | "falta" | "passa"; texto: string } // "Total: 100,00%" | "Faltam 20,00%" | "Passou 5,00%"
```

- [ ] **Step 1: Testes que falham** da lógica pura: `estadoDoRodape` para 100, 80 e 105; `linhasIniciais(null)` → uma linha vazia de 100; `serializarRateio` ignora linha sem id e com select vazio manda `[]` (Review Focus 3: linha vazia não vira id `""`).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar o componente (select do Base UI usado hoje no formulário; link "Dividir"; linhas com select, `Input` texto `inputMode="decimal"`, prévia com `dividirPorRateio` e `formatarMoeda`; "+ Adicionar"; remover; uma linha restante volta ao select simples) e usar nas quatro dimensões do formulário do título com `valorTotal` = soma das parcelas digitadas. Coluna e exportação com `textoDoRateio`; detalhe com valor em R$ por linha (sobre o total do título).
- [ ] **Step 4:** Rodar os testes → PASS; `npx tsc --noEmit` sem erro nos arquivos tocados.
- [ ] **Step 5:** Commit `feat: dividir dimensões no formulário do título (item 19)`.

### Tarefa 9: Telas da Tesouraria e da Conciliação

**Files:**
- Modify: `src/app/(dashboard)/financeiro/tesouraria/lancamento-dialog-form.tsx`, `tesouraria/page.tsx`, `src/app/(dashboard)/financeiro/conciliacao/campos-lancamento-avulso.tsx`, `conciliacao/actions.ts`

- [ ] **Step 1:** Trocar os selects de dimensão por `CampoDimensaoComRateio` (prévia com o valor do lançamento). Lista da Tesouraria mostra as dimensões do lançamento manual e, no de baixa, as do título (`textoDoRateio`).
- [ ] **Step 2:** `npx tsc --noEmit` e `npx vitest run src/app/(dashboard)/financeiro` → sem erro.
- [ ] **Step 3:** Commit `feat: rateio na Tesouraria e na Conciliação (item 19)`.

### Tarefa 10: Apagar as colunas (migration 2)

**Files:**
- Modify: `prisma/schema.prisma` (remove as quatro colunas e relações de `Titulo` e `LancamentoBancario`, e as relações inversas correspondentes nos cadastros)
- Create: `prisma/migrations/20261130180000_rateio_remove_colunas/migration.sql`
- Modify: todo arquivo que o `tsc` apontar

- [ ] **Step 1:** `grep -rn "centroCustoId\|centroLucroId\|safraId\|projetoId" src` e revisar cada ocorrência que ainda lê as colunas de título/lançamento (ficam: `RecepcaoFruto.safraId`, `OrcamentoSafra.safraId`, rateio, filtros de URL, campos antigos da auditoria).
- [ ] **Step 2:** Gerar e aplicar a migration (`DROP COLUMN` nas duas tabelas); `prisma generate`; `migrate diff --exit-code` limpo.
- [ ] **Step 3:** `npx tsc --noEmit` → 0 erros; `npx vitest run` → tudo verde.
- [ ] **Step 4:** Commit `feat: dimensões só pelo rateio, colunas removidas (item 19)`.

### Tarefa 11: Ajuda contextual e backlog

**Files:**
- Modify: `src/ajuda/_titulos/cenas.tsx`, `src/ajuda/_titulos/alvos.ts`, `src/ajuda/_titulos/exemplo.ts`, roteiros de `src/ajuda/contas-a-pagar/roteiros.ts` e `src/ajuda/contas-a-receber/roteiros.ts` (roteiro `dividir-dimensao`: "Dividir entre centros de custo", diesel R$ 3.000,00, Lavoura 50% / Pomar 50%), `src/ajuda/fluxo-por-dimensao/index.ts` (observação), cenas da Tesouraria e do avulso da Conciliação (campo com "Dividir")
- Modify: `docs/backlog.md` (item 19 com **Status:** feito na branch `feat/rateio-por-dimensao` (2026-11-30); item novo **67. Rateio na importação por planilha** no formato dos demais: Problema, Exemplo, Onde, Impacto, Caminhos `LAV:50;POM:50`, Cuidados)

- [ ] **Step 1:** Atualizar cenas e roteiros; rodar `npx vitest run src/ajuda` (os testes de roteiro conferem alvos) → PASS.
- [ ] **Step 2:** Atualizar o backlog.
- [ ] **Step 3:** Commit `docs: ajuda do rateio e backlog (item 19)`.

### Tarefa 12: Conferência no navegador

- [ ] **Step 1:** `npm run dev`, entrar (admin@nx-control-erp.local / TrocarSenha123!, Empresa Demonstração) e conferir: criar título dividido (50/50 centro, 70/30 safra), aviso de soma errada mantendo o digitado, editar, detalhe e coluna, filtro por um dos centros; lançamento manual dividido na Tesouraria; Fluxo por dimensão e Orçamento por safra com as frações; ajuda nova abre.
- [ ] **Step 2:** Apagar os dados criados e a pasta `.playwright-mcp/`; conferir que o console não tem erro novo.

## Contagens

títulos 17; com dimensão 13 (centro de custo 9, centro de lucro 5, safra 7, projeto 2); lançamentos manuais com dimensão 0; transferências com dimensão 0; baixas 3, divergentes do título 0; manual com baixaId 0.
