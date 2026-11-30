import { describe, expect, it } from "vitest";
import {
  ehCriacao,
  entidadeDoRegistro,
  mudancasDoRegistro,
  referenciasDoLog,
  registroDaAuditoria,
  resumoDoRegistro,
  textoDasMudancas,
  type LogParaLeitura,
  type NomesDaAuditoria,
} from "./mudancas";

const SEM_NOMES: NomesDaAuditoria = { nomes: {}, links: {} };

function log(parcial: Partial<LogParaLeitura> & Pick<LogParaLeitura, "entidade">): LogParaLeitura {
  return { entidadeId: "e1", acao: "ATUALIZAR", valorAnterior: null, valorNovo: null, ...parcial };
}

describe("ehCriacao", () => {
  it("é criação quando só há valor novo com campos", () => {
    expect(ehCriacao(log({ entidade: "Fruta", valorNovo: { nome: "Açaí" } }))).toBe(true);
  });
  it("vazios não são criação", () => {
    expect(ehCriacao(log({ entidade: "Fruta", valorAnterior: {}, valorNovo: {} }))).toBe(false);
    expect(ehCriacao(log({ entidade: "Fruta" }))).toBe(false);
  });
});

describe("edição simples", () => {
  const fruta = log({ entidade: "Fruta", valorAnterior: { custoPadraoKg: 4 }, valorNovo: { custoPadraoKg: 4.2 } });

  it("usa o rótulo e formata pelo tipo", () => {
    expect(mudancasDoRegistro(fruta, SEM_NOMES)).toEqual([
      { rotulo: "Custo padrão (kg)", antes: "R$ 4,00", depois: "R$ 4,20" },
    ]);
    expect(resumoDoRegistro(fruta, SEM_NOMES)).toBe("Custo padrão (kg): R$ 4,00 → R$ 4,20");
  });

  const cliente = log({
    entidade: "Cliente",
    valorAnterior: { bancoId: "A", agencia: "0101" },
    valorNovo: { bancoId: "B", agencia: "2233" },
  });
  const nomes: NomesDaAuditoria = { nomes: { Banco: { A: "Sicredi", B: "Banco do Brasil" } }, links: {} };

  it("resolve referências e resume vários campos", () => {
    expect(resumoDoRegistro(cliente, nomes)).toBe("2 campos alterados");
    expect(textoDasMudancas(cliente, nomes)).toBe("Banco: Sicredi → Banco do Brasil; Agência: 0101 → 2233");
  });

  it("referência sem nome é excluída e nula é traço", () => {
    const l = log({ entidade: "Cliente", valorAnterior: { bancoId: null }, valorNovo: { bancoId: "Z" } });
    expect(mudancasDoRegistro(l, nomes)).toEqual([{ rotulo: "Banco", antes: "—", depois: "(excluído)" }]);
  });

  it("referenciasDoLog junta o registro e as referências", () => {
    const r = referenciasDoLog(cliente);
    expect(r.get("Cliente")).toEqual(new Set(["e1"]));
    expect(r.get("Banco")).toEqual(new Set(["A", "B"]));
  });
});

describe("criação e vazio", () => {
  const criacao = log({
    entidade: "CategoriaFinanceira",
    acao: "CRIAR",
    valorNovo: { nome: "Taxas de cartão", tipo: "DESPESA", parentId: "P1", observacao: null },
  });
  const nomes: NomesDaAuditoria = { nomes: { CategoriaFinanceira: { P1: "Financeiras" } }, links: {} };

  it("criação não tem coluna Antes", () => {
    const m = mudancasDoRegistro(criacao, nomes);
    expect(m).toHaveLength(3);
    expect(m.every((x) => x.antes === null)).toBe(true);
    expect(resumoDoRegistro(criacao, nomes)).toBe("Criado");
    expect(textoDasMudancas(criacao, nomes)).toBe("Nome: Taxas de cartão; Tipo: Despesa; Categoria pai: Financeiras");
  });

  it("sem campos", () => {
    for (const l of [
      log({ entidade: "Cliente", acao: "INATIVAR", valorAnterior: {}, valorNovo: {} }),
      log({ entidade: "Cliente", acao: "INATIVAR" }),
    ]) {
      expect(mudancasDoRegistro(l, SEM_NOMES)).toEqual([]);
      expect(resumoDoRegistro(l, SEM_NOMES)).toBe("—");
      expect(textoDasMudancas(l, SEM_NOMES)).toBe("");
    }
  });
});

describe("objetos", () => {
  it("operadora: casa condições pela modalidade", () => {
    const l = log({
      entidade: "OperadoraCartao",
      valorAnterior: {
        condicoes: [
          { modalidade: "DEBITO", taxaPercentual: 1.5, prazoDias: 1 },
          { modalidade: "PIX_MAQUININHA", taxaPercentual: 0.5 },
        ],
      },
      valorNovo: {
        condicoes: [
          { modalidade: "DEBITO", taxaPercentual: 1.4, prazoDias: 1 },
          { modalidade: "CREDITO_VISTA", taxaPercentual: 3 },
        ],
      },
    });
    const m = mudancasDoRegistro(l, SEM_NOMES);
    expect(m).toContainEqual({ rotulo: "Débito · Taxa", antes: "1,5%", depois: "1,4%" });
    expect(m).toContainEqual({ rotulo: "Crédito à vista", antes: "—", depois: "incluído" });
    expect(m.find((x) => x.depois === "removido")).toBeDefined();
    expect(m).toHaveLength(3);
  });

  it("tema: só as duas mudanças reais", () => {
    const tema = (primaria: string, g2: string) => ({
      tema: { nome: "X", cores: { claro: { primaria, fundo: "#fff", graficos: ["#111", g2, "#333"] } } },
    });
    const l = log({
      entidade: "Empresa",
      acao: "IMPORTAR_TEMA",
      valorAnterior: tema("#000", "#222"),
      valorNovo: tema("#abc", "#999"),
    });
    const m = mudancasDoRegistro(l, SEM_NOMES);
    expect(m.map((x) => x.rotulo)).toEqual(["Cores claras · Primária", "Cores claras · Gráficos · 2"]);
    expect(resumoDoRegistro(l, SEM_NOMES)).toBe("2 campos alterados");
  });

  it("campo desconhecido usa o nome em palavras; conhecido usa o dicionário", () => {
    const l = log({
      entidade: "Empresa",
      valorAnterior: { corAntiga: "#fff", corPrimaria: "#111" },
      valorNovo: { corAntiga: "#000", corPrimaria: "#222" },
    });
    const m = mudancasDoRegistro(l, SEM_NOMES);
    expect(m).toContainEqual({ rotulo: "cor antiga", antes: "#fff", depois: "#000" });
    expect(m).toContainEqual({ rotulo: "Cor primária", antes: "#111", depois: "#222" });
  });
});

describe("listas de referências", () => {
  const nomes: NomesDaAuditoria = {
    nomes: {
      LinhaExtrato: { L1: "09/11/2026 · Pix Mercado · R$ 50,00", L2: "10/11/2026 · Tarifa · R$ 5,00" },
      LancamentoBancario: { X1: "Lançamento X1" },
    },
    links: {},
  };

  it("desfazer conciliação", () => {
    const l = log({
      entidade: "Conciliacao",
      acao: "DESCONCILIAR",
      valorAnterior: { linhaIds: ["L1", "L2"] },
      valorNovo: { linhaIds: [] },
    });
    const [m] = mudancasDoRegistro(l, nomes);
    expect(m.rotulo).toBe("Linhas do extrato");
    expect(m.antes).toBe("2 linhas do extrato");
    expect(m.depois).toBe("nenhuma");
    expect(m.itens?.antes.map((i) => i.nome)).toEqual([
      "09/11/2026 · Pix Mercado · R$ 50,00",
      "10/11/2026 · Tarifa · R$ 5,00",
    ]);
    expect(textoDasMudancas(l, nomes)).toBe(
      "Linhas do extrato: 09/11/2026 · Pix Mercado · R$ 50,00, 10/11/2026 · Tarifa · R$ 5,00 → nenhuma",
    );
  });

  it("criação de grupo só tem itens.depois", () => {
    const l = log({
      entidade: "GrupoConciliacao",
      acao: "CRIAR",
      valorNovo: { linhaIds: ["L1"], lancamentoIds: ["X1", "Y9"] },
    });
    const m = mudancasDoRegistro(l, nomes);
    expect(m[0]).toMatchObject({ antes: null, depois: "1 linha do extrato" });
    expect(m[0].itens?.antes).toEqual([]);
    expect(m[0].itens?.depois).toEqual([{ id: "L1", nome: "09/11/2026 · Pix Mercado · R$ 50,00" }]);
    expect(m[1].depois).toBe("2 lançamentos");
    expect(m[1].itens?.depois[1]).toEqual({ id: "Y9", nome: "(excluído)" });
  });

  it("referenciasDoLog de conciliação", () => {
    const r = referenciasDoLog(
      log({ entidade: "Conciliacao", valorAnterior: { linhaIds: ["L1", "L2"], lancamentoIds: ["X1"] }, valorNovo: {} }),
    );
    expect(r.get("LinhaExtrato")).toEqual(new Set(["e1", "L1", "L2"]));
    expect(r.get("LancamentoBancario")).toEqual(new Set(["X1"]));
  });

  it("referências dentro de objeto entram", () => {
    const r = referenciasDoLog(
      log({
        entidade: "Baixa",
        valorAnterior: { lancamentos: [{ id: "a", contaBancariaId: "C1" }] },
        valorNovo: null,
      }),
    );
    expect(r.get("ContaBancaria")).toEqual(new Set(["C1"]));
  });
});

describe("registroDaAuditoria", () => {
  const nomes: NomesDaAuditoria = {
    nomes: { Cliente: { e1: "Maria" }, LinhaExtrato: { e1: "Linha 1" } },
    links: { Cliente: { e1: "/clientes/e1" } },
  };

  it("com nome no mapa", () => {
    expect(registroDaAuditoria(log({ entidade: "Cliente" }), nomes)).toEqual({
      nome: "Maria",
      excluido: false,
      link: "/clientes/e1",
    });
  });
  it("ausente: usa nome, documento ou descrição do valor anterior", () => {
    const l = (valorAnterior: unknown) => log({ entidade: "Fruta", valorAnterior });
    expect(registroDaAuditoria(l({ nome: "Açaí" }), nomes)).toEqual({ nome: "Açaí", excluido: true });
    expect(registroDaAuditoria(l({ documento: "123" }), nomes)).toEqual({ nome: "123", excluido: true });
    expect(registroDaAuditoria(l({ descricao: "Tarifa" }), nomes)).toEqual({ nome: "Tarifa", excluido: true });
    expect(registroDaAuditoria(l(null), nomes)).toEqual({ nome: "Registro excluído", excluido: true });
  });
  it("ausente em log de criação: usa o valor novo; o anterior vence quando ambos têm", () => {
    const criar = log({ entidade: "Titulo", acao: "CRIAR", valorAnterior: null, valorNovo: { documento: "RF-1" } });
    expect(registroDaAuditoria(criar, nomes)).toEqual({ nome: "RF-1", excluido: true });
    const ambos = log({ entidade: "Fruta", valorAnterior: { nome: "Antigo" }, valorNovo: { nome: "Novo" } });
    expect(registroDaAuditoria(ambos, nomes)).toEqual({ nome: "Antigo", excluido: true });
  });
  it("conciliação busca na linha do extrato", () => {
    expect(entidadeDoRegistro("Conciliacao")).toBe("LinhaExtrato");
    expect(entidadeDoRegistro("Cliente")).toBe("Cliente");
    expect(registroDaAuditoria(log({ entidade: "Conciliacao" }), nomes)).toMatchObject({ nome: "Linha 1" });
  });
});
