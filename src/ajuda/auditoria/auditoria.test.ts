import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { valoresAte } from "@/ajuda/roteiro";
import { ROTULOS_ACAO_AUDITORIA, ROTULOS_ENTIDADE_AUDITORIA } from "@/lib/auditoria/rotulos";
import { USUARIOS } from "@/ajuda/usuarios/exemplo";
import { ajudaAuditoria, REGISTROS, registrosDoRoteiro } from "./index";

function roteiroPorId(id: string) {
  return ajudaAuditoria.roteiros.find((r) => r.id === id)!;
}

function renderizar(valores: Record<string, string>) {
  return renderToStaticMarkup(createElement(ajudaAuditoria.cenas.lista, { valores }));
}

describe("ajuda da Auditoria", () => {
  test("tem os três roteiros, com o alvo de cada passo na cena", () => {
    expect(ajudaAuditoria.roteiros.map((r) => r.id)).toEqual(["quem-alterou", "o-que-fez", "exportar"]);
    for (const roteiro of ajudaAuditoria.roteiros) {
      roteiro.passos.forEach((passo, indice) => {
        const markup = renderToStaticMarkup(
          createElement(ajudaAuditoria.cenas[passo.cena], { valores: valoresAte(roteiro, indice) }),
        );
        expect(markup, `${roteiro.id}, passo ${indice + 1} (${passo.alvo})`).toContain(`data-alvo="${passo.alvo}"`);
      });
    }
  });

  test("quem-alterou abre o registro e lê campo a campo, no lugar do valor anterior e novo", () => {
    const alvos = roteiroPorId("quem-alterou").passos.map((p) => p.alvo);
    expect(alvos).toContain("linha.registro");
    expect(alvos).toContain("painel.campos");
    expect(alvos).not.toContain("linha.anterior");
    expect(alvos).not.toContain("linha.novo");
    const abrir = roteiroPorId("quem-alterou").passos.find((p) => p.alvo === "linha.registro")!;
    expect(abrir.instrucao).toBe("Abra o registro");
    expect(abrir.preenche).toEqual({ painel: "acai" });
  });

  test("a lista mostra as colunas legíveis e a linha do açaí com a mudança formatada", () => {
    const markup = renderizar({});
    expect(markup).toContain("Registro");
    expect(markup).toContain("O que mudou");
    expect(markup).not.toContain("Valor anterior");
    expect(markup).toContain("Custo padrão (kg): R$ 4,00 → R$ 4,20");
    expect(markup).not.toContain("Antes");
  });

  test("o painel do açaí traz o campo a campo e o da operadora traz 'Débito · Taxa'", () => {
    const acai = renderizar({ painel: "acai" });
    expect(acai).toContain("Antes");
    expect(acai).toContain("Depois");
    expect(acai).toContain("Custo padrão (kg)");
    expect(acai).not.toContain("Abrir");
    const operadora = renderizar({ painel: "operadora" });
    expect(operadora).toContain("Débito · Taxa");
  });

  test("os registros usam códigos que o sistema grava, gente da ajuda de Usuários, e vêm do mais recente", () => {
    const nomes = new Set(USUARIOS.map((u) => u.nome));
    for (const r of REGISTROS) {
      expect(Object.hasOwn(ROTULOS_ENTIDADE_AUDITORIA, r.entidade), r.entidade).toBe(true);
      expect(Object.hasOwn(ROTULOS_ACAO_AUDITORIA, r.acao), r.acao).toBe(true);
      expect(nomes.has(r.usuario), r.usuario).toBe(true);
    }
    const instantes = REGISTROS.map((r) => {
      const [d, m, a] = r.dia.split("/");
      return `${a}${m}${d}${r.hora}`;
    });
    expect([...instantes].sort().reverse()).toEqual(instantes);
  });

  test("filtrar por Fruta deixa só o açaí", () => {
    const roteiro = roteiroPorId("quem-alterou");
    expect(registrosDoRoteiro(valoresAte(roteiro, 1)).map((r) => r.chave)).toEqual(["acai"]);
    expect(registrosDoRoteiro(valoresAte(roteiro, roteiro.passos.length - 1))).toHaveLength(REGISTROS.length);
  });

  test("o dia 21/11 do Paulo traz a troca da Rita das 21h40 e deixa de fora o dia 19", () => {
    const roteiro = roteiroPorId("o-que-fez");
    const chaves = registrosDoRoteiro(valoresAte(roteiro, 2)).map((r) => r.chave);
    expect(chaves).toEqual(["rita", "pedro", "acai", "energia"]);
  });

  test("o passo 'Escolha o formato' fala de Registro, O que mudou, ID e JSON", () => {
    const passo = roteiroPorId("exportar").passos.find((p) => p.alvo === "export.links")!;
    expect(passo.explicacao).toContain("Registro");
    expect(passo.explicacao).toContain("O que mudou");
    expect(passo.explicacao).toContain("ID");
    expect(passo.explicacao).toContain("JSON");
    expect(roteiroPorId("exportar").quandoUsar).not.toContain("valores inteiros");
  });
});
