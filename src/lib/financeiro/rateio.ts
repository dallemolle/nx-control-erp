/** Rateio de um lançamento por dimensão (centro de custo, centro de lucro, safra, projeto). Código puro, sem banco. */

export type DimensaoRateio = "CENTRO_CUSTO" | "CENTRO_LUCRO" | "SAFRA" | "PROJETO"; // espelha o enum Prisma

export const DIMENSOES_RATEIO: readonly DimensaoRateio[] = ["CENTRO_CUSTO", "CENTRO_LUCRO", "SAFRA", "PROJETO"];

export const ROTULO_DIMENSAO: Record<DimensaoRateio, string> = {
  CENTRO_CUSTO: "Centro de custo",
  CENTRO_LUCRO: "Centro de lucro",
  SAFRA: "Safra",
  PROJETO: "Projeto",
};

/** Nome do campo no formulário, na API e na auditoria. */
export const CAMPO_RATEIO: Record<
  DimensaoRateio,
  "rateioCentroCusto" | "rateioCentroLucro" | "rateioSafra" | "rateioProjeto"
> = {
  CENTRO_CUSTO: "rateioCentroCusto",
  CENTRO_LUCRO: "rateioCentroLucro",
  SAFRA: "rateioSafra",
  PROJETO: "rateioProjeto",
};

/** Coluna de id correspondente na tabela de rateio. */
export const COLUNA_RATEIO: Record<DimensaoRateio, "centroCustoId" | "centroLucroId" | "safraId" | "projetoId"> = {
  CENTRO_CUSTO: "centroCustoId",
  CENTRO_LUCRO: "centroLucroId",
  SAFRA: "safraId",
  PROJETO: "projetoId",
};

export type LinhaRateio = { id: string; percentual: number };
export type RateioPorDimensao = Record<DimensaoRateio, LinhaRateio[]>;

export function rateioVazio(): RateioPorDimensao {
  return { CENTRO_CUSTO: [], CENTRO_LUCRO: [], SAFRA: [], PROJETO: [] };
}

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

/** Sem valor = sem rateio; um valor só = 100% nele. */
export function rateioUnico(id: string | null | undefined): LinhaRateio[] {
  return id ? [{ id, percentual: 100 }] : [];
}

/** Percentual em centésimos inteiros (33,33% -> 3333): evita float na soma. */
function centesimos(p: number): number {
  return Math.round(p * 100);
}

/**
 * Reparte um valor em centavos entre as linhas. A soma das partes é sempre o total:
 * cada parte é truncada e a sobra vai para a linha de maior percentual (empate: a primeira).
 * Sem linhas, tudo fica na chave `null` (sem dimensão).
 */
export function dividirPorRateio(centavos: number, linhas: LinhaRateio[]): Map<string | null, number> {
  if (linhas.length === 0) return new Map([[null, centavos]]);
  const partes = linhas.map((l) => Math.trunc((centavos * centesimos(l.percentual)) / 10000) || 0);
  let maior = 0;
  linhas.forEach((l, i) => {
    if (centesimos(l.percentual) > centesimos(linhas[maior].percentual)) maior = i;
  });
  partes[maior] += centavos - partes.reduce((a, b) => a + b, 0);
  const resultado = new Map<string | null, number>();
  linhas.forEach((l, i) => resultado.set(l.id, (resultado.get(l.id) ?? 0) + partes[i]));
  return resultado;
}

function formatarCentesimos(c: number): string {
  return (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Mensagem do que está errado nas linhas de uma dimensão; null = tudo certo (vazio também é certo). */
export function problemaDaSoma(linhas: LinhaRateio[]): string | null {
  if (linhas.length === 0) return null;
  for (const l of linhas) {
    const c = centesimos(l.percentual);
    if (!Number.isFinite(l.percentual) || c < 1 || c > 10000) return "percentual deve ficar entre 0,01% e 100%";
  }
  for (const l of linhas) {
    if (Math.abs(l.percentual * 100 - centesimos(l.percentual)) > 1e-9) return "use no máximo 2 casas no percentual";
  }
  if (new Set(linhas.map((l) => l.id)).size !== linhas.length) return "o mesmo valor aparece duas vezes";
  const total = linhas.reduce((a, l) => a + centesimos(l.percentual), 0);
  if (total !== 10000) return `a soma dá ${formatarCentesimos(total)}%; precisa dar 100,00%`;
  return null;
}

/** Se o rateio é uma linha só de 100%, devolve o id dela; senão null. */
export function idUnico(linhas: LinhaRateio[]): string | null {
  return linhas.length === 1 && centesimos(linhas[0].percentual) === 10000 ? linhas[0].id : null;
}

export function formatarPercentualRateio(p: number): string {
  return `${p.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%`;
}

/** "" (sem rateio) | "Lavoura" (100%) | "Lavoura 50% · Pomar 50%". */
export function textoDoRateio(linhas: LinhaRateio[], nome: (id: string) => string): string {
  const unico = idUnico(linhas);
  if (unico) return nome(unico);
  return linhas.map((l) => `${nome(l.id)} ${formatarPercentualRateio(l.percentual)}`).join(" · ");
}
