import { describe, expect, test } from "vitest";
import type { CadastrosParaResolucao } from "@/server/services/resolucaoCadastros";
import { dimensoesParaApi, resolverRateioDaApi } from "./rateioDaApi";

const cadastros = {
  mapaCentroCusto: new Map([
    ["lav", "id-lav"],
    ["pom", "id-pom"],
  ]),
  mapaCentroLucro: new Map(),
  mapaSafra: new Map([["safra 2026", "id-safra"]]),
  mapaProjeto: new Map(),
} as unknown as CadastrosParaResolucao;

function resolver(corpo: Parameters<typeof resolverRateioDaApi>[1]) {
  const erros: string[] = [];
  const campos = new Set<string>();
  const rateio = resolverRateioDaApi(cadastros, corpo, erros, campos);
  return { rateio, erros, campos: [...campos] };
}

describe("resolverRateioDaApi", () => {
  test("código simples vira uma linha de 100%; rateio traz as linhas", () => {
    expect(resolver({ centroCusto: " LAV ", safra: "Safra 2026" }).rateio).toMatchObject({
      CENTRO_CUSTO: [{ id: "id-lav", percentual: 100 }],
      SAFRA: [{ id: "id-safra", percentual: 100 }],
    });
    const { rateio, erros } = resolver({
      rateio: { centroCusto: [{ codigo: "LAV", percentual: 33.33 }, { codigo: "pom", percentual: 66.67 }] },
    });
    expect(erros).toEqual([]);
    expect(rateio.CENTRO_CUSTO).toEqual([
      { id: "id-lav", percentual: 33.33 },
      { id: "id-pom", percentual: 66.67 },
    ]);
  });

  test("código e rateio na mesma dimensão: erro no campo rateio.<chave>", () => {
    const r = resolver({ safra: "Safra 2026", rateio: { safra: [{ codigo: "Safra 2026", percentual: 100 }] } });
    expect(r.erros).toEqual(["Informe safra ou rateio.safra, não os dois"]);
    expect(r.campos).toEqual(["rateio.safra"]);
  });

  test("percentual que não é número, código vazio ou desconhecido e forma errada", () => {
    expect(resolver({ rateio: { centroCusto: [{ codigo: "LAV", percentual: "50,5" as unknown as number }] } }).campos)
      .toEqual(["rateio.centroCusto"]);
    expect(resolver({ rateio: { centroCusto: [{ codigo: " ", percentual: 100 }] } }).campos).toEqual([
      "rateio.centroCusto",
    ]);
    expect(resolver({ rateio: { centroCusto: [{ codigo: "XXX", percentual: 100 }] } }).erros).toEqual([
      'Centro de custo "XXX" não encontrado',
    ]);
    expect(resolver({ rateio: [] as never }).campos).toEqual(["rateio"]);
    expect(resolver({ rateio: { projeto: "P" as never } }).campos).toEqual(["rateio.projeto"]);
  });
});

describe("dimensoesParaApi", () => {
  const linha = (id: string, percentual: number, codigo: string, nome: string) => ({
    dimensao: "CENTRO_CUSTO" as const,
    centroCustoId: id,
    centroLucroId: null,
    safraId: null,
    projetoId: null,
    percentual,
    centroCusto: { codigo, nome },
  });

  test("uma linha de 100% preenche o id; dividida deixa nulo; vazio tem listas vazias", () => {
    const unico = dimensoesParaApi([linha("a", 100, "LAV", "Lavoura")]);
    expect(unico.centroCustoId).toBe("a");
    expect(unico.rateio.centroCusto).toEqual([{ id: "a", codigo: "LAV", nome: "Lavoura", percentual: 100 }]);

    const dividido = dimensoesParaApi([linha("b", 40, "POM", "Pomar"), linha("a", 60, "LAV", "Lavoura")]);
    expect(dividido.centroCustoId).toBeNull();
    expect(dividido.rateio.centroCusto.map((l) => l.codigo)).toEqual(["LAV", "POM"]);

    expect(dimensoesParaApi([])).toEqual({
      centroCustoId: null,
      centroLucroId: null,
      safraId: null,
      projetoId: null,
      rateio: { centroCusto: [], centroLucro: [], safra: [], projeto: [] },
    });
  });

  test("safra usa o nome como código", () => {
    const r = dimensoesParaApi([
      {
        dimensao: "SAFRA",
        centroCustoId: null,
        centroLucroId: null,
        safraId: "s",
        projetoId: null,
        percentual: 100,
        safra: { nome: "Safra 2026" },
      },
    ]);
    expect(r.safraId).toBe("s");
    expect(r.rateio.safra).toEqual([{ id: "s", codigo: "Safra 2026", nome: "Safra 2026", percentual: 100 }]);
  });
});
