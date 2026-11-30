import {
  ROTULOS_CANAL_VENDA,
  ROTULOS_CATEGORIA_PRODUTO,
  ROTULOS_CLASSIFICACAO_FISCAL,
  ROTULOS_CONSERVACAO,
  ROTULOS_FORMA_PAGAMENTO_VENDA,
  ROTULOS_MODALIDADE_CARTAO,
  ROTULOS_MOTIVO_AJUSTE,
  ROTULOS_ORIGEM_RECEPCAO,
  ROTULOS_STATUS_ENTREGA,
  ROTULOS_STATUS_ORDEM_PRODUCAO,
  ROTULOS_STATUS_PARCELA,
  ROTULOS_STATUS_PEDIDO_VENDA,
  ROTULOS_STATUS_SAFRA_PROJETO,
  ROTULOS_TIPO_CATEGORIA_FINANCEIRA,
  ROTULOS_TIPO_COMPROVANTE,
  ROTULOS_TIPO_CONTA_BANCARIA,
  ROTULOS_TIPO_LOCAL,
} from "../schemas/enums";
import { ROTULOS_PERFIL } from "../schemas/usuario";
import { ROTULOS as ROTULOS_PAPEL_DO_TEMA } from "../tema/editor";

/**
 * Dicionário dos campos que a Auditoria mostra: o banco guarda `custoPadraoKg`, a tela mostra "Custo padrão (kg)" e
 * formata o valor pelo tipo (moeda, kg, data, opção…). Campo sem definição aparece com o nome quebrado em palavras e
 * como texto, para não sumir nada. Registrou um campo novo em `registrarAuditoria`? Ponha o rótulo e o tipo aqui; o
 * teste lista os campos conhecidos.
 */

export type TipoCampo =
  | "texto"
  | "moeda"
  | "kg"
  | "percentual"
  | "numero"
  | "data"
  | "dataHora"
  | "booleano"
  | "opcao"
  | "referencia"
  | "listaDeReferencias"
  | "cor"
  | "objeto";

export type DefinicaoCampo = {
  rotulo: string;
  tipo: TipoCampo;
  /** Tipo "opcao": código gravado → texto da tela. */
  opcoes?: Readonly<Record<string, string>>;
  /** "referencia" e "listaDeReferencias": chave do resolvedor de nomes (ex.: "Banco", "LinhaExtrato"). */
  entidade?: string;
  /** "objeto" que é lista de objetos: o campo (ou campos) que casa os itens entre antes e depois (ex.: "modalidade"). */
  chave?: string | readonly string[];
  /** Nome do item na lista (rótulo das mudanças); sem ele, usa o valor do campo `chave`. `posicao` começa em 1. */
  nomeDoItem?: (item: Readonly<Record<string, unknown>>, posicao: number) => string;
  /** Filhos de um "objeto". */
  campos?: Readonly<Record<string, DefinicaoCampo>>;
  /** Tipo "percentual" gravado como fração (0,02 = 2%): a tela multiplica por 100. */
  fracao?: boolean;
};

type Definicoes = Readonly<Record<string, DefinicaoCampo>>;

const texto = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "texto" });
const moeda = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "moeda" });
const kg = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "kg" });
const numero = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "numero" });
const percentual = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "percentual" });
const fracao = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "percentual", fracao: true });
const data = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "data" });
const dataHora = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "dataHora" });
const booleano = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "booleano" });
const cor = (rotulo: string): DefinicaoCampo => ({ rotulo, tipo: "cor" });
const opcao = (rotulo: string, opcoes: Readonly<Record<string, string>>): DefinicaoCampo => ({
  rotulo,
  tipo: "opcao",
  opcoes,
});
const referencia = (rotulo: string, entidade: string): DefinicaoCampo => ({ rotulo, tipo: "referencia", entidade });
const listaDeReferencias = (rotulo: string, entidade: string): DefinicaoCampo => ({
  rotulo,
  tipo: "listaDeReferencias",
  entidade,
});
const objeto = (
  rotulo: string,
  campos: Definicoes,
  chave?: string | readonly string[],
  nomeDoItem?: DefinicaoCampo["nomeDoItem"],
): DefinicaoCampo => ({
  rotulo,
  tipo: "objeto",
  campos,
  ...(chave ? { chave } : {}),
  ...(nomeDoItem ? { nomeDoItem } : {}),
});

/** Itens sem nome próprio (ex.: lançamentos de uma baixa): o id não diz nada a quem lê, então vale a posição. */
const lancamentoPorPosicao = (_item: Readonly<Record<string, unknown>>, posicao: number) => `Lançamento ${posicao}`;

/** "Débito", "Crédito parcelado 2–6x". */
function nomeDaCondicaoDeCartao(item: Readonly<Record<string, unknown>>): string {
  const codigo = String(item.modalidade ?? "");
  const base = Object.hasOwn(ROTULOS_MODALIDADE_CARTAO, codigo)
    ? ROTULOS_MODALIDADE_CARTAO[codigo as keyof typeof ROTULOS_MODALIDADE_CARTAO]
    : codigo;
  if (codigo !== "CREDITO_PARCELADO" || item.parcelasDe == null) return base;
  const de = String(item.parcelasDe);
  const ate = item.parcelasAte == null ? de : String(item.parcelasAte);
  return `${base} ${de === ate ? de : `${de}–${ate}`}x`;
}

// Mapas de opções sem equivalente em `enums.ts`; o texto é o que a tela correspondente usa.
const ROTULOS_MEIO_PAGAMENTO = { PIX: "PIX", DEPOSITO_BANCARIO: "Depósito bancário" };
const ROTULOS_TIPO_CHAVE_PIX = { CPF_CNPJ: "CPF/CNPJ", CELULAR: "Celular", EMAIL: "Email", ALEATORIA: "Chave aleatória" };
const ROTULOS_TIPO_CONTA_TERCEIRO = { CORRENTE: "Corrente", POUPANCA: "Poupança" };
const ROTULOS_TIPO_LANCAMENTO = { ENTRADA: "Entrada", SAIDA: "Saída" };
const ROTULOS_ORIGEM_LANCAMENTO = { MANUAL: "Manual", BAIXA: "Baixa", TRANSFERENCIA: "Transferência" };
const ROTULOS_TIPO_TITULO = { PAGAR: "A pagar", RECEBER: "A receber" };
const ROTULOS_STATUS_BAIXA = { PENDENTE: "Pendente", APROVADO: "Aprovada", REJEITADO: "Rejeitada", ESTORNADO: "Estornada" };
const ROTULOS_STATUS_CONCILIACAO = {
  NAO_CONCILIADO: "Não conciliado",
  SUGESTAO: "Sugestão",
  CONCILIADO: "Conciliado",
  DIVERGENCIA_VALOR: "Divergência de valor",
  DIVERGENCIA_DATA: "Divergência de data",
  DUPLICADO: "Duplicado",
};
const ROTULOS_STATUS_RECEPCAO = { ATIVA: "Ativa", CANCELADA: "Cancelada" };
const ROTULOS_QUALIDADE_FRUTO = { A: "A", B: "B", C: "C" };
const ROTULOS_STATUS_VERIFICACAO = { OK: "OK", VERIFICAR: "Verificar", NAO_SE_APLICA: "Não se aplica" };

/** Campos que têm o mesmo sentido em qualquer entidade. */
export const CAMPOS_COMUNS: Definicoes = {
  id: texto("Código interno"),
  nome: texto("Nome"),
  codigo: texto("Código"),
  descricao: texto("Descrição"),
  observacao: texto("Observação"),
  motivo: texto("Motivo"),
  email: texto("Email"),
  cnpjCpf: texto("CNPJ/CPF"),
  cnpj: texto("CNPJ"),
  contato: texto("Contato"),
  telefone: texto("Telefone"),
  agencia: texto("Agência"),
  conta: texto("Conta"),
  documento: texto("Documento"),
  lote: texto("Lote"),
  ativo: booleano("Ativo"),
  valor: moeda("Valor"),
  data: data("Data"),
  criadoEm: dataHora("Criado em"),
  bancoId: referencia("Banco", "Banco"),
  contaBancariaId: referencia("Conta bancária", "ContaBancaria"),
  categoriaFinanceiraId: referencia("Categoria financeira", "CategoriaFinanceira"),
  centroCustoId: referencia("Centro de custo", "CentroCusto"),
  centroLucroId: referencia("Centro de lucro", "CentroLucro"),
  safraId: referencia("Safra", "Safra"),
  projetoId: referencia("Projeto", "Projeto"),
  rateioCentroCusto: texto("Centro de custo"),
  rateioCentroLucro: texto("Centro de lucro"),
  rateioSafra: texto("Safra"),
  rateioProjeto: texto("Projeto"),
  filialId: referencia("Filial", "Filial"),
  usuarioId: referencia("Usuário", "Usuario"),
  clienteId: referencia("Cliente", "Cliente"),
  fornecedorId: referencia("Fornecedor", "Fornecedor"),
  frutaId: referencia("Fruta", "Fruta"),
  produtoId: referencia("Produto", "Produto"),
  localId: referencia("Local de armazenamento", "LocalArmazenamento"),
  tituloId: referencia("Título", "Titulo"),
  parcelaId: referencia("Parcela", "Parcela"),
  lancamentoBancarioId: referencia("Lançamento bancário", "LancamentoBancario"),
  grupoConciliacaoId: referencia("Conciliação em grupo", "GrupoConciliacao"),
  transferenciaId: texto("Código da transferência"),
  classificacaoFiscal: opcao("Classificação fiscal", ROTULOS_CLASSIFICACAO_FISCAL),
  classificacaoFiscalPadrao: opcao("Classificação fiscal padrão", ROTULOS_CLASSIFICACAO_FISCAL),
  tipoComprovante: opcao("Tipo de comprovante", ROTULOS_TIPO_COMPROVANTE),
  numeroComprovante: texto("Nº do comprovante"),
  meioPagamento: opcao("Meio de pagamento", ROTULOS_MEIO_PAGAMENTO),
  tipoChavePix: opcao("Tipo de chave Pix", ROTULOS_TIPO_CHAVE_PIX),
  chavePix: texto("Chave Pix"),
  tipoContaTerceiro: opcao("Tipo de conta do titular", ROTULOS_TIPO_CONTA_TERCEIRO),
  titularConta: texto("Titular da conta"),
  municipio: texto("Município"),
};

const LINHA_EXTRATO = "LinhaExtrato";

/** Colunas de um lançamento bancário (a exclusão grava o registro inteiro). */
const CAMPOS_LANCAMENTO: Definicoes = {
  ...CAMPOS_COMUNS,
  tipo: opcao("Tipo", ROTULOS_TIPO_LANCAMENTO),
  origem: opcao("Origem", ROTULOS_ORIGEM_LANCAMENTO),
  conciliado: booleano("Conciliado"),
  contaOrigemId: referencia("Conta de origem", "ContaBancaria"),
  contaDestinoId: referencia("Conta de destino", "ContaBancaria"),
  baixaId: texto("Baixa"),
};

function coresDoModo(): Definicoes {
  const campos: Record<string, DefinicaoCampo> = {};
  for (const [papel, rotulo] of Object.entries(ROTULOS_PAPEL_DO_TEMA)) campos[papel] = cor(rotulo);
  campos.graficos = objeto("Gráficos", {});
  return campos;
}

const FONTE_DO_TEMA: Definicoes = { pilha: texto("Pilha de fontes"), google: texto("Fontes do Google") };

// Rótulos vazios (tema e cores): as mudanças do tema aparecem como "Cores claras · Primária", sem o prefixo "Tema".
const CAMPO_TEMA = objeto("", {
  nome: texto("Nome do tema"),
  raio: texto("Arredondamento dos cantos"),
  cores: objeto("", {
    claro: objeto("Cores claras", coresDoModo()),
    escuro: objeto("Cores escuras", coresDoModo()),
  }),
  fontes: objeto("Fontes", {
    texto: objeto("Fonte do texto", FONTE_DO_TEMA),
    titulos: objeto("Fonte dos títulos", FONTE_DO_TEMA),
  }),
});

/** Campos por entidade (código de `registrarAuditoria`); têm prioridade sobre `CAMPOS_COMUNS`. */
export const CAMPOS_POR_ENTIDADE: Readonly<Record<string, Definicoes>> = {
  Cliente: {
    canalVenda: opcao("Canal de venda", ROTULOS_CANAL_VENDA),
    enderecoEntrega: texto("Endereço de entrega"),
    retiraNaPropriedade: booleano("Retira na propriedade"),
  },
  Fornecedor: {},
  CategoriaFinanceira: {
    tipo: opcao("Tipo", ROTULOS_TIPO_CATEGORIA_FINANCEIRA),
    parentId: referencia("Categoria pai", "CategoriaFinanceira"),
    naoOperacional: booleano("Não operacional"),
  },
  CentroCusto: { parentId: referencia("Centro de custo pai", "CentroCusto") },
  CentroLucro: {},
  Banco: {},
  Safra: {
    status: opcao("Situação", ROTULOS_STATUS_SAFRA_PROJETO),
    dataInicio: data("Data de início"),
    dataFim: data("Data de fim"),
  },
  Projeto: { status: opcao("Situação", ROTULOS_STATUS_SAFRA_PROJETO) },
  ContaBancaria: {
    tipo: opcao("Tipo", ROTULOS_TIPO_CONTA_BANCARIA),
    moeda: texto("Moeda"),
    saldoInicial: moeda("Saldo inicial"),
  },
  Titulo: {
    tipo: opcao("Tipo", ROTULOS_TIPO_TITULO),
    parcelas: numero("Nº de parcelas"),
    formaPagamento: texto("Forma de pagamento"),
    dataEmissao: data("Data de emissão"),
    dataCompetencia: data("Data de competência"),
    numeroDocumentoFiscal: texto("Nº do documento fiscal"),
    serieDocumentoFiscal: texto("Série do documento fiscal"),
    chaveAcesso: texto("Chave de acesso"),
    dataEmissaoDocumentoFiscal: data("Data de emissão do documento fiscal"),
    motivoSemDocumento: texto("Motivo de não ter documento"),
    motivoReclassificacao: texto("Motivo da reclassificação"),
  },
  Parcela: {
    status: opcao("Situação", ROTULOS_STATUS_PARCELA),
    dataVencimento: data("Vencimento"),
    novasParcelas: listaDeReferencias("Novas parcelas", "Parcela"),
    baixaRecebimentoId: texto("Baixa do recebimento"),
    baixaTaxaId: texto("Baixa da taxa"),
  },
  Baixa: {
    valorPago: moeda("Valor pago"),
    statusAprovacao: opcao("Situação", ROTULOS_STATUS_BAIXA),
    motivoRejeicao: texto("Motivo da rejeição"),
    motivoEstorno: texto("Motivo do estorno"),
    dispensadaEm: dataHora("Dispensada em"),
    motivoDispensa: texto("Motivo da dispensa"),
    lancamentos: objeto("Lançamentos", CAMPOS_LANCAMENTO, "id", lancamentoPorPosicao),
  },
  Anexo: { nomeArquivo: texto("Nome do arquivo") },
  Filial: {},
  UsuarioEmpresaFilial: {
    temAcesso: booleano("Tem acesso"),
    podeAlterar: booleano("Pode alterar"),
  },
  UsuarioEmpresa: { perfil: opcao("Perfil", ROTULOS_PERFIL) },
  Usuario: { trocarSenha: booleano("Precisa trocar a senha") },
  ApiKey: {
    nome: texto("Nome da chave"),
    prefixo: texto("Início da chave"),
    expiraEm: dataHora("Expira em"),
    revogadaEm: dataHora("Revogada em"),
  },
  LancamentoBancario: {
    ...CAMPOS_LANCAMENTO,
    lancamentos: objeto("Lançamentos", CAMPOS_LANCAMENTO, "id", lancamentoPorPosicao),
  },
  SaldoBancarioInformado: { saldo: moeda("Saldo informado") },
  CenarioEstrategico: {
    taxaJurosAnual: fracao("Taxa de juros ao ano"),
    crescimentoCustos: fracao("Crescimento dos custos"),
    crescimentoReceita: fracao("Crescimento da receita"),
    capexPercentualReceita: fracao("Investimento (% da receita)"),
    novoEndividamentoAnual: moeda("Novo endividamento ao ano"),
  },
  Orcamento: {},
  OrcamentoSafra: {},
  Conciliacao: {
    status: opcao("Situação", ROTULOS_STATUS_CONCILIACAO),
    linhaIds: listaDeReferencias("Linhas do extrato", LINHA_EXTRATO),
    lancamentoIds: listaDeReferencias("Lançamentos", "LancamentoBancario"),
  },
  GrupoConciliacao: {
    linhaIds: listaDeReferencias("Linhas do extrato", LINHA_EXTRATO),
    lancamentoIds: listaDeReferencias("Lançamentos", "LancamentoBancario"),
    totalLinhas: moeda("Total das linhas do extrato"),
    totalLancamentos: moeda("Total dos lançamentos"),
    lancamentoDiferencaId: referencia("Lançamento da diferença", "LancamentoBancario"),
  },
  ExtratoImportado: {
    nomeArquivo: texto("Nome do arquivo"),
    totalLinhas: numero("Total de linhas"),
    linhasNovas: numero("Linhas novas"),
    linhasIgnoradas: numero("Linhas ignoradas"),
  },
  Empresa: {
    razaoSocial: texto("Razão social"),
    nomeFantasia: texto("Nome fantasia"),
    moedaPadrao: texto("Moeda padrão"),
    corPrimaria: cor("Cor primária"),
    exigirAprovacaoPorOutro: booleano("Exigir aprovação por outra pessoa"),
    tema: CAMPO_TEMA,
  },
  Fruta: {
    custoPadraoKg: moeda("Custo padrão (kg)"),
    exigeBranqueamento: booleano("Exige branqueamento"),
  },
  Insumo: {
    unidade: texto("Unidade"),
    custoUnitario: moeda("Custo unitário"),
  },
  Produto: {
    categoria: opcao("Categoria", ROTULOS_CATEGORIA_PRODUTO),
    conservacao: opcao("Conservação", ROTULOS_CONSERVACAO),
    validadeDias: numero("Validade (dias)"),
    precoReferenciaKg: moeda("Preço de referência (kg)"),
    armazenamento: texto("Armazenamento"),
    unidadeComercial: texto("Unidade comercial"),
    fatorUnidadeKg: kg("Peso da unidade comercial"),
    textoEtiqueta: texto("Texto da etiqueta"),
    diasLiberacaoVencido: numero("Dias de liberação do vencido"),
  },
  Talhao: {
    areaHa: numero("Área (ha)"),
    anoPlantio: numero("Ano de plantio"),
    espacamento: texto("Espaçamento"),
  },
  LocalArmazenamento: {
    tipo: opcao("Tipo", ROTULOS_TIPO_LOCAL),
    temperatura: texto("Temperatura"),
    capacidadeKg: kg("Capacidade"),
  },
  ConfiguracaoProducao: {
    registroAdepara: texto("Registro ADEPARA"),
    enderecoEtiqueta: texto("Endereço da etiqueta"),
    alertaVencimentoCongeladoDias: numero("Alerta de vencimento do congelado (dias)"),
    alertaVencimentoResfriadoDias: numero("Alerta de vencimento do resfriado (dias)"),
    branqueamentoTemperaturaMinC: numero("Temperatura mínima do branqueamento (°C)"),
    branqueamentoTempoMinS: numero("Tempo mínimo do branqueamento (s)"),
    toleranciaBalancoMassa: fracao("Tolerância do balanço de massa"),
    categoriaCompraFrutoId: referencia("Categoria da compra de fruto", "CategoriaFinanceira"),
    prazoPagamentoProdutorDias: numero("Prazo de pagamento ao produtor (dias)"),
    categoriaVendaId: referencia("Categoria da venda", "CategoriaFinanceira"),
    contaRecebimentoPadraoId: referencia("Conta de recebimento padrão", "ContaBancaria"),
    contaCaixaPadraoId: referencia("Conta de caixa padrão", "ContaBancaria"),
  },
  RecepcaoFruto: {
    origem: opcao("Origem", ROTULOS_ORIGEM_RECEPCAO),
    liquidoKg: kg("Peso líquido"),
    precoKg: moeda("Preço (kg)"),
    valorTotal: moeda("Valor total"),
    qualidade: opcao("Qualidade", ROTULOS_QUALIDADE_FRUTO),
    status: opcao("Situação", ROTULOS_STATUS_RECEPCAO),
  },
  Lote: {
    saldoKg: kg("Saldo"),
    localDestinoId: referencia("Local de destino", "LocalArmazenamento"),
    kg: kg("Quantidade transferida"),
    loteDestino: texto("Lote de destino"),
    loteCriado: booleano("Lote novo criado"),
    liberadoAte: data("Liberado até"),
    familia: texto("Lotes da família"),
  },
  AjusteEstoque: {
    motivo: opcao("Motivo", ROTULOS_MOTIVO_AJUSTE),
    quantidadeKg: kg("Quantidade"),
    estornado: booleano("Estornado"),
  },
  OperadoraCartao: {
    categoriaTaxaId: referencia("Categoria da taxa", "CategoriaFinanceira"),
    condicoes: objeto(
      "Condições",
      {
        modalidade: opcao("Modalidade", ROTULOS_MODALIDADE_CARTAO),
        parcelasDe: numero("Parcelas de"),
        parcelasAte: numero("Parcelas até"),
        taxaPercentual: percentual("Taxa"),
        prazoDias: numero("Prazo (dias)"),
        antecipado: booleano("Antecipado"),
      },
      ["modalidade", "parcelasDe"],
      nomeDaCondicaoDeCartao,
    ),
  },
  PedidoVenda: {
    numero: numero("Nº do pedido"),
    formaPagamento: opcao("Forma de pagamento", ROTULOS_FORMA_PAGAMENTO_VENDA),
    condicaoPagamento: texto("Condição de pagamento"),
    status: opcao("Situação", ROTULOS_STATUS_PEDIDO_VENDA),
    tituloTaxaId: referencia("Título da taxa", "Titulo"),
    baixaAutomaticaId: texto("Baixa automática"),
    lancamentosApagados: numero("Lançamentos apagados"),
    parcelas: objeto("Parcelas", { dataVencimento: data("Vencimento"), valor: moeda("Valor") }),
    cartao: objeto("Cartão", {
      operadora: texto("Operadora"),
      modalidade: opcao("Modalidade", ROTULOS_MODALIDADE_CARTAO),
      parcelas: numero("Nº de parcelas"),
      taxaPercentual: percentual("Taxa"),
      repasses: objeto("Repasses", {
        numero: numero("Nº"),
        data: data("Data"),
        bruto: moeda("Valor bruto"),
        taxa: moeda("Taxa"),
        liquido: moeda("Valor líquido"),
      }),
    }),
    itens: objeto(
      "Itens",
      {
        lote: texto("Lote"),
        quantidadeKg: kg("Quantidade"),
        precoKg: moeda("Preço (kg)"),
        custoKg: moeda("Custo (kg)"),
        motivoLiberacaoVencido: texto("Motivo da liberação do vencido"),
      },
      "lote",
    ),
  },
  Entrega: {
    dataPrevista: data("Data prevista"),
    endereco: texto("Endereço"),
    responsavel: texto("Responsável"),
    status: opcao("Situação", ROTULOS_STATUS_ENTREGA),
    dataRealizada: data("Data realizada"),
    recebidoPor: texto("Recebido por"),
  },
  OrdemProducao: {
    numero: texto("Nº da OP"),
    responsavel: texto("Responsável"),
    status: opcao("Situação", ROTULOS_STATUS_ORDEM_PRODUCAO),
    branqueamentoTemperaturaC: numero("Temperatura do branqueamento (°C)"),
    branqueamentoTempoS: numero("Tempo do branqueamento (s)"),
    aguaLitros: numero("Água (L)"),
    carocoResiduoKg: kg("Caroço e resíduo"),
    perdaKg: kg("Perda"),
    quantidadeKg: kg("Quantidade"),
    custoKg: moeda("Custo (kg)"),
    custoKgPolpa: moeda("Custo da polpa (kg)"),
    motivoLiberacaoVencido: texto("Motivo da liberação do vencido"),
    produto: texto("Produto"),
    local: texto("Local"),
    embalagens: numero("Embalagens"),
    insumo: texto("Insumo"),
    quantidade: numero("Quantidade"),
    custoUnitario: moeda("Custo unitário"),
    consumosEstornados: numero("Consumos estornados"),
    polpasZeradas: numero("Polpas zeradas"),
    rendimento: fracao("Rendimento"),
    branqueamento: opcao("Branqueamento", ROTULOS_STATUS_VERIFICACAO),
    confirmouVerificar: booleano("Confirmou itens a verificar"),
    custo: objeto("Custo", {
      custoFrutoTotal: moeda("Custo do fruto"),
      custoInsumosTotal: moeda("Custo dos insumos"),
      custoTotal: moeda("Custo total"),
      custoKgPolpa: moeda("Custo da polpa (kg)"),
    }),
    balanco: objeto("Balanço de massa", {
      diferencaKg: kg("Diferença"),
      percentual: fracao("Diferença (%)"),
      status: opcao("Situação", ROTULOS_STATUS_VERIFICACAO),
    }),
    rateio: objeto(
      "Rateio do custo",
      {
        produto: texto("Produto"),
        kg: kg("Quantidade"),
        precoKg: moeda("Preço (kg)"),
        custoKg: moeda("Custo (kg)"),
      },
      "produto",
    ),
  },
};

/** Nome do campo em palavras: "custoPadraoKg" → "custo padrao kg". */
export function rotuloPorPalavras(campo: string): string {
  return campo.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
}

/** Definição do campo na entidade; sem cadastro, rótulo em palavras e tipo texto (`conhecido: false`). */
export function definicaoDoCampo(entidade: string, campo: string): DefinicaoCampo & { conhecido: boolean } {
  const daEntidade = Object.hasOwn(CAMPOS_POR_ENTIDADE, entidade) ? CAMPOS_POR_ENTIDADE[entidade] : undefined;
  if (daEntidade && Object.hasOwn(daEntidade, campo)) return { ...daEntidade[campo], conhecido: true };
  if (Object.hasOwn(CAMPOS_COMUNS, campo)) return { ...CAMPOS_COMUNS[campo], conhecido: true };
  return { rotulo: rotuloPorPalavras(campo), tipo: "texto", conhecido: false };
}
