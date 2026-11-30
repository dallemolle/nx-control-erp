import { describe, expect, it } from "vitest";
import {
  estadoDoRodape,
  linhasIniciais,
  opcoesParaRateio,
  previaDasLinhas,
  serializarRateio,
} from "./campo-dimensao-com-rateio-logica";

const linha = (id: string, percentual: string) => ({ id, percentual });

describe("estadoDoRodape", () => {
  it("100% fecha", () => {
    expect(estadoDoRodape([linha("A", "60"), linha("B", "40")])).toEqual({ tipo: "ok", texto: "Total: 100,00%" });
  });
  it("80% falta 20", () => {
    expect(estadoDoRodape([linha("A", "50"), linha("B", "30")])).toEqual({ tipo: "falta", texto: "Faltam 20,00%" });
  });
  it("105% passou 5", () => {
    expect(estadoDoRodape([linha("A", "55"), linha("B", "50")])).toEqual({ tipo: "passa", texto: "Passou 5,00%" });
  });
  it("aceita vírgula e soma em centésimos (33,33 + 33,33 + 33,34)", () => {
    expect(estadoDoRodape([linha("A", "33,33"), linha("B", "33,33"), linha("C", "33,34")]).tipo).toBe("ok");
  });
  it("texto inválido conta como zero", () => {
    expect(estadoDoRodape([linha("A", "abc"), linha("B", "")])).toEqual({ tipo: "falta", texto: "Faltam 100,00%" });
  });
});

describe("linhasIniciais", () => {
  it("sem valor gravado: uma linha vazia de 100", () => {
    expect(linhasIniciais(null)).toEqual([{ id: "", percentual: "100" }]);
    expect(linhasIniciais([])).toEqual([{ id: "", percentual: "100" }]);
  });
  it("com valor gravado: uma linha por valor, percentual com vírgula", () => {
    expect(linhasIniciais([{ id: "A", percentual: 66.67 }, { id: "B", percentual: 33.33 }])).toEqual([
      { id: "A", percentual: "66,67" },
      { id: "B", percentual: "33,33" },
    ]);
  });
});

describe("serializarRateio", () => {
  it("um título já dividido, salvo sem mexer, mantém o rateio", () => {
    const atual = [
      { id: "A", percentual: 50 },
      { id: "B", percentual: 50 },
    ];
    expect(serializarRateio(linhasIniciais(atual))).toBe(JSON.stringify(atual));
  });
  it("percentuais com casas voltam iguais", () => {
    const atual = [
      { id: "A", percentual: 66.67 },
      { id: "B", percentual: 33.33 },
    ];
    expect(JSON.parse(serializarRateio(linhasIniciais(atual)))).toEqual(atual);
  });
  it("select vazio manda [] (nunca id vazio)", () => {
    expect(serializarRateio(linhasIniciais(null))).toBe("[]");
  });
  it("ignora linha sem id", () => {
    expect(serializarRateio([linha("A", "100"), linha("", "0")])).toBe('[{"id":"A","percentual":100}]');
  });
  it("percentual com vírgula vira número", () => {
    expect(serializarRateio([linha("A", "33,33"), linha("B", "66,67")])).toBe(
      '[{"id":"A","percentual":33.33},{"id":"B","percentual":66.67}]',
    );
  });
  it("percentual ilegível segue como texto para o servidor recusar", () => {
    expect(JSON.parse(serializarRateio([linha("A", "abc")]))).toEqual([{ id: "A", percentual: "abc" }]);
  });
});

describe("previaDasLinhas", () => {
  it("divide o total e a soma fecha (100 em 3 partes iguais)", () => {
    const previa = previaDasLinhas([linha("A", "33,33"), linha("B", "33,33"), linha("C", "33,34")], 100);
    expect(previa).toEqual([33.33, 33.33, 33.34]);
  });
  it("sem valor ou total diferente de 100%: sem prévia", () => {
    expect(previaDasLinhas([linha("A", "50"), linha("B", "50")], undefined)).toBeNull();
    expect(previaDasLinhas([linha("A", "50"), linha("B", "30")], 100)).toBeNull();
  });
});

describe("opcoesParaRateio", () => {
  const opcoes = [
    { id: "A", nome: "Lavoura", ativo: true },
    { id: "B", nome: "Pomar", ativo: false },
    { id: "C", nome: "Estufa", ativo: false },
  ];
  it("inativo só fica se já estava gravado, marcado", () => {
    expect(opcoesParaRateio(opcoes, ["B"], "inativo")).toEqual([
      { id: "A", nome: "Lavoura" },
      { id: "B", nome: "Pomar (inativo)" },
    ]);
  });
  it("feminino", () => {
    expect(opcoesParaRateio([{ id: "S", nome: "2025", ativo: false }], ["S"], "inativa")[0].nome).toBe("2025 (inativa)");
  });
});
