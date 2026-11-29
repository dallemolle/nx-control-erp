import { describe, expect, test } from "vitest";
import { tokenAnteriorASenha } from "./tokenDaSenha";

// Troca às 12:00:10,900: o segundo da troca é o das 12:00:10.
const ALTERADA = new Date("2026-11-28T12:00:10.900Z");
const SEGUNDO = Math.floor(ALTERADA.getTime() / 1000);

describe("tokenAnteriorASenha", () => {
  test("senha nunca alterada: o token vale", () => {
    expect(tokenAnteriorASenha(SEGUNDO - 1000, null)).toBe(false);
    expect(tokenAnteriorASenha(undefined, null)).toBe(false);
  });

  test("token emitido antes da troca não vale", () => {
    expect(tokenAnteriorASenha(SEGUNDO - 1, ALTERADA)).toBe(true);
  });

  test("token emitido no mesmo segundo ou depois vale (quem trocou recebe token novo)", () => {
    expect(tokenAnteriorASenha(SEGUNDO, ALTERADA)).toBe(false);
    expect(tokenAnteriorASenha(SEGUNDO + 5, ALTERADA)).toBe(false);
  });

  test("token sem data de emissão (anterior a esta versão) não vale depois de uma troca", () => {
    expect(tokenAnteriorASenha(undefined, ALTERADA)).toBe(true);
  });
});
