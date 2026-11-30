import { describe, expect, it } from "vitest";
import type { DefinicaoCampo } from "./campos";
import { formatarDataHora, formatarValorDoCampo } from "./valores";

const def = (tipo: DefinicaoCampo["tipo"], extra: Partial<DefinicaoCampo> = {}): DefinicaoCampo => ({
  rotulo: "Campo",
  tipo,
  ...extra,
});

describe("formatarValorDoCampo", () => {
  it("lista de valores simples vira texto separado por vírgula", () => {
    expect(formatarValorDoCampo(["L1", "L2"], def("texto"))).toBe("L1, L2");
  });

  it("formata moeda em reais", () => {
    expect(formatarValorDoCampo(2.1, def("moeda"))).toBe("R$ 2,10");
    expect(formatarValorDoCampo("1000.5", def("moeda"))).toBe("R$ 1.000,50");
    expect(formatarValorDoCampo(0, def("moeda"))).toBe("R$ 0,00");
  });

  it("formata quilos, percentual e número", () => {
    expect(formatarValorDoCampo(1234.5, def("kg"))).toBe("1.234,5 kg");
    expect(formatarValorDoCampo(1.5, def("percentual"))).toBe("1,5%");
    expect(formatarValorDoCampo(0, def("numero"))).toBe("0");
  });

  it("multiplica por 100 o percentual gravado como fração", () => {
    expect(formatarValorDoCampo(0.07, def("percentual", { fracao: true }))).toBe("7%");
    expect(formatarValorDoCampo(0.015, def("percentual", { fracao: true }))).toBe("1,5%");
  });

  it("formata booleano como Sim/Não", () => {
    expect(formatarValorDoCampo(true, def("booleano"))).toBe("Sim");
    expect(formatarValorDoCampo(false, def("booleano"))).toBe("Não");
  });

  it("formata data pelas partes UTC e data e hora em Brasília", () => {
    expect(formatarValorDoCampo("2026-11-09T00:00:00.000Z", def("data"))).toBe("09/11/2026");
    expect(formatarValorDoCampo("2026-11-21T12:15:40.000Z", def("dataHora"))).toBe("21/11/2026 09:15:40");
    expect(formatarDataHora("2026-11-21T12:15:40.000Z")).toBe("21/11/2026 09:15:40");
  });

  it("traduz opção e mantém o código desconhecido", () => {
    const d = def("opcao", { opcoes: { PENDENTE: "Pendente" } });
    expect(formatarValorDoCampo("PENDENTE", d)).toBe("Pendente");
    expect(formatarValorDoCampo("XPTO", d)).toBe("XPTO");
  });

  it("mostra cor e texto como estão", () => {
    expect(formatarValorDoCampo("#1f4d2e", def("cor"))).toBe("#1f4d2e");
    expect(formatarValorDoCampo("abc", def("texto"))).toBe("abc");
  });

  it("mostra traço para vazio", () => {
    for (const tipo of ["texto", "moeda", "kg", "percentual", "numero", "data", "dataHora", "booleano", "opcao", "cor"] as const) {
      expect(formatarValorDoCampo(null, def(tipo))).toBe("—");
      expect(formatarValorDoCampo(undefined, def(tipo))).toBe("—");
    }
    expect(formatarValorDoCampo("", def("texto"))).toBe("—");
  });
});
