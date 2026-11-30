import {
  DIMENSOES_RATEIO,
  idUnico,
  rateioVazio,
  type DimensaoRateio,
  type RateioPorDimensao,
} from "@/lib/financeiro/rateio";
import { rateioDasLinhas } from "@/server/services/rateio";
import { resolverCodigoOpcional, type CadastrosParaResolucao } from "@/server/services/resolucaoCadastros";

/** Chave da dimensão no corpo da API (`centroCusto`, `rateio.centroCusto`...). */
export type ChaveDimensaoApi = "centroCusto" | "centroLucro" | "safra" | "projeto";

export type RateioNaApi = Partial<Record<ChaveDimensaoApi, { codigo: string; percentual: number }[]>>;

type CorpoComDimensoes = Partial<Record<ChaveDimensaoApi, string>> & { rateio?: RateioNaApi };

const CHAVE_DA_DIMENSAO: Record<DimensaoRateio, ChaveDimensaoApi> = {
  CENTRO_CUSTO: "centroCusto",
  CENTRO_LUCRO: "centroLucro",
  SAFRA: "safra",
  PROJETO: "projeto",
};

const ROTULO: Record<ChaveDimensaoApi, string> = {
  centroCusto: "Centro de custo",
  centroLucro: "Centro de lucro",
  safra: "Safra",
  projeto: "Projeto",
};

function mapaDaDimensao(cadastros: CadastrosParaResolucao, dimensao: DimensaoRateio): Map<string, string> {
  switch (dimensao) {
    case "CENTRO_CUSTO":
      return cadastros.mapaCentroCusto;
    case "CENTRO_LUCRO":
      return cadastros.mapaCentroLucro;
    case "SAFRA":
      return cadastros.mapaSafra;
    case "PROJETO":
      return cadastros.mapaProjeto;
  }
}

/**
 * Rateio do corpo da API: o código simples (`centroCusto: "LAV"`) vira uma linha de 100%; `rateio.centroCusto`
 * traz as linhas `{ codigo, percentual }`. Os dois na mesma dimensão, forma inválida ou código desconhecido vão
 * para `erros`/`camposComErro` (422); soma, faixa e duplicidade são conferidas depois, em `validarRateio`.
 */
export function resolverRateioDaApi(
  cadastros: CadastrosParaResolucao,
  corpo: CorpoComDimensoes,
  erros: string[],
  camposComErro: Set<string>,
): RateioPorDimensao {
  const resultado = rateioVazio();
  const bruto: unknown = corpo.rateio;
  if (bruto !== undefined && bruto !== null && (typeof bruto !== "object" || Array.isArray(bruto))) {
    erros.push('"rateio" deve ser um objeto com as dimensões (ex.: { "centroCusto": [...] })');
    camposComErro.add("rateio");
  }
  const rateio = bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : {};

  for (const dimensao of DIMENSOES_RATEIO) {
    const chave = CHAVE_DA_DIMENSAO[dimensao];
    const campo = `rateio.${chave}`;
    const rotulo = ROTULO[chave];
    const mapa = mapaDaDimensao(cadastros, dimensao);
    const codigoSimples = typeof corpo[chave] === "string" ? corpo[chave]!.trim() : "";
    const linhas = rateio[chave];
    const temRateio = linhas !== undefined && linhas !== null;

    if (codigoSimples && temRateio) {
      erros.push(`Informe ${chave} ou ${campo}, não os dois`);
      camposComErro.add(campo);
      continue;
    }
    if (!temRateio) {
      const id = resolverCodigoOpcional(mapa, codigoSimples, rotulo, chave, erros, camposComErro);
      if (id) resultado[dimensao] = [{ id, percentual: 100 }];
      continue;
    }
    if (!Array.isArray(linhas)) {
      erros.push(`${rotulo}: ${campo} deve ser uma lista de { codigo, percentual }`);
      camposComErro.add(campo);
      continue;
    }
    for (const linha of linhas as unknown[]) {
      const l = linha && typeof linha === "object" ? (linha as { codigo?: unknown; percentual?: unknown }) : {};
      if (typeof l.codigo !== "string" || !l.codigo.trim()) {
        erros.push(`${rotulo}: informe o código em cada linha de ${campo}`);
        camposComErro.add(campo);
        continue;
      }
      if (typeof l.percentual !== "number" || !Number.isFinite(l.percentual)) {
        erros.push(`${rotulo} "${l.codigo.trim()}": percentual deve ser um número (ex.: 50 ou 33.33)`);
        camposComErro.add(campo);
        continue;
      }
      const id = resolverCodigoOpcional(mapa, l.codigo, rotulo, campo, erros, camposComErro);
      if (id) resultado[dimensao].push({ id, percentual: l.percentual });
    }
  }
  return resultado;
}

type LinhaDoBancoComCadastro = Parameters<typeof rateioDasLinhas>[0][number] & {
  centroCusto?: { codigo?: string; nome: string } | null;
  centroLucro?: { codigo?: string; nome: string } | null;
  safra?: { nome: string } | null;
  projeto?: { codigo?: string; nome: string } | null;
};

export type LinhaRateioNaApi = { id: string; codigo: string | null; nome: string; percentual: number };

export type DimensoesNaApi = {
  centroCustoId: string | null;
  centroLucroId: string | null;
  safraId: string | null;
  projetoId: string | null;
  rateio: Record<ChaveDimensaoApi, LinhaRateioNaApi[]>;
};

/**
 * Dimensões de um registro para a resposta da API. `...Id` só vem preenchido com uma linha de 100%; dividida ou
 * vazia = `null`. `rateio` traz as quatro listas. Safra não tem código: `codigo` é o nome, que é como a API a resolve.
 */
export function dimensoesParaApi(linhas: LinhaDoBancoComCadastro[]): DimensoesNaApi {
  const rateio = rateioDasLinhas(linhas);
  const cadastro = new Map<string, { codigo: string | null; nome: string }>();
  for (const l of linhas) {
    const c = l.centroCusto ?? l.centroLucro ?? l.projeto ?? null;
    const id = l.centroCustoId ?? l.centroLucroId ?? l.safraId ?? l.projetoId;
    if (!id) continue;
    if (l.safra) cadastro.set(id, { codigo: l.safra.nome, nome: l.safra.nome });
    else if (c) cadastro.set(id, { codigo: c.codigo ?? null, nome: c.nome });
  }
  const listas = {} as Record<ChaveDimensaoApi, LinhaRateioNaApi[]>;
  for (const dimensao of DIMENSOES_RATEIO) {
    listas[CHAVE_DA_DIMENSAO[dimensao]] = rateio[dimensao]
      .map((l) => ({
        id: l.id,
        codigo: cadastro.get(l.id)?.codigo ?? null,
        nome: cadastro.get(l.id)?.nome ?? "",
        percentual: l.percentual,
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id));
  }
  return {
    centroCustoId: idUnico(rateio.CENTRO_CUSTO),
    centroLucroId: idUnico(rateio.CENTRO_LUCRO),
    safraId: idUnico(rateio.SAFRA),
    projetoId: idUnico(rateio.PROJETO),
    rateio: listas,
  };
}
