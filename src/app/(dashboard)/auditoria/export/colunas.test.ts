import { describe, expect, it } from "vitest";
import { colunasDoExport } from "./colunas";
import type { NomesDaAuditoria } from "@/lib/auditoria/mudancas";

const NOMES: NomesDaAuditoria = {
  nomes: {
    Cliente: { c1: "Cliente Alfa" },
    Banco: { b1: "Sicredi", b2: "Banco do Brasil" },
  },
  links: {},
};

const LOG = {
  criadoEm: new Date("2026-11-20T15:00:00Z"),
  usuario: { nome: "Ana" },
  filial: { nome: "Matriz" },
  entidade: "Cliente",
  entidadeId: "c1",
  acao: "UPDATE",
  valorAnterior: { bancoId: "b1" },
  valorNovo: { bancoId: "b2" },
};

describe("colunasDoExport", () => {
  it("CSV e Excel trazem as dez colunas, na ordem", () => {
    for (const formato of (["csv", "xlsx", null] as const)) {
      expect(colunasDoExport(formato, NOMES).map((c) => c.rotulo)).toEqual([
        "Data/hora",
        "Usuário",
        "Filial",
        "Entidade",
        "Registro",
        "Ação",
        "O que mudou",
        "ID do registro",
        "Valor anterior",
        "Valor novo",
      ]);
    }
  });

  it("PDF traz só as sete primeiras colunas", () => {
    expect(colunasDoExport("pdf", NOMES).map((c) => c.rotulo)).toEqual([
      "Data/hora",
      "Usuário",
      "Filial",
      "Entidade",
      "Registro",
      "Ação",
      "O que mudou",
    ]);
  });

  it("a linha de um Cliente mostra o registro e o que mudou pelos nomes", () => {
    const linha = Object.fromEntries(colunasDoExport("csv", NOMES).map((c) => [c.rotulo, c.valor(LOG as never)]));
    expect(linha["Registro"]).toBe("Cliente Alfa");
    expect(linha["O que mudou"]).toBe("Banco: Sicredi → Banco do Brasil");
    expect(linha["ID do registro"]).toBe("c1");
    expect(linha["Valor anterior"]).toBe('{"bancoId":"b1"}');
  });
});
