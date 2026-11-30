import { describe, expect, test } from "vitest";
import { delimitadorDoCsv, lerCelulaDeRateio } from "./rateioDaPlanilha";

describe("lerCelulaDeRateio", () => {
  test("vazio = sem rateio", () => {
    expect(lerCelulaDeRateio(undefined)).toEqual({ itens: [] });
    expect(lerCelulaDeRateio("  ")).toEqual({ itens: [] });
  });

  test("código sozinho vem sem percentual (vale 100%)", () => {
    expect(lerCelulaDeRateio(" LAV ")).toEqual({ itens: [{ codigo: "LAV", percentual: null }] });
  });

  test("pares código:percentual separados por ponto e vírgula", () => {
    expect(lerCelulaDeRateio("LAV:50;POM:50")).toEqual({
      itens: [
        { codigo: "LAV", percentual: 50 },
        { codigo: "POM", percentual: 50 },
      ],
    });
  });

  test("aceita vírgula ou ponto decimal, símbolo de % e espaços", () => {
    expect(lerCelulaDeRateio(" LAV : 33,33% ; POM:66.67 ;")).toEqual({
      itens: [
        { codigo: "LAV", percentual: 33.33 },
        { codigo: "POM", percentual: 66.67 },
      ],
    });
  });

  test("separa no último dois-pontos", () => {
    expect(lerCelulaDeRateio("Safra 25:26:40;B:60").itens[0]).toEqual({ codigo: "Safra 25:26", percentual: 40 });
  });

  test("mais de um valor exige o percentual de cada um", () => {
    expect(lerCelulaDeRateio("LAV;POM").erro).toMatch(/informe o percentual de cada valor/);
    expect(lerCelulaDeRateio("LAV:50;POM").erro).toMatch(/informe o percentual de cada valor/);
  });

  test("percentual que não é número é recusado", () => {
    expect(lerCelulaDeRateio("LAV:metade;POM:50").erro).toBe('percentual "metade" inválido (use, por exemplo, LAV:50;POM:50)');
    expect(lerCelulaDeRateio("LAV:;POM:50").erro).toMatch(/percentual "" inválido/);
    expect(lerCelulaDeRateio("LAV:-50;POM:150").erro).toMatch(/percentual "-50" inválido/);
  });

  test("código vazio é recusado", () => {
    expect(lerCelulaDeRateio(":50;POM:50").erro).toMatch(/código vazio/);
  });
});

describe("delimitadorDoCsv", () => {
  test("cabeçalho com vírgula = vírgula", () => {
    expect(delimitadorDoCsv("cnpjCpf,documento\n1,LAV:50;POM:50")).toBe(",");
  });

  test("cabeçalho só com ponto e vírgula = ponto e vírgula (CSV do Excel em português)", () => {
    expect(delimitadorDoCsv("cnpjCpf;documento\r\n1;\"LAV:50;POM:50\"")).toBe(";");
  });

  test("ignora BOM e arquivo de uma linha", () => {
    expect(delimitadorDoCsv("﻿cnpjCpf;documento")).toBe(";");
    expect(delimitadorDoCsv("cnpjCpf")).toBe(",");
  });
});
