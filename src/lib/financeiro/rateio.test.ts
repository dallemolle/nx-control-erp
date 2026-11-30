import { describe, expect, it } from "vitest";
import {
  dividirPorRateio,
  formatarPercentualRateio,
  idUnico,
  problemaDaSoma,
  rateioUnico,
  rateioVazio,
  textoDoRateio,
} from "./rateio";

const l = (id: string, percentual: number) => ({ id, percentual });
const soma = (m: Map<string | null, number>) => [...m.values()].reduce((a, b) => a + b, 0);

describe("dividirPorRateio", () => {
  it("reparte 100,00 em três linhas e a sobra vai para a maior", () => {
    const r = dividirPorRateio(10000, [l("a", 33.33), l("b", 33.33), l("c", 33.34)]);
    expect([r.get("a"), r.get("b"), r.get("c")]).toEqual([3333, 3333, 3334]);
  });

  it("empate: a sobra fica com a primeira linha", () => {
    const r = dividirPorRateio(1, [l("a", 50), l("b", 50)]);
    expect(r.get("a")).toBe(1);
    expect(r.get("b")).toBe(0);
  });

  it("divide 3.000,00 meio a meio", () => {
    const r = dividirPorRateio(300000, [l("a", 50), l("b", 50)]);
    expect([r.get("a"), r.get("b")]).toEqual([150000, 150000]);
  });

  it("sem linhas, tudo vai para a chave null", () => {
    expect(dividirPorRateio(1000, [])).toEqual(new Map([[null, 1000]]));
  });

  it("valor zero com uma linha de 100", () => {
    expect(dividirPorRateio(0, [l("a", 100)]).get("a")).toBe(0);
  });

  it("a soma das partes é sempre o total (pequeno, negativo)", () => {
    const tres = [l("a", 33.33), l("b", 33.33), l("c", 33.34)];
    expect(soma(dividirPorRateio(10, tres))).toBe(10);
    expect(soma(dividirPorRateio(-10001, [l("a", 50), l("b", 50)]))).toBe(-10001);
    expect(soma(dividirPorRateio(-7, tres))).toBe(-7);
  });
});

describe("problemaDaSoma", () => {
  it("vazio é válido", () => expect(problemaDaSoma([])).toBeNull());
  it("100 exato é válido", () => expect(problemaDaSoma([l("a", 33.33), l("b", 66.67)])).toBeNull());
  it("soma diferente de 100", () => {
    expect(problemaDaSoma([l("a", 50), l("b", 30)])).toBe("a soma dá 80,00%; precisa dar 100,00%");
  });
  it("fora da faixa", () => {
    expect(problemaDaSoma([l("a", 0)])).toBe("percentual deve ficar entre 0,01% e 100%");
    expect(problemaDaSoma([l("a", 100.5)])).toBe("percentual deve ficar entre 0,01% e 100%");
  });
  it("mais de 2 casas", () => {
    expect(problemaDaSoma([l("a", 33.333), l("b", 33.333), l("c", 33.334)])).toBe(
      "use no máximo 2 casas no percentual",
    );
  });
  it("ids repetidos", () => {
    expect(problemaDaSoma([l("a", 50), l("a", 50)])).toBe("o mesmo valor aparece duas vezes");
  });
});

describe("auxiliares", () => {
  it("rateioVazio e rateioUnico", () => {
    expect(rateioVazio()).toEqual({ CENTRO_CUSTO: [], CENTRO_LUCRO: [], SAFRA: [], PROJETO: [] });
    expect(rateioUnico(null)).toEqual([]);
    expect(rateioUnico(undefined)).toEqual([]);
    expect(rateioUnico("x")).toEqual([l("x", 100)]);
  });
  it("idUnico", () => {
    expect(idUnico([l("x", 100)])).toBe("x");
    expect(idUnico([l("x", 50), l("y", 50)])).toBeNull();
    expect(idUnico([])).toBeNull();
  });
  it("textoDoRateio", () => {
    const nome = (id: string) => (id === "a" ? "Lavoura" : "Pomar");
    expect(textoDoRateio([], nome)).toBe("");
    expect(textoDoRateio([l("a", 100)], nome)).toBe("Lavoura");
    expect(textoDoRateio([l("a", 50), l("b", 50)], nome)).toBe("Lavoura 50% · Pomar 50%");
  });
  it("formatarPercentualRateio", () => {
    expect(formatarPercentualRateio(33.33)).toBe("33,33%");
    expect(formatarPercentualRateio(50)).toBe("50%");
  });
});
