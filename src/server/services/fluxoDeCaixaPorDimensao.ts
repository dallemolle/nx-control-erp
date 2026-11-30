import { prisma } from "@/server/db/client";
import { valoresDaBaixa } from "@/server/services/parcela";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/server/auth/permissions";
import { dividirPorRateio } from "@/lib/financeiro/rateio";
import { SELECT_RATEIO, rateioDasLinhas } from "./rateio";
import type { SessaoAtiva } from "@/server/auth/sessao";
import { saldoRemanescenteParcela } from "./fluxoDeCaixaProjetado";
import { SEM_TRANSFERENCIA } from "./fluxoDeCaixa";
import {
  whereLancamentoPorClassificacao,
  whereTituloPorClassificacao,
  type FiltroClassificacao,
} from "./classificacaoFiscal";

export type TipoDimensao = "CENTRO_CUSTO" | "CENTRO_LUCRO" | "SAFRA" | "PROJETO";

export type LinhaFluxoPorDimensao = {
  dimensaoId: string | null;
  dimensaoNome: string;
  /** Centro de custo pai (só nessa dimensão; nas outras, null). */
  parentId: string | null;
  ano: number;
  mes: number;
  entradasRealizadas: number;
  saidasRealizadas: number;
  entradasProjetadas: number;
  saidasProjetadas: number;
};

type TotaisPorDimensao = { entradas: number; saidas: number };

/**
 * Reparte o valor (em reais) pelo rateio da dimensão e soma a fração de cada id em `centavos`
 * (inteiros, sem acumular erro de ponto flutuante). Com `soIds`, partes de ids fora da lista são ignoradas.
 */
function somarRateado(
  centavos: Map<string | null, TotaisPorDimensao>,
  campo: "entradas" | "saidas",
  valor: number,
  linhas: { id: string; percentual: number }[],
  soIds?: Set<string>,
) {
  for (const [id, parte] of dividirPorRateio(Math.round(valor * 100), linhas)) {
    if (soIds && (id === null || !soIds.has(id))) continue;
    somar(centavos, id, campo, parte);
  }
}

function emReais(centavos: Map<string | null, TotaisPorDimensao>): Map<string | null, TotaisPorDimensao> {
  const totais = new Map<string | null, TotaisPorDimensao>();
  for (const [chave, v] of centavos) totais.set(chave, { entradas: v.entradas / 100, saidas: v.saidas / 100 });
  return totais;
}

function inicioDoMes(ano: number, mes: number): Date {
  return new Date(Date.UTC(ano, mes - 1, 1));
}

function fimDoMes(ano: number, mes: number): Date {
  return new Date(Date.UTC(ano, mes, 0, 23, 59, 59, 999));
}

function somar(totais: Map<string | null, TotaisPorDimensao>, chave: string | null, campo: "entradas" | "saidas", valor: number) {
  const atual = totais.get(chave) ?? { entradas: 0, saidas: 0 };
  atual[campo] += valor;
  totais.set(chave, atual);
}

/**
 * Consulta e agregação do realizado por dimensão — campo direto primeiro,
 * fallback via baixa->parcela->titulo; sem os dois, chave `null`. `filtro`
 * restringe o que entra (período, safras) além do recorte fixo: filial,
 * conciliado e classificação (contas inativas contam: o histórico delas não some).
 */
async function somarRealizadoPorDimensao(
  filialId: string,
  tipoDimensao: TipoDimensao,
  filtro: Prisma.LancamentoBancarioWhereInput,
  classificacao?: FiltroClassificacao,
  soIds?: Set<string>,
): Promise<Map<string | null, TotaisPorDimensao>> {
  const rateiosDaDimensao = { where: { dimensao: tipoDimensao }, select: SELECT_RATEIO };

  const lancamentos = await prisma.lancamentoBancario.findMany({
    where: {
      AND: [
        {
          filialId,
          conciliado: true,
          // Transferência entre contas não é entrada nem saída de nenhuma dimensão: só move saldo.
          ...SEM_TRANSFERENCIA,
          ...whereLancamentoPorClassificacao(classificacao),
        },
        filtro,
      ],
    },
    select: {
      tipo: true,
      valor: true,
      rateios: rateiosDaDimensao,
      baixa: { select: { parcela: { select: { titulo: { select: { rateios: rateiosDaDimensao } } } } } },
    },
  });

  const centavos = new Map<string | null, TotaisPorDimensao>();
  for (const lancamento of lancamentos) {
    // Lançamento manual usa o próprio rateio; o de baixa (sem rateio próprio) usa o do título, como está hoje.
    const rateios = lancamento.rateios.length > 0 ? lancamento.rateios : (lancamento.baixa?.parcela.titulo.rateios ?? []);
    const linhas = rateioDasLinhas(rateios)[tipoDimensao];
    somarRateado(centavos, lancamento.tipo === "ENTRADA" ? "entradas" : "saidas", Number(lancamento.valor), linhas, soIds);
  }
  return emReais(centavos);
}

export function buscarRealizadoPorDimensaoNoPeriodo(
  filialId: string,
  tipoDimensao: TipoDimensao,
  inicio: Date,
  fim: Date,
  classificacao?: FiltroClassificacao,
): Promise<Map<string | null, TotaisPorDimensao>> {
  return somarRealizadoPorDimensao(filialId, tipoDimensao, { data: { gte: inicio, lte: fim } }, classificacao);
}

/**
 * Realizado de cada safra pela marcação, sem corte de data (comparação entre
 * safras). Mesmo critério de `direto ?? viaBaixa`: o lançamento com safra
 * própria vale por ela; sem safra própria, vale a do título da baixa.
 */
export async function buscarRealizadoPorSafras(
  filialId: string,
  safraIds: string[],
  classificacao?: FiltroClassificacao,
): Promise<Map<string | null, TotaisPorDimensao>> {
  if (safraIds.length === 0) return new Map();
  return somarRealizadoPorDimensao(
    filialId,
    "SAFRA",
    {
      OR: [
        { rateios: { some: { safraId: { in: safraIds } } } },
        { baixa: { parcela: { titulo: { rateios: { some: { safraId: { in: safraIds } } } } } } },
      ],
    },
    classificacao,
    new Set(safraIds),
  );
}

/**
 * Realizado por dimensão — campo direto primeiro (lançamentos criados após
 * a correção na origem), fallback via baixa->parcela->titulo pra dado
 * histórico. Sem os dois, cai em `null` ("Não classificado"). Wrapper fino
 * sobre a versão por intervalo — usado pelo relatório mensal (2a) e por
 * nada mais; a lógica de query vive só em `somarRealizadoPorDimensao`.
 */
export async function buscarRealizadoPorDimensao(
  filialId: string,
  tipoDimensao: TipoDimensao,
  ano: number,
  mes: number,
  classificacao?: FiltroClassificacao,
): Promise<Map<string | null, TotaisPorDimensao>> {
  return buscarRealizadoPorDimensaoNoPeriodo(
    filialId,
    tipoDimensao,
    inicioDoMes(ano, mes),
    fimDoMes(ano, mes),
    classificacao,
  );
}

/**
 * Consulta e agregação do projetado por dimensão — parcelas em aberto, pelo
 * saldo remanescente, na dimensão do título. `filtro` restringe o que entra
 * (período, safras) além do recorte fixo: filial, classificação e status.
 */
async function somarProjetadoPorDimensao(
  filialId: string,
  tipoDimensao: TipoDimensao,
  filtro: Prisma.ParcelaWhereInput,
  classificacao?: FiltroClassificacao,
  soIds?: Set<string>,
): Promise<Map<string | null, TotaisPorDimensao>> {
  const parcelas = await prisma.parcela.findMany({
    where: {
      AND: [
        {
          titulo: { filialId, ...whereTituloPorClassificacao(classificacao) },
          status: { in: ["EM_ABERTO", "A_VENCER", "VENCIDO", "PARCIALMENTE_PAGO"] },
        },
        filtro,
      ],
    },
    include: {
      titulo: {
        select: { tipo: true, rateios: { where: { dimensao: tipoDimensao }, select: SELECT_RATEIO } },
      },
      baixas: { where: { statusAprovacao: "APROVADO" } },
    },
  });

  const centavos = new Map<string | null, TotaisPorDimensao>();
  for (const parcela of parcelas) {
    const saldo = saldoRemanescenteParcela(
      Number(parcela.valorAtualizado),
      parcela.baixas.map(valoresDaBaixa),
    );
    const linhas = rateioDasLinhas(parcela.titulo.rateios)[tipoDimensao];
    somarRateado(centavos, parcela.titulo.tipo === "RECEBER" ? "entradas" : "saidas", saldo, linhas, soIds);
  }
  return emReais(centavos);
}

export function buscarProjetadoPorDimensaoNoPeriodo(
  filialId: string,
  tipoDimensao: TipoDimensao,
  inicio: Date,
  fim: Date,
  classificacao?: FiltroClassificacao,
): Promise<Map<string | null, TotaisPorDimensao>> {
  return somarProjetadoPorDimensao(filialId, tipoDimensao, { dataVencimento: { gte: inicio, lte: fim } }, classificacao);
}

/** Projetado de cada safra pela marcação do título, sem corte de vencimento (comparação entre safras). */
export async function buscarProjetadoPorSafras(
  filialId: string,
  safraIds: string[],
  classificacao?: FiltroClassificacao,
): Promise<Map<string | null, TotaisPorDimensao>> {
  if (safraIds.length === 0) return new Map();
  return somarProjetadoPorDimensao(
    filialId,
    "SAFRA",
    { titulo: { rateios: { some: { safraId: { in: safraIds } } } } },
    classificacao,
    new Set(safraIds),
  );
}

/**
 * Projetado por dimensão — sempre via `Titulo`, direto (não há fallback
 * necessário: a parcela projetada só existe através do título). Wrapper
 * fino sobre a versão por intervalo, mesmo motivo do realizado acima.
 */
export async function buscarProjetadoPorDimensao(
  filialId: string,
  tipoDimensao: TipoDimensao,
  ano: number,
  mes: number,
  classificacao?: FiltroClassificacao,
): Promise<Map<string | null, TotaisPorDimensao>> {
  return buscarProjetadoPorDimensaoNoPeriodo(
    filialId,
    tipoDimensao,
    inicioDoMes(ano, mes),
    fimDoMes(ano, mes),
    classificacao,
  );
}

export async function listarValoresDimensao(
  filialId: string,
  tipoDimensao: TipoDimensao,
): Promise<{ id: string; nome: string }[]> {
  if (tipoDimensao === "CENTRO_CUSTO") {
    return prisma.centroCusto.findMany({
      where: { filialId, ativo: true },
      select: { id: true, nome: true },
      orderBy: { nome: "asc" },
    });
  }
  if (tipoDimensao === "CENTRO_LUCRO") {
    return prisma.centroLucro.findMany({
      where: { filialId, ativo: true },
      select: { id: true, nome: true },
      orderBy: { nome: "asc" },
    });
  }
  if (tipoDimensao === "PROJETO") {
    return prisma.projeto.findMany({
      where: { filialId, ativo: true },
      select: { id: true, nome: true },
      orderBy: { nome: "asc" },
    });
  }
  return prisma.safra.findMany({
    where: { filialId, ativo: true },
    select: { id: true, nome: true },
    orderBy: { nome: "asc" },
  });
}

/**
 * Busca o nome de dimensões que já não estão mais ativas, mas que ainda
 * aparecem como chave (não-nula) em `realizado`/`projetado` — sem o filtro
 * `ativo: true` de `listarValoresDimensao`, propositalmente, pra não deixar
 * o valor desaparecer do relatório só porque foi desativado depois de
 * classificar algum lançamento/parcela.
 */
async function buscarNomesInativos(
  tipoDimensao: TipoDimensao,
  ids: string[],
): Promise<{ id: string; nome: string }[]> {
  if (ids.length === 0) return [];

  if (tipoDimensao === "CENTRO_CUSTO") {
    return prisma.centroCusto.findMany({
      where: { id: { in: ids } },
      select: { id: true, nome: true },
    });
  }
  if (tipoDimensao === "CENTRO_LUCRO") {
    return prisma.centroLucro.findMany({
      where: { id: { in: ids } },
      select: { id: true, nome: true },
    });
  }
  if (tipoDimensao === "PROJETO") {
    return prisma.projeto.findMany({
      where: { id: { in: ids } },
      select: { id: true, nome: true },
    });
  }
  return prisma.safra.findMany({
    where: { id: { in: ids } },
    select: { id: true, nome: true },
  });
}

export async function listarFluxoDeCaixaPorDimensao(
  sessao: SessaoAtiva,
  tipoDimensao: TipoDimensao,
  ano: number,
  mes: number,
  opcoes: { classificacao?: FiltroClassificacao } = {},
): Promise<LinhaFluxoPorDimensao[]> {
  requirePermission(sessao.perfil, "titulo:ler");

  const [valores, realizado, projetado, pais] = await Promise.all([
    listarValoresDimensao(sessao.filialId, tipoDimensao),
    buscarRealizadoPorDimensao(sessao.filialId, tipoDimensao, ano, mes, opcoes.classificacao),
    buscarProjetadoPorDimensao(sessao.filialId, tipoDimensao, ano, mes, opcoes.classificacao),
    tipoDimensao === "CENTRO_CUSTO"
      ? prisma.centroCusto.findMany({ where: { filialId: sessao.filialId }, select: { id: true, parentId: true } })
      : Promise.resolve([]),
  ]);
  const paiPorId = new Map(pais.map((c) => [c.id, c.parentId]));

  const linhas: LinhaFluxoPorDimensao[] = valores.map((valor) => {
    const r = realizado.get(valor.id) ?? { entradas: 0, saidas: 0 };
    const p = projetado.get(valor.id) ?? { entradas: 0, saidas: 0 };
    return {
      dimensaoId: valor.id,
      dimensaoNome: valor.nome,
      parentId: paiPorId.get(valor.id) ?? null,
      ano,
      mes,
      entradasRealizadas: r.entradas,
      saidasRealizadas: r.saidas,
      entradasProjetadas: p.entradas,
      saidasProjetadas: p.saidas,
    };
  });

  // Ids não-nulos presentes em realizado/projetado que não estão entre os
  // valores ativos: dimensões desativadas depois de classificar algum
  // lançamento/parcela. Sem isso, o valor some do relatório sem ir pra
  // nenhuma linha — nem a dele, nem "Não classificado" (que é só pra chave
  // null) — quebrando a reconciliação com as telas de realizado/projetado.
  const idsAtivos = new Set(valores.map((valor) => valor.id));
  const idsInativos = new Set<string>();
  for (const chave of realizado.keys()) {
    if (chave !== null && !idsAtivos.has(chave)) idsInativos.add(chave);
  }
  for (const chave of projetado.keys()) {
    if (chave !== null && !idsAtivos.has(chave)) idsInativos.add(chave);
  }

  if (idsInativos.size > 0) {
    const nomesInativos = await buscarNomesInativos(tipoDimensao, Array.from(idsInativos));
    const nomePorId = new Map(nomesInativos.map((valor) => [valor.id, valor.nome]));
    for (const id of idsInativos) {
      const r = realizado.get(id) ?? { entradas: 0, saidas: 0 };
      const p = projetado.get(id) ?? { entradas: 0, saidas: 0 };
      const nome = nomePorId.get(id);
      linhas.push({
        dimensaoId: id,
        dimensaoNome: nome ? `${nome} (inativo)` : "Desconhecido (inativo)",
        parentId: paiPorId.get(id) ?? null,
        ano,
        mes,
        entradasRealizadas: r.entradas,
        saidasRealizadas: r.saidas,
        entradasProjetadas: p.entradas,
        saidasProjetadas: p.saidas,
      });
    }
  }

  const rNulo = realizado.get(null) ?? { entradas: 0, saidas: 0 };
  const pNulo = projetado.get(null) ?? { entradas: 0, saidas: 0 };
  linhas.push({
    dimensaoId: null,
    dimensaoNome: "Não classificado",
    parentId: null,
    ano,
    mes,
    entradasRealizadas: rNulo.entradas,
    saidasRealizadas: rNulo.saidas,
    entradasProjetadas: pNulo.entradas,
    saidasProjetadas: pNulo.saidas,
  });

  return linhas;
}
