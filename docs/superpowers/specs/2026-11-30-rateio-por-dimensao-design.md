# Rateio por dimensão

Data: 2026-11-30 · Status: aprovada para plano

Item 19 do [backlog](../../backlog.md) ("Sem rateio: um título só pode ter um
centro de custo").

## Problema

Título e lançamento bancário têm um único `centroCustoId`, `centroLucroId`,
`safraId` e `projetoId`. Uma nota de diesel de R$ 3.000,00 usada metade na
Lavoura e metade no Pomar precisa virar dois títulos (o que atrapalha a
conferência com a nota) ou fica toda num centro só (o que distorce o Fluxo por
dimensão, o Orçamento por safra e a Comparação entre safras).

Hoje a baixa aprovada copia as quatro dimensões do título para o lançamento
(`src/server/services/baixa.ts`, ~linha 273) e os relatórios leem
`lançamento ?? título` (`src/server/services/fluxoDeCaixaPorDimensao.ts`).
Editar a dimensão do título depois da baixa não muda o realizado dessa baixa.
O lançamento de baixa não é editável na Tesouraria (corrige-se pelo estorno),
então nada mais muda essa cópia.

## Escopo (decisões do usuário)

- **Feito nesta entrega:**
  1. Rateio nas **quatro dimensões**, cada uma independente (ex.: 50/50 no
     centro de custo e 70/30 na safra).
  2. Informado em **percentual** (2 casas, soma 100%), com prévia em R$.
  3. Em **títulos** e em **lançamentos manuais** (Tesouraria e avulso da
     Conciliação). O lançamento da baixa usa o rateio **atual** do título.
  4. Editar o rateio do título **muda o realizado das baixas já aprovadas**
     (consequência de o lançamento da baixa não ter rateio próprio).
  5. **API** aceita rateio (campo opcional; o código único segue valendo) e o
     GET continua devolvendo os quatro ids.
  6. Ajuda contextual e backlog atualizados.
- **Backlog:** rateio na **importação por planilha** (item 67).
- **Descartado:**
  - Rateio por valor em R$ (ou à escolha % / R$): o percentual vale para baixa
    parcial, juros e desconto sem refazer conta.
  - Manter as quatro colunas e usar a tabela só quando houver divisão: duas
    fontes da verdade em toda consulta.
  - Tabela genérica com `dimensaoId` texto sem chave estrangeira: perde
    integridade.
  - Rateio da categoria financeira.
  - Rateio próprio no lançamento de baixa.

## Modelo de dados

### Tabelas novas

```prisma
enum DimensaoRateio {
  CENTRO_CUSTO
  CENTRO_LUCRO
  SAFRA
  PROJETO
}

model RateioTitulo {
  id            String         @id @default(uuid())
  tituloId      String
  dimensao      DimensaoRateio
  centroCustoId String?
  centroLucroId String?
  safraId       String?
  projetoId     String?
  percentual    Decimal        @db.Decimal(5, 2)

  titulo      Titulo       @relation(fields: [tituloId], references: [id], onDelete: Cascade)
  centroCusto CentroCusto? @relation(fields: [centroCustoId], references: [id])
  centroLucro CentroLucro? @relation(fields: [centroLucroId], references: [id])
  safra       Safra?       @relation(fields: [safraId], references: [id])
  projeto     Projeto?     @relation(fields: [projetoId], references: [id])

  @@index([tituloId])
  @@index([safraId])
  @@map("rateios_titulo")
}
```

`RateioLancamento` é igual, com `lancamentoId` → `LancamentoBancario`
(`onDelete: Cascade`), `@@map("rateios_lancamento")`.

Na migration (SQL escrito à mão, porque o Prisma não gera):

- `CHECK`: exatamente o campo da dimensão da linha preenchido e os outros três
  nulos (ex.: `dimensao = 'SAFRA'` ⇒ `"safraId" IS NOT NULL` e os demais
  `NULL`).
- `CHECK (percentual > 0 AND percentual <= 100)`.
- Índices únicos parciais impedem o mesmo valor duas vezes no mesmo registro:
  `(tituloId, centroCustoId) WHERE centroCustoId IS NOT NULL`, idem para as
  outras três colunas e para `rateios_lancamento`.

### Colunas que saem

`centroCustoId`, `centroLucroId`, `safraId` e `projetoId` (e as relações)
saem de `Titulo` e de `LancamentoBancario`. `RecepcaoFruto.safraId` fica: a
recepção tem uma safra e gera o título com rateio de 100% nela.

### Migration de dados

Na mesma migration, antes de apagar as colunas:

1. Cada dimensão não nula de `titulos` vira uma linha de 100% em
   `rateios_titulo`.
2. Cada dimensão não nula de lançamento com `origem = 'MANUAL'` vira uma linha
   de 100% em `rateios_lancamento`.
3. Lançamentos `BAIXA` e `TRANSFERENCIA`: as dimensões são descartadas (a
   baixa passa a usar o título; transferência não entra em dimensão).

**Verificação obrigatória antes de aplicar no dev** (e registrada no PR):
contar lançamentos de baixa com alguma dimensão própria **não nula** diferente
da do título (são as baixas cujo realizado muda de linha), lançamentos de
transferência com dimensão e lançamentos `MANUAL` com `baixaId`. Se aparecer
algo fora do esperado, parar e mostrar ao usuário.

## Regras do rateio

Validadas no serviço (`src/server/services/referenciasDoLancamento.ts`, que já
valida as referências do título e do lançamento):

- Por dimensão: nenhuma linha ("Não classificado") ou uma ou mais linhas cuja
  soma é exatamente 100,00.
- Percentual entre 0,01 e 100, no máximo 2 casas.
- Sem valor repetido na mesma dimensão.
- Valor da filial da sessão e ativo; o inativo que o registro já tem continua
  aceito (regra atual de `validarReferenciasDoLancamento(..., { atual })`,
  agora por lista).
- Mensagens no campo da dimensão (`rateio.CENTRO_CUSTO` etc.), no formato de
  erro por campo já usado pelos formulários.
- Gravação na mesma transação do título/lançamento; a edição apaga e recria as
  linhas da dimensão.

## Cálculo

### `dividirPorRateio` (`src/lib/financeiro/rateio.ts`)

Função pura, em centavos: cada linha recebe `round(valor × percentual / 100)`;
a diferença para o valor (positiva ou negativa) vai para a linha de maior
percentual (empate: a primeira na ordem recebida). Sem linhas, devolve o valor
inteiro para `null`. Exemplos: R$ 100,00 em 33,33/33,33/33,34 →
33,33/33,33/33,34; R$ 0,01 em 50/50 → 0,01/0,00. Usada em todos os relatórios
e na prévia do formulário.

### Fluxo por dimensão

- **Realizado:** lançamento `MANUAL` divide pelo próprio rateio da dimensão;
  lançamento `BAIXA` divide pelo rateio atual do título (baixa → parcela →
  título → rateios). Some a regra `direto ?? viaBaixa`.
- **Projetado:** saldo remanescente de cada parcela dividido pelo rateio do
  título.
- A árvore de centros de custo (`fluxoEmArvore`) não muda: recebe valores por
  id.

### Orçamento por safra e Comparação entre safras

`buscarRealizadoPorSafras` e `buscarProjetadoPorSafras` filtram por "alguma
linha de safra entre as escolhidas" (`rateios: { some: { safraId: { in } } }`)
e somam só a fração de cada safra. Safra fora da lista não entra.

### Lista de títulos

- Filtro por centro de custo, centro de lucro, safra ou projeto: o título
  aparece se **qualquer** linha bate. O valor mostrado continua o do título.
- Coluna e exportação: um valor → o nome (como hoje); dividido →
  "Lavoura 50% · Pomar 50%".

### O que não muda

Orçamento por categoria, fluxo realizado/projetado geral, dashboard e
estratégico não usam dimensão. Categoria continua uma só.

## Telas

### `CampoDimensaoComRateio` (`src/components/`)

- Sem divisão: o select de hoje ("Nenhum" + opções + "(inativo)") e o link
  **"Dividir"**.
- Dividido: linhas com select do valor, percentual (campo texto
  `inputMode="decimal"`, aceita "33,33") e prévia em R$; "+ Adicionar" e
  remover por linha. A primeira linha nasce com o valor que estava escolhido e
  100%. Rodapé: "Total: 100,00%" ou "Faltam 20,00%" / "Passou 5,00%" (âmbar).
- Uma linha restante volta ao select simples.
- Envia um campo escondido por dimensão (`rateio.CENTRO_CUSTO`, …) com JSON
  `[{ id, percentual }]`; o select simples manda uma linha de 100%. O schema
  zod transforma em lista. Salvar não é bloqueado no cliente: o servidor
  recusa e o `useFormularioDaAcao` mantém o digitado.
- Prévia em R$: valor total do título no formulário do título; valor do
  lançamento na Tesouraria e no avulso. Sem valor, só percentuais.

### Onde entra

- Formulário do título (Contas a pagar e a receber): quatro dimensões.
- Lançamento manual da Tesouraria (inclusive ligado ao extrato, que só
  reclassifica): quatro dimensões.
- Lançamento avulso da Conciliação: as dimensões que ele já mostra.

### Leitura

- Detalhe do título (linha expandida): "Centro de custo: Lavoura 50%
  (R$ 1.500,00) · Pomar 50% (R$ 1.500,00)".
- Lista da Tesouraria: lançamento de baixa mostra as dimensões do título.

### Auditoria

`Titulo` e `LancamentoBancario` registram `rateioCentroCusto`,
`rateioCentroLucro`, `rateioSafra` e `rateioProjeto` como texto legível
("Lavoura 50%, Pomar 50%") em `anterior` e `novo`, com rótulos em
`src/lib/auditoria/campos.ts`. Os nomes antigos (`centroCustoId`…) ficam lá
para os registros antigos.

## API

Documentar em `docs/api-v1.md`.

- **POST** `/api/v1/titulos` e `/api/v1/lancamentos-bancarios`: `centroCusto`,
  `centroLucro`, `safra` e `projeto` (código) seguem aceitos → linha de 100%.
  Campo novo opcional:

  ```json
  "rateio": {
    "centroCusto": [{ "codigo": "LAV", "percentual": 50 }, { "codigo": "POM", "percentual": 50 }]
  }
  ```

  (mesmas chaves para `centroLucro`, `safra`, `projeto`). Código simples e
  rateio na mesma dimensão → 422. Soma ≠ 100, código desconhecido ou inativo
  → 422 no formato de erro por campo atual.
- **GET:** resposta montada explicitamente. `centroCustoId`, `centroLucroId`,
  `safraId` e `projetoId` continuam: preenchidos quando a dimensão tem uma
  linha de 100%, `null` quando vazia ou dividida. Campo novo `rateio` com as
  quatro listas (`id`, `codigo`, `nome`, `percentual`). Lançamento de baixa
  traz o rateio do título.

## Ajuda contextual

- `src/ajuda/_titulos/`: campos de dimensão das cenas com o link "Dividir";
  roteiro novo **"Dividir entre centros de custo"** com o diesel de
  R$ 3.000,00 (Lavoura 50% / Pomar 50%) nas ajudas de Contas a pagar e a
  receber.
- `src/ajuda/fluxo-por-dimensao/index.ts`: observação de que o título dividido
  entra em cada linha só com a sua parte.
- Cenas da Tesouraria e do avulso da Conciliação mostram o "Dividir".

## Backlog

- Item 19: **Status:** feito, com a branch `feat/rateio-por-dimensao`.
- Item novo **67. Rateio na importação por planilha:** hoje a planilha aceita
  um código por dimensão; formato sugerido na célula `LAV:50;POM:50`, validar
  soma e códigos, atualizar o modelo da planilha e a ajuda da importação.

## Testes

- `dividirPorRateio`: sobra de centavos, empate, valor pequeno, sem linhas,
  valor negativo.
- Validação: soma ≠ 100, percentual 0 ou > 100 ou com 3 casas, valor
  repetido, outra filial, inativo novo recusado, inativo já gravado aceito.
- Serviços: criar e editar título com rateio (troca de linhas), lançamento
  manual e avulso com rateio, auditoria legível, recepção gera rateio de 100%
  na safra, baixa aprovada segue o rateio editado do título.
- Relatórios com título dividido: Fluxo por dimensão (realizado e projetado,
  soma das linhas = total), Orçamento por safra, Comparação entre safras
  (safra fora da lista não entra).
- Lista de títulos: filtro por um dos valores do rateio acha o título.
- API: POST com rateio, com código simples, com os dois na mesma dimensão
  (422), soma errada (422); GET com dimensão dividida e com uma linha.
- Migration: contagens antes/depois no banco de dev; `migrate diff
  --exit-code` limpo.
- Navegador: título dividido (criar, editar, detalhe, filtro), lançamento
  manual dividido, Fluxo por dimensão e Orçamento por safra.
