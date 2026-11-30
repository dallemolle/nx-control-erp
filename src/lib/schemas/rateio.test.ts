import { describe, expect, it } from "vitest";
import { campoRateio, rateioDosDados } from "./rateio";

describe("campoRateio", () => {
  it("ausente, vazio e SEM_VALOR viram []", () => {
    expect(campoRateio.parse(undefined)).toEqual([]);
    expect(campoRateio.parse("")).toEqual([]);
    expect(campoRateio.parse("__nenhum__")).toEqual([]);
  });
  it("id simples vira 100%", () => {
    expect(campoRateio.parse("abc")).toEqual([{ id: "abc", percentual: 100 }]);
  });
  it("JSON com percentual em vírgula", () => {
    expect(campoRateio.parse('[{"id":"a","percentual":"33,33"}]')).toEqual([{ id: "a", percentual: 33.33 }]);
  });
  it("aceita array", () => {
    expect(campoRateio.parse([{ id: "a", percentual: 50 }])).toEqual([{ id: "a", percentual: 50 }]);
  });
  it("JSON inválido dá erro", () => {
    const r = campoRateio.safeParse("[{oops");
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe("Rateio inválido");
  });
  it("percentual não numérico dá erro", () => {
    expect(campoRateio.safeParse('[{"id":"a","percentual":"x"}]').success).toBe(false);
  });
});

describe("rateioDosDados", () => {
  it("monta por dimensão", () => {
    const a = [{ id: "a", percentual: 100 }];
    expect(
      rateioDosDados({ rateioCentroCusto: a, rateioCentroLucro: [], rateioSafra: [], rateioProjeto: [] }),
    ).toEqual({ CENTRO_CUSTO: a, CENTRO_LUCRO: [], SAFRA: [], PROJETO: [] });
  });
});
