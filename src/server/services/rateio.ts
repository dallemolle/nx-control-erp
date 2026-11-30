import { prisma } from "@/server/db/client";
import type { ClientePrisma } from "@/server/audit/registrar";
import {
  CAMPO_RATEIO,
  COLUNA_RATEIO,
  DIMENSOES_RATEIO,
  ROTULO_DIMENSAO,
  problemaDaSoma,
  rateioVazio,
  textoDoRateio,
  type DimensaoRateio,
  type RateioPorDimensao,
} from "@/lib/financeiro/rateio";

export type CampoRateio = (typeof CAMPO_RATEIO)[DimensaoRateio];

/** Recusa de rateio: `campos` aponta o campo da dimensão com problema (a API devolve 422 com eles). */
export class ErroRateio extends Error {
  campos: string[];

  constructor(message: string, dimensao: DimensaoRateio) {
    super(message);
    this.name = "ErroRateio";
    this.campos = [CAMPO_RATEIO[dimensao]];
  }
}

/** Gênero do "inativo/inativa" de cada dimensão. */
const INATIVO: Record<DimensaoRateio, string> = {
  CENTRO_CUSTO: "inativo",
  CENTRO_LUCRO: "inativo",
  SAFRA: "inativa",
  PROJETO: "inativo",
};

function buscarDaDimensao(db: ClientePrisma, dimensao: DimensaoRateio, id: string, filialId: string) {
  const select = { ativo: true } as const;
  const where = { id, filialId };
  switch (dimensao) {
    case "CENTRO_CUSTO":
      return db.centroCusto.findFirst({ where, select });
    case "CENTRO_LUCRO":
      return db.centroLucro.findFirst({ where, select });
    case "SAFRA":
      return db.safra.findFirst({ where, select });
    case "PROJETO":
      return db.projeto.findFirst({ where, select });
  }
}

/**
 * Valida o rateio de cada dimensão: soma 100,00%, sem valor repetido, valores da filial
 * ativa e ativos. Na edição, o valor que o registro já tinha (`atual`) pode continuar
 * mesmo inativo, e o percentual dele pode mudar.
 */
export async function validarRateio(
  filialId: string,
  rateio: RateioPorDimensao,
  opcoes: { db?: ClientePrisma; atual?: Partial<RateioPorDimensao> } = {},
): Promise<void> {
  const db = opcoes.db ?? prisma;
  for (const dimensao of DIMENSOES_RATEIO) {
    const linhas = rateio[dimensao];
    const problema = problemaDaSoma(linhas);
    if (problema) throw new ErroRateio(`${ROTULO_DIMENSAO[dimensao]}: ${problema}`, dimensao);
    const rotulo = ROTULO_DIMENSAO[dimensao];
    const jaTinha = new Set((opcoes.atual?.[dimensao] ?? []).map((l) => l.id));
    for (const linha of linhas) {
      const registro = await buscarDaDimensao(db, dimensao, linha.id, filialId);
      if (!registro) throw new ErroRateio(`${rotulo} não pertence à filial ativa`, dimensao);
      if (!registro.ativo && !jaTinha.has(linha.id)) {
        throw new ErroRateio(`${rotulo} ${INATIVO[dimensao]}: escolha outra ou reative o cadastro`, dimensao);
      }
    }
  }
}

function linhasParaGravar(rateio: RateioPorDimensao) {
  return DIMENSOES_RATEIO.flatMap((dimensao) =>
    rateio[dimensao].map((l) => ({ dimensao, [COLUNA_RATEIO[dimensao]]: l.id, percentual: l.percentual })),
  );
}

/** Troca o rateio do título pelo novo (apaga o antigo e grava o novo). */
export async function gravarRateioDoTitulo(db: ClientePrisma, tituloId: string, rateio: RateioPorDimensao) {
  await db.rateioTitulo.deleteMany({ where: { tituloId } });
  const linhas = linhasParaGravar(rateio);
  if (linhas.length > 0) await db.rateioTitulo.createMany({ data: linhas.map((l) => ({ ...l, tituloId })) });
}

/** Troca o rateio do lançamento pelo novo (apaga o antigo e grava o novo). */
export async function gravarRateioDoLancamento(db: ClientePrisma, lancamentoId: string, rateio: RateioPorDimensao) {
  await db.rateioLancamento.deleteMany({ where: { lancamentoId } });
  const linhas = linhasParaGravar(rateio);
  if (linhas.length > 0) await db.rateioLancamento.createMany({ data: linhas.map((l) => ({ ...l, lancamentoId })) });
}

export const SELECT_RATEIO = {
  dimensao: true,
  centroCustoId: true,
  centroLucroId: true,
  safraId: true,
  projetoId: true,
  percentual: true,
} as const;

/** `SELECT_RATEIO` mais código e nome do cadastro de cada dimensão (a safra só tem nome). Resposta da API. */
export const SELECT_RATEIO_COM_CADASTRO = {
  ...SELECT_RATEIO,
  centroCusto: { select: { nome: true, codigo: true } },
  centroLucro: { select: { nome: true, codigo: true } },
  safra: { select: { nome: true } },
  projeto: { select: { nome: true, codigo: true } },
} as const;

type LinhaDoBanco = {
  dimensao: DimensaoRateio;
  centroCustoId: string | null;
  centroLucroId: string | null;
  safraId: string | null;
  projetoId: string | null;
  percentual: { toNumber(): number } | number;
};

/** Linhas do banco -> rateio por dimensão (percentual em number, ordem estável pelo id do valor). */
export function rateioDasLinhas(linhas: LinhaDoBanco[]): RateioPorDimensao {
  const rateio = rateioVazio();
  for (const l of linhas) {
    const id = l[COLUNA_RATEIO[l.dimensao]];
    if (!id) continue;
    rateio[l.dimensao].push({ id, percentual: typeof l.percentual === "number" ? l.percentual : l.percentual.toNumber() });
  }
  for (const dimensao of DIMENSOES_RATEIO) rateio[dimensao].sort((a, b) => a.id.localeCompare(b.id));
  return rateio;
}

async function nomesDaDimensao(db: ClientePrisma, dimensao: DimensaoRateio, ids: string[]) {
  const where = { id: { in: ids } };
  const select = { id: true, nome: true } as const;
  switch (dimensao) {
    case "CENTRO_CUSTO":
      return db.centroCusto.findMany({ where, select });
    case "CENTRO_LUCRO":
      return db.centroLucro.findMany({ where, select });
    case "SAFRA":
      return db.safra.findMany({ where, select });
    case "PROJETO":
      return db.projeto.findMany({ where, select });
  }
}

/** Texto do rateio de cada campo (para a auditoria): "" sem rateio, "Lavoura", "Lavoura 50% · Pomar 50%". */
export async function textosDoRateio(db: ClientePrisma, rateio: RateioPorDimensao): Promise<Record<CampoRateio, string>> {
  const textos = { rateioCentroCusto: "", rateioCentroLucro: "", rateioSafra: "", rateioProjeto: "" };
  for (const dimensao of DIMENSOES_RATEIO) {
    const linhas = rateio[dimensao];
    if (linhas.length === 0) continue;
    const registros = await nomesDaDimensao(db, dimensao, linhas.map((l) => l.id));
    const nomes = new Map(registros.map((r) => [r.id, r.nome]));
    const nome = (id: string) => nomes.get(id) ?? id;
    // Por nome: as linhas vêm do banco em ordem de id (uuid), e o texto da auditoria tem de ser estável.
    const porNome = [...linhas].sort((a, b) => nome(a.id).localeCompare(nome(b.id), "pt-BR"));
    textos[CAMPO_RATEIO[dimensao]] = textoDoRateio(porNome, nome);
  }
  return textos;
}
