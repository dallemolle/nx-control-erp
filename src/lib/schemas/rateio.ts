import { z } from "zod";
import {
  CAMPO_RATEIO,
  DIMENSOES_RATEIO,
  rateioUnico,
  rateioVazio,
  type DimensaoRateio,
  type LinhaRateio,
  type RateioPorDimensao,
} from "@/lib/financeiro/rateio";
import { SEM_VALOR } from "./enums";

const INVALIDO = "Rateio inválido";

function percentualDe(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim().replace(",", ".");
  return t === "" ? NaN : Number(t);
}

/**
 * Rateio de uma dimensão vindo do formulário, da API ou de JSON.
 * Ausente, "" e SEM_VALOR = []; texto simples = id único a 100%; "[...]" = JSON; array passa direto.
 * Sem `.optional()` no schema interno (armadilha do zod 4.6, ver campos.ts).
 */
export const campoRateio: z.ZodType<LinhaRateio[]> = z.preprocess(
  (v) => {
    if (v === undefined || v === null || v === "" || v === SEM_VALOR) return [];
    let lista: unknown = v;
    if (typeof v === "string") {
      const t = v.trim();
      if (!t.startsWith("[")) return rateioUnico(t);
      try {
        lista = JSON.parse(t);
      } catch {
        return null;
      }
    }
    if (!Array.isArray(lista)) return null;
    return lista.map((l) =>
      l && typeof l === "object" ? { ...l, percentual: percentualDe((l as { percentual?: unknown }).percentual) } : l,
    );
  },
  z.array(z.object({ id: z.string().min(1, INVALIDO), percentual: z.number(INVALIDO) }, INVALIDO), INVALIDO),
) as z.ZodType<LinhaRateio[]>;

export const camposRateio = {
  rateioCentroCusto: campoRateio,
  rateioCentroLucro: campoRateio,
  rateioSafra: campoRateio,
  rateioProjeto: campoRateio,
};

export function rateioDosDados(dados: Record<(typeof CAMPO_RATEIO)[DimensaoRateio], LinhaRateio[]>): RateioPorDimensao {
  const r = rateioVazio();
  for (const d of DIMENSOES_RATEIO) r[d] = dados[CAMPO_RATEIO[d]];
  return r;
}
