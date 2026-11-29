import { describe, expect, test } from "vitest";
import { ALFABETO_SENHA_TEMPORARIA, gerarSenhaTemporaria } from "./senhaTemporaria";

describe("gerarSenhaTemporaria", () => {
  test("o alfabeto não tem caracteres que se confundem", () => {
    for (const ambiguo of ["0", "O", "o", "1", "l", "I", "i"]) expect(ALFABETO_SENHA_TEMPORARIA).not.toContain(ambiguo);
  });

  test("12 caracteres do alfabeto, com maiúscula, minúscula e dígito", () => {
    for (let i = 0; i < 200; i++) {
      const senha = gerarSenhaTemporaria();
      expect(senha).toHaveLength(12);
      for (const c of senha) expect(ALFABETO_SENHA_TEMPORARIA).toContain(c);
      expect(senha).toMatch(/[A-Z]/);
      expect(senha).toMatch(/[a-z]/);
      expect(senha).toMatch(/[0-9]/);
    }
  });

  test("não repete", () => {
    const senhas = new Set(Array.from({ length: 100 }, () => gerarSenhaTemporaria()));
    expect(senhas.size).toBe(100);
  });
});
