# API REST v1 — guia de uso

API programática para automatizar lançamentos financeiros (contas a pagar/receber, movimentação bancária) sem passar pela tela do navegador — pensada para um agente de IA ou script externo.

Ver também: `docs/superpowers/specs/2026-09-15-api-rest-automacao-design.md` (desenho original) e `docs/backlog.md` (limitações conhecidas).

## 1. Gerar uma chave de API

1. Logue na aplicação com um usuário **ADMINISTRADOR**.
2. Vá em **Administração → Usuários**.
3. Na linha do usuário que vai "ser" o agente (pode ser um usuário dedicado, ex. "Agente IA", ou um usuário existente), clique em **Chaves de API**.
4. Em "Nova chave", dê um nome (ex.: `Agente IA - lançamentos`) e clique em **Gerar**.
5. Escolha a **Validade**: Sem validade (padrão), 30 dias, 90 dias ou 1 ano. Depois do prazo a chave para de funcionar (`401 "Chave de API expirada"`) e a lista mostra "Expirada"; gere outra para substituir.
6. **Copie a chave agora** — ela é mostrada só essa vez (formato `sk_...`). Depois disso só o prefixo fica visível.

A chave herda o perfil e os vínculos de empresa/filial do usuário escolhido — se ele só tem acesso a uma filial, a chave só funciona ali.

## 2. Autenticação — headers obrigatórios em toda chamada

```
Authorization: Bearer <chave>
X-Filial-CnpjCpf: <CNPJ ou CPF da filial>
```

A empresa é derivada automaticamente da filial (cada filial pertence a uma única empresa) — por isso um único header basta, não precisa informar o ID da empresa separadamente. Pode enviar o CNPJ/CPF com ou sem pontuação (`12.345.678/0001-90` ou `12345678000190`), a API ignora formatação.

| Falta / erro | Status |
|---|---|
| `Authorization` ausente ou mal formado | 401 |
| Chave inválida, revogada, ou usuário inativo | 401 |
| Chave expirada | 401 |
| `X-Filial-CnpjCpf` ausente | 400 |
| CNPJ/CPF não corresponde a nenhuma filial, ou usuário sem vínculo com ela | 403 |

**Como achar `X-Filial-CnpjCpf`:** é o mesmo CNPJ/CPF cadastrado na tela **Filiais**. Se não souber de cabeça, posso consultar pra você a qualquer momento. Exemplo real da sua base de dev (filial da empresa demo "Fazenda Modelo Agronegócio Ltda"):

```
X-Filial-CnpjCpf: 12.345.678/0001-90
```

## 3. Base URL

```
http://localhost:3000/api/v1
```
(troque a porta/domínio pelo ambiente que estiver rodando)

## 4. Formato de erro (todas as rotas)

```json
{ "erro": "mensagem legível", "campos": ["nomeDoCampo"] }
```
`campos` só aparece em erros `422` e lista os campos do **corpo que você enviou** que falharam.

| Situação | Status |
|---|---|
| Corpo não é JSON válido | 422 |
| Campo obrigatório faltando / identificador (CNPJ, código, nome) não encontrado | 422 |
| Perfil sem permissão pra ação | 403 |
| Recurso referenciado não existe (ex.: `parcelaId`) | 404 |
| `Idempotency-Key` ainda em processamento (ver abaixo) | 409 |
| Parcela que já tem baixa aguardando aprovação, ou que está paga, cancelada ou renegociada (`POST /baixas`) | 409 — não reenvie: espere a aprovação ou rejeição, ou confira a parcela |
| Limite de requisições atingido (ver abaixo) | 429 |
| Erro inesperado | 500 |

### Limite de requisições

Cada chave pode fazer **60 requisições por minuto**, somando todas as rotas (`GET` e `POST`). A janela é o minuto do relógio: o contador zera na virada. Passou disso, a resposta é `429` com o header `Retry-After` (segundos até a próxima janela):

```json
{ "erro": "Limite de 60 requisições por minuto atingido. Tente de novo em 17 s." }
```

Espere `Retry-After` segundos e reenvie. Uma requisição bloqueada não grava nada (nem reserva a `Idempotency-Key`). A requisição conta assim que a chave é válida, inclusive quando falha depois no header da filial (`400`/`403`).

## 5. Regra geral: identificadores por CNPJ/código/nome, não por UUID interno

Em vez de IDs internos, os campos de fornecedor/cliente/categoria/etc. usam o que você já tem: **CNPJ/CPF** (fornecedor/cliente), **código** (centro de custo, centro de lucro, projeto — o mesmo código que aparece no cadastro), **nome** (categoria financeira, safra — comparação sem diferenciar maiúsc./minúsc.), **agência + conta** (conta bancária). Se não encontrar, a API devolve erro claro em vez de criar o cadastro sozinha. A única exceção é `parcelaId` na baixa (você pega esse ID chamando `GET /titulos` antes).

---

### Reenvio seguro — `Idempotency-Key` (opcional, recomendado)

Todo `POST` aceita o header `Idempotency-Key` (1 a 255 caracteres; use um UUID gerado **por operação**, e repita o mesmo valor ao reenviar a mesma operação após timeout ou erro de rede):

```
Idempotency-Key: 6f1c2e8a-3b4d-4c5e-9f00-1a2b3c4d5e6f
```

| Situação | Resposta |
|---|---|
| Primeira vez | executa normalmente (`201`) |
| Reenvio depois de sucesso | **não executa de novo**: devolve a mesma resposta (mesmo status e corpo) com o header `Idempotent-Replayed: true` |
| Reenvio enquanto a original ainda está rodando | `409` (`erro` fala em chave em processamento) — espere e reenvie; não confunda com o `409` de baixa recusada, que não se resolve reenviando |
| Mesma chave com outro corpo JSON | `422` — gere uma chave nova para uma operação diferente |
| A original falhou (`4xx`/`5xx`) | a chave é liberada: corrija e reenvie com a mesma chave |

A chave vale por usuário + filial + rota e não expira. Sem o header, cada `POST` cria um registro novo (comportamento anterior). Em `/extratos/importar` (multipart) a comparação de corpo não é feita, só a da chave.

Raro: se o servidor cair depois de gravar e antes de responder, a chave fica "em processamento" (`409`) para sempre — confira pelo `GET` se o registro foi criado antes de tentar com uma chave nova.

## 6. Rotas de escrita

### `POST /titulos` — criar conta a pagar/receber
Permissão: `titulo:escrever`.

```json
{
  "tipo": "PAGAR",
  "cnpjCpf": "11.222.333/0001-44",
  "documento": "NF-20456",
  "dataEmissao": "2026-09-10",
  "dataCompetencia": "2026-09-10",
  "categoriaFinanceira": "Insumos Agrícolas",
  "centroCusto": "CC-001",
  "centroLucro": "",
  "safra": "Safra 2025/2026",
  "projeto": "",
  "contaBancariaAgencia": "1234-5",
  "contaBancariaConta": "56789-0",
  "formaPagamento": "Boleto bancário",
  "parcelas": [
    { "dataVencimento": "2026-10-10", "valorOriginal": 12450.00 }
  ]
}
```
- `tipo`: `"PAGAR"` ou `"RECEBER"` (obrigatório).
- `cnpjCpf`: CNPJ do fornecedor (se `PAGAR`) ou CPF/CNPJ do cliente (se `RECEBER`).
- `centroCusto`, `centroLucro`, `safra`, `projeto`, `contaBancariaAgencia`/`contaBancariaConta`, `formaPagamento`: todos opcionais.
- `parcelas`: array, não precisa de `numero` (é atribuído automaticamente por ordem) — pode ter 1 ou várias.
- Resposta `201` com o título criado, incluindo `parcelas[].id` (guarde esse id se for dar baixa depois; também vem em `GET /titulos`, em `itens[].parcelas[].id`).

**Rateio por dimensão (opcional).** `centroCusto`, `centroLucro`, `safra` e `projeto` com um código simples continuam valendo: viram uma linha de 100%. Para dividir uma dimensão, use o campo `rateio` (mesmas quatro chaves; a safra é identificada pelo nome, como no campo simples):

```json
"rateio": {
  "centroCusto": [{ "codigo": "LAV", "percentual": 50 }, { "codigo": "POM", "percentual": 50 }]
}
```

- `percentual` é um **número** de 0,01 a 100, com até 2 casas (`33.33`, não `"33,33"`); a soma de cada dimensão tem de dar exatamente 100.
- Não repita o mesmo código na dimensão. Dimensão sem `rateio` nem código fica sem rateio.
- Erros `422`: código simples e `rateio` na mesma dimensão (`campos: ["rateio.centroCusto"]`, "Informe centroCusto ou rateio.centroCusto, não os dois"); código desconhecido, `percentual` que não é número ou linha sem `codigo` (`campos: ["rateio.centroCusto"]`); soma diferente de 100, percentual fora da faixa, código repetido ou cadastro inativo (`campos: ["rateioCentroCusto"]`, com `rateioCentroLucro`, `rateioSafra` ou `rateioProjeto` nas outras dimensões).
- Na resposta (`201` e `GET`): `centroCustoId`, `centroLucroId`, `safraId` e `projetoId` só vêm preenchidos quando a dimensão tem uma linha de 100%; vazia ou dividida = `null`. O campo `rateio` traz as quatro listas, cada linha com `id`, `codigo` (na safra, o nome), `nome` e `percentual`:

```json
"centroCustoId": null,
"rateio": {
  "centroCusto": [
    { "id": "…", "codigo": "LAV", "nome": "Lavoura", "percentual": 50 },
    { "id": "…", "codigo": "POM", "nome": "Pomar", "percentual": 50 }
  ],
  "centroLucro": [], "safra": [], "projeto": []
}
```

**Classificação fiscal × gerencial (todos opcionais).** Quem já integra sem esses campos continua funcionando: o título nasce com o padrão do fornecedor/cliente (cadastro → "Classificação padrão dos títulos") ou, sem padrão, `FISCAL`.

| Campo | Valores | Observação |
|---|---|---|
| `classificacaoFiscal` | `FISCAL` \| `GERENCIAL` | `FISCAL` = com documento fiscal/oficial; `GERENCIAL` = negociação sem nota |
| `tipoComprovante` | fiscais: `NFE`, `NFCE`, `NFSE`, `CTE`, `NF_PRODUTOR`, `NF_ENTRADA`, `GUIA_TRIBUTO`, `FOLHA_PAGAMENTO`, `TARIFA_BANCARIA`, `CONTRATO`, `OUTRO_FISCAL` · gerenciais: `RECIBO`, `PEDIDO_INTERNO`, `SEM_COMPROVANTE` | Precisa ser do mesmo grupo da classificação |
| `numeroDocumentoFiscal`, `serieDocumentoFiscal` | texto | Só em `FISCAL`; número exige `tipoComprovante` |
| `chaveAcesso` | 44 dígitos (pontuação é ignorada) | Só para `NFE`/`NFCE`/`CTE`; o dígito verificador é conferido |
| `dataEmissaoDocumentoFiscal` | `AAAA-MM-DD` | Data da nota |
| `motivoSemDocumento` | texto | Só em `GERENCIAL` (ex.: "produtor não emite nota") |

```json
{
  "...": "campos do exemplo acima",
  "classificacaoFiscal": "FISCAL",
  "tipoComprovante": "NFE",
  "numeroDocumentoFiscal": "20456",
  "serieDocumentoFiscal": "1",
  "chaveAcesso": "3524 0312 3456 7800 0195 5500 1000 0012 3411 2345 6782"
}
```

Erros `422` (com `campos`): classificação/tipo inválidos, tipo de comprovante do grupo errado, chave inválida, ou **nota já lançada** na filial (mesma chave de acesso, ou mesmo fornecedor/cliente + tipo + série + número).

### `GET /titulos?tipo=PAGAR` (ou `RECEBER`)
Permissão: `titulo:ler`. Sem corpo. `?tipo=` é obrigatório.
- `?classificacao=FISCAL` ou `?classificacao=GERENCIAL` (opcional): filtra pela classificação. Sem o parâmetro, devolve todos. Valor diferente desses dois → `422`.
- **Paginado:** `?limite=` (1 a 500, padrão 100) e `?cursor=`. A resposta é `{ "itens": [...], "proximoCursor": "<id>" | null }`, por data de criação do título (mais recente primeiro). Para a próxima página, repita a mesma URL com `&cursor=<proximoCursor>`; `null` = acabou. O `proximoCursor` é opaco: não interprete nem monte, só devolva como veio. `limite` fora da faixa ou cursor que não é desta listagem → `422` (`campos: ["limite"]` ou `["cursor"]`). Um `422` em `cursor` no meio da paginação (por exemplo, o registro foi alterado ou apagado) significa: comece de novo pela primeira página.

```
GET /titulos?tipo=PAGAR&limite=100
→ { "itens": [ ...100 títulos... ], "proximoCursor": "8c1e..." }
GET /titulos?tipo=PAGAR&limite=100&cursor=8c1e...
→ { "itens": [ ...37 títulos... ], "proximoCursor": null }
```
- Cada título traz `centroCustoId`, `centroLucroId`, `safraId`, `projetoId` e `rateio` (veja `POST /titulos`), `classificacaoFiscal`, `tipoComprovante`, `numeroDocumentoFiscal`, `serieDocumentoFiscal`, `chaveAcesso`, `dataEmissaoDocumentoFiscal`, `motivoSemDocumento`.
- Os objetos aninhados `centroCusto`, `centroLucro`, `safra` e `projeto` não são mais devolvidos. O código e o nome de cada dimensão vêm em `rateio.<dimensão>[]` (cada linha com `id`, `codigo`, `nome` e `percentual`); `centroCustoId`, `centroLucroId`, `safraId` e `projetoId` só vêm preenchidos quando a dimensão tem uma única linha de 100%.

### `POST /lancamentos-bancarios` — lançamento manual
Permissão: `lancamento:escrever`.

```json
{
  "contaBancariaAgencia": "1234-5",
  "contaBancariaConta": "56789-0",
  "data": "2026-09-15",
  "tipo": "SAIDA",
  "valor": 850.00,
  "descricao": "Combustível para colheitadeira",
  "categoriaFinanceira": "Combustíveis e Lubrificantes",
  "centroCusto": "CC-002",
  "centroLucro": "",
  "safra": "",
  "projeto": ""
}
```
- `contaBancariaAgencia`/`contaBancariaConta`: **obrigatórios** aqui (diferente de título).
- `tipo`: `"ENTRADA"` ou `"SAIDA"`.
- `categoriaFinanceira`, `centroCusto`, `centroLucro`, `safra`, `projeto`: opcionais.
- `rateio`: opcional, igual ao do título (veja acima em `POST /titulos`), com os mesmos erros `422` e a mesma resposta (`centroCustoId`… e `rateio`).
- `classificacaoFiscal` (`FISCAL` \| `GERENCIAL`, padrão `FISCAL`), `tipoComprovante` (mesmos valores e regra de grupo do título) e `numeroComprovante` (texto livre): opcionais.

### `GET /lancamentos-bancarios`
Permissão: `lancamento:ler`. Sem corpo.
- `?classificacao=FISCAL` ou `?classificacao=GERENCIAL` (opcional). Transferências entre contas não têm classificação (`classificacaoFiscal: null`) e só aparecem sem o filtro.
- **Paginado** igual a `GET /titulos` (`?limite=`, `?cursor=`, resposta `{ itens, proximoCursor }`), da data mais recente para a mais antiga.
- Cada lançamento traz `centroCustoId`, `centroLucroId`, `safraId`, `projetoId` e `rateio` (veja `POST /titulos`). O lançamento de uma baixa traz o rateio do título; transferência entre contas vem com as listas vazias.

### `POST /baixas` — dar baixa numa parcela (marcar como paga/recebida)
Permissão: `titulo:baixar`.

```json
{
  "parcelaId": "<id vindo de GET /titulos>",
  "data": "2026-10-10",
  "valorPago": 12450.00,
  "valorJuros": 0,
  "valorMulta": 0,
  "valorDesconto": 0,
  "contaBancariaAgencia": "1234-5",
  "contaBancariaConta": "56789-0"
}
```
- `parcelaId` é o **único** campo desta API que exige o ID interno — obtenha via `GET /titulos?tipo=...` (cada título em `itens` vem com `parcelas[].id`).
- `valorJuros`/`valorMulta`/`valorDesconto`: opcionais, default `0`.
- `valorPago` é o total que saiu ou entrou na conta, já com juros e multa e sem o desconto. A baixa aprovada quita da parcela `valorPago − valorJuros − valorMulta + valorDesconto`; o lançamento bancário fica com `valorPago`.
- Se `valorJuros + valorMulta` for maior ou igual a `valorPago + valorDesconto`, responde `422` (`erro`: "Juros e multa não podem ser maiores que o valor pago mais o desconto"; `campos`: `["valorJuros"]`).
- `parcelaId` inexistente → `404`.
- Cada parcela aceita **uma** baixa aguardando aprovação por vez, e só recebe baixa enquanto está em aberto (não paga, cancelada nem renegociada). Se recusar, responde `409` com o motivo em `erro` — reenviar não adianta.
- Baixa rejeitada: `GET /titulos` devolve cada baixa em `itens[].parcelas[].baixas[]` com `statusAprovacao` (`REJEITADO`), `motivoRejeicao` e `avaliadoEm` (quando foi rejeitada). Ela ainda pede ação enquanto `dispensadaEm` for nulo, nenhuma baixa da parcela tiver `criadoEm` posterior a `avaliadoEm` e a parcela não estiver paga, cancelada ou renegociada; nesse caso, registre a baixa de novo com os dados certos.

### `POST /extratos/importar` — importar extrato bancário (OFX)
Permissão: `conciliacao:escrever`. **`multipart/form-data`**, não JSON.

Campos do form-data:
- `arquivo`: o arquivo `.ofx` (file).
- `contaBancariaAgencia`: texto.
- `contaBancariaConta`: texto.

Resposta `201` com o resumo: `{ totalLinhas, linhasNovas, linhasIgnoradas, totalProcessadas, conciliadasAutomaticamente, ... }`.

---

## 7. Rotas de leitura dos cadastros de apoio

Todas: permissão `cadastro:ler`, `GET`, sem corpo, devolvem um array `200`.

| Rota | Escopo |
|---|---|
| `GET /fornecedores` | empresa |
| `GET /clientes` | empresa |
| `GET /categorias-financeiras` | filial |
| `GET /centros-de-custo` | filial |
| `GET /centros-de-lucro` | filial |
| `GET /safras` | filial |
| `GET /projetos` | filial |
| `GET /contas-bancarias` | filial |

Use essas rotas pra conferir o nome/código/CNPJ exato antes de montar o corpo de uma rota de escrita.

`GET /fornecedores` e `GET /clientes` trazem também `classificacaoFiscalPadrao` (`FISCAL`, `GERENCIAL` ou `null`): é a classificação que um título novo daquele parceiro recebe quando o corpo não informa `classificacaoFiscal`.

`GET /categorias-financeiras` traz também `naoOperacional` (`true` ou `false`): categorias de empréstimo, aporte e amortização marcadas assim ficam fora da receita e do custo do Fluxo de caixa estratégico.

---

## 8. Testando no Postman — passo a passo

1. Crie um **Environment** no Postman com as variáveis:
   - `base_url` = `http://localhost:3000/api/v1`
   - `api_key` = a chave `sk_...` que você gerou
   - `filial_cnpjcpf` = `12.345.678/0001-90` (ou o CNPJ/CPF da sua filial)
2. Crie uma **Collection** e, na aba **Authorization** da Collection (não de cada request), escolha **Bearer Token** com valor `{{api_key}}` — assim todas as requests dentro herdam.
3. Ainda na Collection, aba **Headers**, adicione (vale pra todas as requests da collection):
   - `X-Filial-CnpjCpf: {{filial_cnpjcpf}}`
4. Primeira request pra testar (mais simples, só leitura): `GET {{base_url}}/fornecedores` — deve devolver `200` com a lista.
5. Depois teste um `POST {{base_url}}/titulos` com o corpo do exemplo da seção 6 (Body → raw → JSON).
6. Pegue o `parcelas[0].id` da resposta e use num `POST {{base_url}}/baixas`.
7. Pra `POST /extratos/importar`: na aba Body escolha **form-data** (não raw/JSON), adicione a chave `arquivo` como tipo **File** e selecione um `.ofx`, mais as chaves `contaBancariaAgencia`/`contaBancariaConta` como texto.

Se algo voltar `422`, o campo `campos` na resposta te diz exatamente o que revisar.
