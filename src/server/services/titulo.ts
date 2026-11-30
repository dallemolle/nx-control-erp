import { prisma } from "@/server/db/client";
import { requirePermission, requireAlteracaoFilial } from "@/server/auth/permissions";
import { registrarAuditoria, type ClientePrisma } from "@/server/audit/registrar";
import { recalcularEPersistirStatusParcela, calcularStatusParcela, valoresDaBaixa } from "@/server/services/parcela";
import { SEM_VALOR } from "@/lib/schemas/enums";
import { parcelaTemRejeicaoEmAberto } from "@/lib/financeiro/rejeicaoEmAberto";
import {
  ErroClassificacaoFiscal,
  garantirComprovanteValido,
  resolverClassificacao,
} from "@/server/services/classificacaoFiscal";
import type { SessaoAtiva } from "@/server/auth/sessao";
import { garantirSemBaixaPendente } from "./baixa";
import { validarReferenciasDoLancamento } from "./referenciasDoLancamento";
import { idUnico, type RateioPorDimensao } from "@/lib/financeiro/rateio";
import { rateioDosDados } from "@/lib/schemas/rateio";
import { gravarRateioDoTitulo, rateioDasLinhas, SELECT_RATEIO, textosDoRateio } from "./rateio";
import {
  argumentosDeCursor,
  CursorInvalidoError,
  montarPagina,
  type Pagina,
  type Paginacao,
} from "@/server/services/paginacao";
import type { ClassificacaoFiscal, Prisma, StatusParcela, TipoComprovante, TipoTitulo } from "@prisma/client";
import type { TituloFormValues, TituloHeaderFormValues } from "@/lib/schemas/titulo";

export type FiltroTitulos = {
  categoriaId?: string;
  contraparteId?: string;
  centroCustoId?: string;
  centroLucroId?: string;
  safraId?: string;
  projetoId?: string;
  status?: StatusParcela;
  vencimentoDe?: Date;
  vencimentoAte?: Date;
  classificacao?: ClassificacaoFiscal;
  /** Só títulos com alguma parcela com baixa rejeitada em aberto (aviso de Contas a pagar/receber). */
  rejeitadas?: true;
  /** Um título só: o link das Pendências fiscais abre a lista nele (sempre dentro da filial). */
  tituloId?: string;
};

export function parcelaBateFiltroDeParcela(
  parcela: { status: StatusParcela; dataVencimento: Date },
  filtros: Pick<FiltroTitulos, "status" | "vencimentoDe" | "vencimentoAte">,
): boolean {
  if (filtros.status !== undefined && parcela.status !== filtros.status) return false;
  if (filtros.vencimentoDe !== undefined && parcela.dataVencimento < filtros.vencimentoDe) return false;
  if (filtros.vencimentoAte !== undefined && parcela.dataVencimento > filtros.vencimentoAte) return false;
  return true;
}

function contraparteCampo(tipo: TipoTitulo, contraparteId: string) {
  return tipo === "PAGAR"
    ? { fornecedorId: contraparteId, clienteId: null }
    : { fornecedorId: null, clienteId: contraparteId };
}

/**
 * Converte o valor de um campo opcional vindo do formulário para `null`.
 * Trata tanto a string vazia quanto o sentinela `SEM_VALOR` ("__nenhum__"),
 * que é o que o `Select` posta quando a opção "Nenhum" está selecionada —
 * sem isso o sentinela chegaria ao Prisma como id de FK e estouraria P2003.
 */
function normalizarOpcional(valor: string | undefined): string | null {
  return valor && valor.length > 0 && valor !== SEM_VALOR ? valor : null;
}

/** Campos do cabeçalho já normalizados — mesma forma usada na escrita e no diff de auditoria. */
function camposNormalizados(tipo: TipoTitulo, dados: TituloHeaderFormValues) {
  return {
    ...contraparteCampo(tipo, dados.contraparteId),
    documento: dados.documento,
    dataEmissao: dados.dataEmissao,
    dataCompetencia: dados.dataCompetencia,
    categoriaFinanceiraId: dados.categoriaFinanceiraId,
    contaBancariaId: normalizarOpcional(dados.contaBancariaId),
    formaPagamento: normalizarOpcional(dados.formaPagamento),
  };
}

/** Colunas antigas das dimensões (escrita de compatibilidade até a Tarefa 10): só o rateio de uma linha de 100%. */
function colunasDasDimensoes(rateio: RateioPorDimensao) {
  return {
    centroCustoId: idUnico(rateio.CENTRO_CUSTO),
    centroLucroId: idUnico(rateio.CENTRO_LUCRO),
    safraId: idUnico(rateio.SAFRA),
    projetoId: idUnico(rateio.PROJETO),
  };
}

/** Dados do documento fiscal já normalizados, para a classificação já resolvida. */
function camposFiscaisNormalizados(dados: TituloHeaderFormValues, classificacaoFiscal: ClassificacaoFiscal) {
  return {
    classificacaoFiscal,
    tipoComprovante: normalizarOpcional(dados.tipoComprovante) as TipoComprovante | null,
    numeroDocumentoFiscal: normalizarOpcional(dados.numeroDocumentoFiscal),
    serieDocumentoFiscal: normalizarOpcional(dados.serieDocumentoFiscal),
    chaveAcesso: normalizarOpcional(dados.chaveAcesso),
    dataEmissaoDocumentoFiscal: dados.dataEmissaoDocumentoFiscal instanceof Date ? dados.dataEmissaoDocumentoFiscal : null,
    // Motivo de "sem nota" só faz sentido no gerencial.
    motivoSemDocumento: classificacaoFiscal === "GERENCIAL" ? normalizarOpcional(dados.motivoSemDocumento) : null,
  };
}

type CamposFiscais = ReturnType<typeof camposFiscaisNormalizados>;

/**
 * Impede lançar a mesma nota duas vezes na filial: pela chave de acesso, ou por
 * contraparte + tipo + série + número. Títulos inativos não contam.
 */
async function garantirNotaNaoDuplicada(
  db: ClientePrisma,
  filialId: string,
  tipo: TipoTitulo,
  contraparteId: string,
  fiscais: CamposFiscais,
  tituloIdIgnorado?: string,
): Promise<void> {
  const base = { filialId, ativo: true, ...(tituloIdIgnorado && { id: { not: tituloIdIgnorado } }) };

  if (fiscais.chaveAcesso) {
    const existente = await db.titulo.findFirst({
      where: { ...base, chaveAcesso: fiscais.chaveAcesso },
      select: { documento: true },
    });
    if (existente) {
      throw new ErroClassificacaoFiscal(`Esta nota já está lançada no título ${existente.documento}`, ["chaveAcesso"]);
    }
  }

  if (fiscais.numeroDocumentoFiscal && fiscais.tipoComprovante) {
    const existente = await db.titulo.findFirst({
      where: {
        ...base,
        ...contraparteCampo(tipo, contraparteId),
        tipoComprovante: fiscais.tipoComprovante,
        serieDocumentoFiscal: fiscais.serieDocumentoFiscal,
        numeroDocumentoFiscal: fiscais.numeroDocumentoFiscal,
      },
      select: { documento: true },
    });
    if (existente) {
      throw new ErroClassificacaoFiscal(
        `Esta nota (mesmo número e série) já está lançada para esta contraparte no título ${existente.documento}`,
        ["numeroDocumentoFiscal"],
      );
    }
  }
}

/**
 * Garante que todo id referenciado pelo título pertence à filial/empresa da sessão.
 * A FK do banco só prova que a linha existe em *alguma* filial — sem esta checagem
 * um id colado à mão (especialmente via importação CSV) vazaria dados entre tenants.
 */
/** Quem cria o título: a sessão do usuário ou o contexto de outro módulo (recepção, venda). */
export type ContextoTitulo = Pick<SessaoAtiva, "empresaId" | "filialId" | "usuarioId">;

export async function validarReferenciasDoTitulo(
  sessao: ContextoTitulo,
  tipo: TipoTitulo,
  dados: TituloHeaderFormValues,
  db: ClientePrisma = prisma,
  /** Na edição: a contraparte, a conta, a categoria e o rateio que o título já tem (podem continuar mesmo inativos). */
  atual: {
    contraparteId: string | null;
    contaBancariaId: string | null;
    categoriaFinanceiraId?: string | null;
    rateio?: RateioPorDimensao;
  } = {
    contraparteId: null,
    contaBancariaId: null,
  },
): Promise<{ classificacaoFiscalPadrao: ClassificacaoFiscal | null }> {
  const campos = camposNormalizados(tipo, dados);
  const filialId = sessao.filialId;

  // Categoria e dimensões: da filial e ativas (na edição, as que o título já tem podem ficar).
  await validarReferenciasDoLancamento(
    filialId,
    {
      categoriaFinanceiraId: campos.categoriaFinanceiraId,
      rateio: rateioDosDados(dados),
    },
    {
      db,
      atual: {
        categoriaFinanceiraId: atual.categoriaFinanceiraId,
        rateio: atual.rateio,
      },
    },
  );
  if (
    campos.contaBancariaId &&
    !(await db.contaBancaria.findFirst({ where: { id: campos.contaBancariaId, filialId } }))
  ) {
    throw new Error("Conta bancária não pertence à filial ativa");
  }
  // Conta inativa não recebe título novo (o que cair nela ficaria fora das telas de saldo); na edição, a já
  // escolhida pode ficar.
  if (campos.contaBancariaId && campos.contaBancariaId !== atual.contaBancariaId) {
    const conta = await db.contaBancaria.findFirst({ where: { id: campos.contaBancariaId }, select: { ativo: true } });
    if (conta && !conta.ativo) {
      throw new Error("Conta bancária inativa: escolha uma conta ativa (ou reative esta no cadastro)");
    }
  }

  const contraparte =
    tipo === "PAGAR"
      ? await db.fornecedor.findFirst({
          where: { id: dados.contraparteId, empresaId: sessao.empresaId },
        })
      : await db.cliente.findFirst({ where: { id: dados.contraparteId, empresaId: sessao.empresaId } });

  if (!contraparte) {
    throw new Error(
      `${tipo === "PAGAR" ? "Fornecedor" : "Cliente"} não pertence à empresa ativa`,
    );
  }
  // Inativo não recebe título novo; na edição, o já escolhido pode ficar (só não troca para outro inativo).
  if (!contraparte.ativo && contraparte.id !== atual.contraparteId) {
    throw new Error(
      `${tipo === "PAGAR" ? "Fornecedor" : "Cliente"} inativo: reative o cadastro para lançar título para ele`,
    );
  }

  return { classificacaoFiscalPadrao: contraparte.classificacaoFiscalPadrao };
}

/** Filtros aceitos pela API: sem os de parcela, que filtram depois da busca e encolheriam a página. */
export type FiltroTitulosApi = Pick<
  FiltroTitulos,
  "categoriaId" | "contraparteId" | "centroCustoId" | "centroLucroId" | "safraId" | "projetoId" | "classificacao"
>;

const INCLUDE_LISTAGEM_TITULOS = {
  _count: { select: { anexos: true } },
  fornecedor: true,
  cliente: true,
  categoriaFinanceira: true,
  rateios: {
    select: {
      ...SELECT_RATEIO,
      centroCusto: { select: { nome: true, codigo: true } },
      centroLucro: { select: { nome: true, codigo: true } },
      safra: { select: { nome: true } },
      projeto: { select: { nome: true, codigo: true } },
    },
  },
  contaBancaria: { include: { banco: true } },
  parcelas: { include: { baixas: true }, orderBy: { numero: "asc" } },
} satisfies Prisma.TituloInclude;

/** Só a tela: a API devolve `INCLUDE_LISTAGEM_TITULOS` cru, então estas relações não podem vazar para lá. */
const INCLUDE_TELA_TITULOS = {
  ...INCLUDE_LISTAGEM_TITULOS,
  // Banco do cadastro, para os dados bancários no detalhe do título e na baixa.
  fornecedor: { include: { banco: { select: { codigo: true, nome: true } } } },
  cliente: { include: { banco: { select: { codigo: true, nome: true } } } },
  parcelas: {
    include: {
      // A tela lista as baixas na parcela (todas, inclusive rejeitadas) com conta, pessoas e se dá para estornar.
      baixas: {
        include: {
          contaBancaria: { include: { banco: true } },
          usuario: { select: { nome: true } },
          avaliadoPor: { select: { nome: true } },
          estornadoPor: { select: { nome: true } },
          dispensadaPor: { select: { nome: true } },
          lancamentos: { select: { grupoConciliacaoId: true } },
          repasseRecebimento: { select: { id: true } },
          repasseTaxa: { select: { id: true } },
        },
      },
    },
    orderBy: { numero: "asc" },
  },
} satisfies Prisma.TituloInclude;

/** `id` desempata títulos criados no mesmo instante — sem ele a paginação repete ou pula itens. */
const ORDEM_LISTAGEM_TITULOS = [
  { criadoEm: "desc" },
  { id: "desc" },
] satisfies Prisma.TituloOrderByWithRelationInput[];

type TituloListado = Prisma.TituloGetPayload<{ include: typeof INCLUDE_LISTAGEM_TITULOS }>;

function whereListagemTitulos(
  filialId: string,
  tipo: TipoTitulo,
  filtros: FiltroTitulosApi & Pick<FiltroTitulos, "tituloId">,
): Prisma.TituloWhereInput {
  return {
    filialId,
    tipo,
    ...(filtros.tituloId && { id: filtros.tituloId }),
    ...(filtros.categoriaId && { categoriaFinanceiraId: filtros.categoriaId }),
    ...(filtros.contraparteId &&
      (tipo === "PAGAR" ? { fornecedorId: filtros.contraparteId } : { clienteId: filtros.contraparteId })),
    ...(filtros.classificacao && { classificacaoFiscal: filtros.classificacao }),
    // Uma condição por dimensão: duas dimensões filtradas juntas valem as duas (AND), não só a última.
    AND: [
      ...(filtros.centroCustoId ? [{ rateios: { some: { centroCustoId: filtros.centroCustoId } } }] : []),
      ...(filtros.centroLucroId ? [{ rateios: { some: { centroLucroId: filtros.centroLucroId } } }] : []),
      ...(filtros.safraId ? [{ rateios: { some: { safraId: filtros.safraId } } }] : []),
      ...(filtros.projetoId ? [{ rateios: { some: { projetoId: filtros.projetoId } } }] : []),
    ],
  };
}

/**
 * Recalcula em memória a partir das parcelas/baixas já carregadas e persiste as
 * divergências com um `updateMany` por status — evita 1 SELECT + 1 UPDATE por parcela.
 * Atualiza os objetos recebidos para ficarem coerentes com o que foi persistido.
 */
async function sincronizarStatusDasParcelas(titulos: TituloListado[]): Promise<void> {
  const hoje = new Date();
  const idsPorStatus = new Map<StatusParcela, string[]>();

  for (const titulo of titulos) {
    for (const parcela of titulo.parcelas) {
      const statusCalculado = calcularStatusParcela(
        {
          valorAtualizado: Number(parcela.valorAtualizado),
          dataVencimento: parcela.dataVencimento,
          status: parcela.status,
        },
        parcela.baixas
          .filter((baixa) => baixa.statusAprovacao === "APROVADO")
          .map(valoresDaBaixa),
        hoje,
      );

      if (statusCalculado !== parcela.status) {
        const ids = idsPorStatus.get(statusCalculado);
        if (ids) ids.push(parcela.id);
        else idsPorStatus.set(statusCalculado, [parcela.id]);
        parcela.status = statusCalculado;
      }
    }
  }

  for (const [status, ids] of idsPorStatus) {
    // Nunca sobrescreve estado terminal: a lista leu o status antes, e um cancelamento ou renegociação pode ter
    // sido gravado no meio (sem esta condição, a lista "descancelaria" a parcela).
    await prisma.parcela.updateMany({
      where: { id: { in: ids }, status: { notIn: ["CANCELADO", "RENEGOCIADO"] } },
      data: { status },
    });
  }
}

export async function listarTitulos(filialId: string, tipo: TipoTitulo, filtros: FiltroTitulos = {}) {
  const titulos = await prisma.titulo.findMany({
    where: whereListagemTitulos(filialId, tipo, filtros),
    include: INCLUDE_TELA_TITULOS,
    orderBy: ORDEM_LISTAGEM_TITULOS,
  });
  await sincronizarStatusDasParcelas(titulos);

  const temFiltroDeParcela =
    filtros.status !== undefined ||
    filtros.vencimentoDe !== undefined ||
    filtros.vencimentoAte !== undefined ||
    filtros.rejeitadas !== undefined;
  if (!temFiltroDeParcela) return titulos;

  return titulos.filter((titulo) =>
    titulo.parcelas.some(
      (parcela) =>
        parcelaBateFiltroDeParcela(parcela, filtros) && (!filtros.rejeitadas || parcelaTemRejeicaoEmAberto(parcela)),
    ),
  );
}

/** Versão da API: uma página por vez, ordenada por criação (mais novo primeiro). */
export async function listarTitulosPaginado(
  filialId: string,
  tipo: TipoTitulo,
  filtros: FiltroTitulosApi,
  paginacao: Paginacao,
): Promise<Pagina<TituloListado>> {
  const where = whereListagemTitulos(filialId, tipo, filtros);
  if (paginacao.cursor) {
    // O cursor tem de estar dentro da própria listagem (filtros incluídos), senão o skip: 1 pula uma linha válida.
    const doCursor = await prisma.titulo.findFirst({ where: { ...where, id: paginacao.cursor }, select: { id: true } });
    if (!doCursor) throw new CursorInvalidoError();
  }

  const linhas = await prisma.titulo.findMany({
    where,
    include: INCLUDE_LISTAGEM_TITULOS,
    orderBy: ORDEM_LISTAGEM_TITULOS,
    ...argumentosDeCursor(paginacao),
  });
  const pagina = montarPagina(linhas, paginacao.limite);
  await sincronizarStatusDasParcelas(pagina.itens);
  return pagina;
}

export async function criarTitulo(
  sessao: SessaoAtiva,
  tipo: TipoTitulo,
  dados: TituloFormValues,
  db: ClientePrisma = prisma,
) {
  requirePermission(sessao.perfil, "titulo:escrever");
  requireAlteracaoFilial(sessao.podeAlterarFilial);
  return criarTituloInterno(sessao, tipo, dados, db);
}

/**
 * Núcleo da criação de título, sem checagem de perfil: usado por `criarTitulo`
 * e por módulos que geram títulos como parte da própria operação (a recepção de
 * fruto cria a conta a pagar com a permissão `producao:escrever`). Quem chama
 * é responsável pela permissão; validação, classificação fiscal e auditoria
 * ficam aqui.
 */
export async function criarTituloInterno(
  sessao: ContextoTitulo,
  tipo: TipoTitulo,
  dados: TituloFormValues,
  db: ClientePrisma,
) {
  const { classificacaoFiscalPadrao } = await validarReferenciasDoTitulo(sessao, tipo, dados, db);
  const rateio = rateioDosDados(dados);

  const classificacaoFiscal = resolverClassificacao(dados.classificacaoFiscal || undefined, classificacaoFiscalPadrao);
  const fiscais = camposFiscaisNormalizados(dados, classificacaoFiscal);
  garantirComprovanteValido(fiscais);
  await garantirNotaNaoDuplicada(db, sessao.filialId, tipo, dados.contraparteId, fiscais);

  const titulo = await db.titulo.create({
    data: {
      filialId: sessao.filialId,
      tipo,
      ...camposNormalizados(tipo, dados),
      ...colunasDasDimensoes(rateio),
      ...fiscais,
      parcelas: {
        create: dados.parcelas.map((parcela) => ({
          numero: parcela.numero,
          dataVencimento: parcela.dataVencimento,
          valorOriginal: parcela.valorOriginal,
          valorAtualizado: parcela.valorOriginal,
        })),
      },
    },
    include: { parcelas: true },
  });
  await gravarRateioDoTitulo(db, titulo.id, rateio);

  await registrarAuditoria(
    {
      empresaId: sessao.empresaId,
      filialId: sessao.filialId,
      usuarioId: sessao.usuarioId,
      entidade: "Titulo",
      entidadeId: titulo.id,
      acao: "CRIAR",
      anterior: null,
      novo: {
        tipo,
        documento: dados.documento,
        parcelas: titulo.parcelas.length,
        classificacaoFiscal,
        ...(await textosDoRateio(db, rateio)),
      },
    },
    db,
  );

  return titulo;
}

export async function atualizarTitulo(sessao: SessaoAtiva, id: string, dados: TituloHeaderFormValues) {
  requirePermission(sessao.perfil, "titulo:escrever");
  requireAlteracaoFilial(sessao.podeAlterarFilial);

  const anterior = await prisma.titulo.findUniqueOrThrow({ where: { id, filialId: sessao.filialId } });

  const rateioAnterior = rateioDasLinhas(
    await prisma.rateioTitulo.findMany({ where: { tituloId: id }, select: SELECT_RATEIO }),
  );
  const textosAnteriores = await textosDoRateio(prisma, rateioAnterior);
  const rateio = rateioDosDados(dados);

  await validarReferenciasDoTitulo(sessao, anterior.tipo, dados, prisma, {
    contraparteId: anterior.fornecedorId ?? anterior.clienteId,
    contaBancariaId: anterior.contaBancariaId,
    categoriaFinanceiraId: anterior.categoriaFinanceiraId,
    rateio: rateioAnterior,
  });

  const campos = camposNormalizados(anterior.tipo, dados);

  // Na edição, a contraparte não reclassifica sozinha: sem classificação informada, mantém a atual.
  const classificacaoFiscal = dados.classificacaoFiscal || anterior.classificacaoFiscal;
  const reclassificou = classificacaoFiscal !== anterior.classificacaoFiscal;
  const motivoReclassificacao = normalizarOpcional(dados.motivoReclassificacao);
  if (reclassificou && !motivoReclassificacao) {
    throw new ErroClassificacaoFiscal("Informe o motivo da reclassificação", ["motivoReclassificacao"]);
  }

  // Campo fiscal ausente (undefined) mantém o valor gravado — quem não conhece os
  // campos novos não os apaga sem querer. Campo enviado vazio ("") limpa.
  const fiscaisInformados = camposFiscaisNormalizados(dados, classificacaoFiscal);
  const fiscais: CamposFiscais = {
    ...fiscaisInformados,
    tipoComprovante: dados.tipoComprovante === undefined ? anterior.tipoComprovante : fiscaisInformados.tipoComprovante,
    numeroDocumentoFiscal:
      dados.numeroDocumentoFiscal === undefined ? anterior.numeroDocumentoFiscal : fiscaisInformados.numeroDocumentoFiscal,
    serieDocumentoFiscal:
      dados.serieDocumentoFiscal === undefined ? anterior.serieDocumentoFiscal : fiscaisInformados.serieDocumentoFiscal,
    chaveAcesso: dados.chaveAcesso === undefined ? anterior.chaveAcesso : fiscaisInformados.chaveAcesso,
    dataEmissaoDocumentoFiscal:
      dados.dataEmissaoDocumentoFiscal === undefined
        ? anterior.dataEmissaoDocumentoFiscal
        : fiscaisInformados.dataEmissaoDocumentoFiscal,
    motivoSemDocumento:
      dados.motivoSemDocumento === undefined && classificacaoFiscal === "GERENCIAL"
        ? anterior.motivoSemDocumento
        : fiscaisInformados.motivoSemDocumento,
  };
  garantirComprovanteValido(fiscais);
  await garantirNotaNaoDuplicada(prisma, sessao.filialId, anterior.tipo, dados.contraparteId, fiscais, id);

  const mudouDadosDosLancamentos =
    reclassificou ||
    fiscais.tipoComprovante !== anterior.tipoComprovante ||
    fiscais.numeroDocumentoFiscal !== anterior.numeroDocumentoFiscal;

  return prisma.$transaction(async (tx) => {
    const titulo = await tx.titulo.update({
      where: { id },
      data: { ...campos, ...colunasDasDimensoes(rateio), ...fiscais },
    });
    await gravarRateioDoTitulo(tx, id, rateio);
    // Textos do rateio (nomes legíveis) para o diff da auditoria; o anterior é lido antes da troca das linhas.
    const textosNovos = await textosDoRateio(tx, rateio);

    // Lançamentos das baixas já aprovadas acompanham o título (cópia usada nos relatórios de realizado).
    if (mudouDadosDosLancamentos) {
      await tx.lancamentoBancario.updateMany({
        where: { baixa: { parcela: { tituloId: id } } },
        data: {
          classificacaoFiscal: fiscais.classificacaoFiscal,
          tipoComprovante: fiscais.tipoComprovante,
          numeroComprovante: fiscais.numeroDocumentoFiscal,
        },
      });
    }

    await registrarAuditoria(
      {
        empresaId: sessao.empresaId,
        filialId: sessao.filialId,
        usuarioId: sessao.usuarioId,
        entidade: "Titulo",
        entidadeId: id,
        acao: reclassificou ? "RECLASSIFICAR" : "ATUALIZAR",
        // `anterior` e `novo` precisam estar na MESMA forma (fornecedorId/clienteId e
        // `null` nos opcionais vazios), senão o diff acusa alteração em todo campo a
        // cada edição — mesmo quando nada mudou.
        anterior: {
          fornecedorId: anterior.fornecedorId,
          clienteId: anterior.clienteId,
          documento: anterior.documento,
          dataEmissao: anterior.dataEmissao,
          dataCompetencia: anterior.dataCompetencia,
          categoriaFinanceiraId: anterior.categoriaFinanceiraId,
          ...textosAnteriores,
          contaBancariaId: anterior.contaBancariaId,
          formaPagamento: anterior.formaPagamento,
          classificacaoFiscal: anterior.classificacaoFiscal,
          tipoComprovante: anterior.tipoComprovante,
          numeroDocumentoFiscal: anterior.numeroDocumentoFiscal,
          serieDocumentoFiscal: anterior.serieDocumentoFiscal,
          chaveAcesso: anterior.chaveAcesso,
          dataEmissaoDocumentoFiscal: anterior.dataEmissaoDocumentoFiscal,
          motivoSemDocumento: anterior.motivoSemDocumento,
        },
        novo: { ...campos, ...textosNovos, ...fiscais, ...(reclassificou && { motivoReclassificacao }) },
      },
      tx,
    );

    return titulo;
  });
}

export async function alterarVencimentoParcela(sessao: SessaoAtiva, parcelaId: string, novoVencimento: Date) {
  requirePermission(sessao.perfil, "titulo:escrever");
  requireAlteracaoFilial(sessao.podeAlterarFilial);

  const anterior = await prisma.parcela.findFirstOrThrow({
    where: { id: parcelaId, titulo: { filialId: sessao.filialId } },
  });

  await prisma.parcela.update({ where: { id: parcelaId }, data: { dataVencimento: novoVencimento } });
  await recalcularEPersistirStatusParcela(parcelaId);

  await registrarAuditoria({
    empresaId: sessao.empresaId,
    filialId: sessao.filialId,
    usuarioId: sessao.usuarioId,
    entidade: "Parcela",
    entidadeId: parcelaId,
    acao: "ATUALIZAR",
    anterior: { dataVencimento: anterior.dataVencimento },
    novo: { dataVencimento: novoVencimento },
  });
}

export async function cancelarParcela(sessao: SessaoAtiva, parcelaId: string) {
  requirePermission(sessao.perfil, "titulo:escrever");
  requireAlteracaoFilial(sessao.podeAlterarFilial);

  await prisma.parcela.findFirstOrThrow({ where: { id: parcelaId, titulo: { filialId: sessao.filialId } } });

  return prisma.$transaction(async (tx) => {
    // Trava a parcela: um registro de baixa ao mesmo tempo fica em fila e um vê o outro.
    await tx.$queryRaw`SELECT id FROM parcelas WHERE id = ${parcelaId} FOR UPDATE`;
    const anterior = await tx.parcela.findUniqueOrThrow({ where: { id: parcelaId } });

    // CANCELADO e RENEGOCIADO são estados terminais: sobrescrever um RENEGOCIADO
    // apagaria o sentido da cadeia de renegociação (`parcelaOrigemId`).
    if (anterior.status === "CANCELADO" || anterior.status === "RENEGOCIADO") {
      throw new Error("Não é possível cancelar uma parcela já renegociada ou cancelada");
    }
    await garantirSemBaixaPendente(tx, parcelaId, "cancelar a parcela");

    const parcela = await tx.parcela.update({ where: { id: parcelaId }, data: { status: "CANCELADO" } });

    await registrarAuditoria(
      {
        empresaId: sessao.empresaId,
        filialId: sessao.filialId,
        usuarioId: sessao.usuarioId,
        entidade: "Parcela",
        entidadeId: parcelaId,
        acao: "CANCELAR",
        anterior: { status: anterior.status },
        novo: { status: "CANCELADO" },
      },
      tx,
    );

    return parcela;
  });
}
