import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { rateioUnico } from "@/lib/financeiro/rateio";
import { prisma } from "@/server/db/client";
import { criarFixtureFinanceiro, limparFixtureFinanceiro, type FixtureFinanceiro } from "./financeiroTestFixtures";
import { criarTitulo } from "./titulo";
import { registrarBaixa, aprovarBaixa } from "./baixa";
import {
  montarLinhaComparativo,
  salvarValorOrcamento,
  salvarValoresOrcamentoDoAno,
  buscarRealizadoPorCategoria,
  buscarProjetadoPorCategoria,
  listarComparativoOrcamento,
  comparativoEmArvore,
} from "./orcamento";

describe("montarLinhaComparativo", () => {
  test("previsto é realizado + projetado, e a variação é previsto menos orçado", () => {
    const linha = montarLinhaComparativo("cat-1", "Aluguel", "DESPESA", 2026, 3, 1000, 1200, 0);
    expect(linha.previsto).toBe(1200);
    expect(linha.variacaoAbsoluta).toBe(200);
  });

  test("variação absoluta é negativa quando o previsto fica abaixo do orçado", () => {
    const linha = montarLinhaComparativo("cat-1", "Aluguel", "DESPESA", 2026, 3, 1000, 700, 0);
    expect(linha.variacaoAbsoluta).toBe(-300);
  });

  test("variação percentual é null quando orçado é zero", () => {
    const linha = montarLinhaComparativo("cat-1", "Aluguel", "DESPESA", 2026, 3, 0, 500, 0);
    expect(linha.variacaoPercentual).toBeNull();
  });

  test("variação percentual calculada corretamente quando orçado não é zero", () => {
    const linha = montarLinhaComparativo("cat-1", "Aluguel", "DESPESA", 2026, 3, 1000, 1200, 0);
    expect(linha.variacaoPercentual).toBeCloseTo(0.2, 6);
  });

  test("o exemplo do backlog: número e selo dizem a mesma coisa (previsto passou do orçado)", () => {
    const linha = montarLinhaComparativo("cat-1", "Insumos Agrícolas", "DESPESA", 2026, 11, 1500, 800, 1000);
    expect(linha).toMatchObject({ previsto: 1800, variacaoAbsoluta: 300, alerta: true });
    expect(linha.variacaoPercentual).toBeCloseTo(0.2, 6);
  });

  test("alerta true para DESPESA quando realizado + projetado excede o orçado", () => {
    const linha = montarLinhaComparativo("cat-1", "Aluguel", "DESPESA", 2026, 3, 1000, 600, 500);
    expect(linha.alerta).toBe(true);
  });

  test("alerta false para DESPESA quando realizado + projetado é exatamente igual ao orçado", () => {
    const linha = montarLinhaComparativo("cat-1", "Aluguel", "DESPESA", 2026, 3, 1000, 600, 400);
    expect(linha.alerta).toBe(false);
  });

  test("alerta sempre false para RECEITA, mesmo excedendo o orçado", () => {
    const linha = montarLinhaComparativo("cat-2", "Vendas", "RECEITA", 2026, 3, 1000, 1500, 500);
    expect(linha.alerta).toBe(false);
  });
});

describe("salvarValorOrcamento / buscarRealizadoPorCategoria / buscarProjetadoPorCategoria / listarComparativoOrcamento (integração)", () => {
  let fixture: FixtureFinanceiro;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("ORC", "FINANCEIRO");
  });

  afterAll(async () => {
    // limparFixtureFinanceiro já apaga os orçamentos e todos os audit logs
    // da filial (não só os de entidade "Orcamento") — ver Finding 2 da
    // revisão final.
    await limparFixtureFinanceiro(fixture);
    await prisma.$disconnect();
  });

  test("salvarValorOrcamento cria na primeira chamada e atualiza (sem duplicar) na segunda", async () => {
    await salvarValorOrcamento(fixture.sessao, fixture.categoriaFinanceiraId, 2026, 6, 1000);
    const primeira = await prisma.orcamento.findMany({
      where: { filialId: fixture.filialId, categoriaFinanceiraId: fixture.categoriaFinanceiraId, ano: 2026, mes: 6 },
    });
    expect(primeira).toHaveLength(1);
    expect(Number(primeira[0].valor)).toBe(1000);

    await salvarValorOrcamento(fixture.sessao, fixture.categoriaFinanceiraId, 2026, 6, 1500);
    const segunda = await prisma.orcamento.findMany({
      where: { filialId: fixture.filialId, categoriaFinanceiraId: fixture.categoriaFinanceiraId, ano: 2026, mes: 6 },
    });
    expect(segunda).toHaveLength(1);
    expect(Number(segunda[0].valor)).toBe(1500);
  });

  test("salvarValorOrcamento recusa perfil sem orcamento:escrever", async () => {
    const sessaoTesouraria = { ...fixture.sessao, perfil: "TESOURARIA" as const };
    await expect(
      salvarValorOrcamento(sessaoTesouraria, fixture.categoriaFinanceiraId, 2026, 7, 100),
    ).rejects.toThrow();
  });

  test("salvarValorOrcamento recusa categoria de outra filial", async () => {
    const outraFixture = await criarFixtureFinanceiro("ORC2", "FINANCEIRO");
    try {
      await expect(
        salvarValorOrcamento(fixture.sessao, outraFixture.categoriaFinanceiraId, 2026, 8, 100),
      ).rejects.toThrow();
    } finally {
      await limparFixtureFinanceiro(outraFixture);
    }
  });

  test("buscarRealizadoPorCategoria soma lançamento com categoria direta", async () => {
    await prisma.lancamentoBancario.create({
      data: {
        filialId: fixture.filialId,
        contaBancariaId: fixture.contaBancariaId,
        data: new Date("2026-04-10T00:00:00Z"),
        tipo: "SAIDA",
        valor: 250,
        descricao: "Despesa direta categorizada",
        origem: "MANUAL",
        usuarioId: fixture.usuarioId,
        conciliado: true,
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      },
    });

    const totais = await buscarRealizadoPorCategoria(fixture.filialId, 2026, 4);
    expect(totais.get(fixture.categoriaFinanceiraId)).toBe(250);
  });

  test("devolução (entrada numa categoria de despesa) abate o realizado em vez de somar", async () => {
    const base = {
      filialId: fixture.filialId,
      contaBancariaId: fixture.contaBancariaId,
      origem: "MANUAL" as const,
      usuarioId: fixture.usuarioId,
      conciliado: true,
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
    };
    await prisma.lancamentoBancario.createMany({
      data: [
        { ...base, data: new Date("2026-06-10T00:00:00Z"), tipo: "SAIDA", valor: 1000, descricao: "Compra de adubo" },
        { ...base, data: new Date("2026-06-20T00:00:00Z"), tipo: "ENTRADA", valor: 200, descricao: "Devolução de adubo" },
      ],
    });

    const totais = await buscarRealizadoPorCategoria(fixture.filialId, 2026, 6);
    expect(totais.get(fixture.categoriaFinanceiraId)).toBe(800);
  });

  test("título a receber numa categoria de despesa (reembolso) abate o projetado", async () => {
    const titulo = (tipo: "PAGAR" | "RECEBER", valor: number) =>
      criarTitulo(fixture.sessao, tipo, {
        contraparteId: tipo === "PAGAR" ? fixture.fornecedorId : fixture.clienteId,
        documento: `ORC-SINAL-${tipo}-${Date.now()}`,
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: [],
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        contaBancariaId: fixture.contaBancariaId,
        formaPagamento: "",
        parcelas: [{ numero: 1, dataVencimento: new Date("2026-07-15T00:00:00Z"), valorOriginal: valor }],
      });
    await titulo("PAGAR", 600);
    await titulo("RECEBER", 150);

    const totais = await buscarProjetadoPorCategoria(fixture.filialId, 2026, 7);
    expect(totais.get(fixture.categoriaFinanceiraId)).toBe(450);
  });

  test("buscarRealizadoPorCategoria usa o fallback via baixa quando o lançamento não tem categoria direta (dado histórico)", async () => {
    const parcela = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: `ORC-FALLBACK-${Date.now()}`,
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: fixture.contaBancariaId,
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date("2026-05-01T00:00:00Z"), valorOriginal: 400 }],
    }).then((titulo) => titulo.parcelas[0]);

    const baixa = await registrarBaixa(fixture.sessao, parcela.id, {
      data: new Date("2026-05-05T00:00:00Z"),
      valorPago: 400,
      valorJuros: 0,
      valorMulta: 0,
      valorDesconto: 0,
      contaBancariaId: fixture.contaBancariaId,
    });
    await aprovarBaixa(fixture.sessaoAdmin, baixa.id);

    // Simula dado histórico anterior à correção da Task 1: apaga a categoria
    // direta que aprovarBaixa já copiou, deixando só o vínculo via baixaId.
    // `conciliado: true` também precisa ser marcado aqui — aprovarBaixa não
    // concilia o lançamento automaticamente (isso é papel da conciliação
    // bancária), e buscarRealizadoPorCategoria só soma lançamentos
    // conciliados, mesmo que se apoiando no fallback via baixa.
    await prisma.lancamentoBancario.updateMany({
      where: { baixaId: baixa.id },
      data: { categoriaFinanceiraId: null, conciliado: true },
    });

    const totais = await buscarRealizadoPorCategoria(fixture.filialId, 2026, 5);
    expect(totais.get(fixture.categoriaFinanceiraId)).toBe(400);
  });

  test("buscarProjetadoPorCategoria só considera parcelas em aberto dentro do mês", async () => {
    const tituloAberto = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: `ORC-PROJ-${Date.now()}`,
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: fixture.contaBancariaId,
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date("2026-08-15T00:00:00Z"), valorOriginal: 600 }],
    });
    void tituloAberto;

    const totais = await buscarProjetadoPorCategoria(fixture.filialId, 2026, 8);
    expect(totais.get(fixture.categoriaFinanceiraId)).toBeGreaterThanOrEqual(600);

    const totaisMesErrado = await buscarProjetadoPorCategoria(fixture.filialId, 2026, 9);
    expect(totaisMesErrado.get(fixture.categoriaFinanceiraId) ?? 0).toBe(0);
  });

  test("listarComparativoOrcamento escopa por filial — orçamento de outra filial não vaza", async () => {
    const outraFixture = await criarFixtureFinanceiro("ORC3", "FINANCEIRO");
    try {
      await salvarValorOrcamento(outraFixture.sessao, outraFixture.categoriaFinanceiraId, 2026, 10, 999999);

      const linhas = await listarComparativoOrcamento(fixture.sessao, 2026);
      expect(linhas.every((l) => l.orcado !== 999999)).toBe(true);
    } finally {
      await limparFixtureFinanceiro(outraFixture);
    }
  });
});

describe("salvarValoresOrcamentoDoAno (integração)", () => {
  let fixture: FixtureFinanceiro;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("ORCLOTE", "FINANCEIRO");
  });

  afterAll(async () => {
    await limparFixtureFinanceiro(fixture);
    await prisma.$disconnect();
  });

  test("persiste os 12 meses em uma única chamada", async () => {
    const valoresPorMes = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, valor: (i + 1) * 100 }));

    await salvarValoresOrcamentoDoAno(fixture.sessao, fixture.categoriaFinanceiraId, 2027, valoresPorMes);

    const salvos = await prisma.orcamento.findMany({
      where: { filialId: fixture.filialId, categoriaFinanceiraId: fixture.categoriaFinanceiraId, ano: 2027 },
      orderBy: { mes: "asc" },
    });
    expect(salvos).toHaveLength(12);
    expect(salvos.map((o) => Number(o.valor))).toEqual(valoresPorMes.map((v) => v.valor));
  });

  test("nenhum dos 12 meses é persistido quando a categoria não pertence à filial (transação atômica)", async () => {
    const outraFixture = await criarFixtureFinanceiro("ORCLOTE2", "FINANCEIRO");
    try {
      const valoresPorMes = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, valor: (i + 1) * 100 }));

      await expect(
        salvarValoresOrcamentoDoAno(fixture.sessao, outraFixture.categoriaFinanceiraId, 2028, valoresPorMes),
      ).rejects.toThrow();

      const salvosNaFilialCerta = await prisma.orcamento.findMany({
        where: { filialId: fixture.filialId, ano: 2028 },
      });
      expect(salvosNaFilialCerta).toHaveLength(0);

      const salvosNaOutraFilial = await prisma.orcamento.findMany({
        where: { filialId: outraFixture.filialId, ano: 2028 },
      });
      expect(salvosNaOutraFilial).toHaveLength(0);
    } finally {
      await limparFixtureFinanceiro(outraFixture);
    }
  });

  // Falha real do Postgres no meio da transação: Decimal(18, 2) aceita até
  // 10^16, então 10^17 estoura ("numeric field overflow") no mês indicado,
  // depois que os meses anteriores já foram gravados dentro da transação.
  const VALOR_QUE_ESTOURA_A_COLUNA = 1e17;

  function valoresComFalhaNoMes(mesQueFalha: number, valorBase: number) {
    return Array.from({ length: 12 }, (_, i) => ({
      mes: i + 1,
      valor: i + 1 === mesQueFalha ? VALOR_QUE_ESTOURA_A_COLUNA : valorBase,
    }));
  }

  async function contarAuditoriaDeOrcamento() {
    return prisma.auditLog.count({ where: { filialId: fixture.filialId, entidade: "Orcamento" } });
  }

  test("erro do banco no mês 7 desfaz os meses 1–6 já gravados e a auditoria deles (rollback real)", async () => {
    const auditoriaAntes = await contarAuditoriaDeOrcamento();

    await expect(
      salvarValoresOrcamentoDoAno(fixture.sessao, fixture.categoriaFinanceiraId, 2029, valoresComFalhaNoMes(7, 500)),
    ).rejects.toThrow(/overflow/i);

    const salvos = await prisma.orcamento.findMany({
      where: { filialId: fixture.filialId, categoriaFinanceiraId: fixture.categoriaFinanceiraId, ano: 2029 },
    });
    expect(salvos).toHaveLength(0);
    expect(await contarAuditoriaDeOrcamento()).toBe(auditoriaAntes);
  });

  test("erro do banco no mês 12 mantém os valores anteriores de um ano já orçado (updates revertidos)", async () => {
    const valoresOriginais = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, valor: 100 }));
    await salvarValoresOrcamentoDoAno(fixture.sessao, fixture.categoriaFinanceiraId, 2030, valoresOriginais);
    const auditoriaAntes = await contarAuditoriaDeOrcamento();

    await expect(
      salvarValoresOrcamentoDoAno(fixture.sessao, fixture.categoriaFinanceiraId, 2030, valoresComFalhaNoMes(12, 999)),
    ).rejects.toThrow(/overflow/i);

    const salvos = await prisma.orcamento.findMany({
      where: { filialId: fixture.filialId, categoriaFinanceiraId: fixture.categoriaFinanceiraId, ano: 2030 },
      orderBy: { mes: "asc" },
    });
    expect(salvos.map((o) => Number(o.valor))).toEqual(Array(12).fill(100));
    expect(await contarAuditoriaDeOrcamento()).toBe(auditoriaAntes);
  });
});

describe("comparativoEmArvore", () => {
  const linha = (id: string, parentId: string | null, orcado: number, realizado: number, projetado = 0) => ({
    ...montarLinhaComparativo(id, id, "DESPESA", 2026, 11, orcado, realizado, projetado),
    parentId,
  });

  test("o pai soma as filhas e o Estouro do pai sai do total", () => {
    const itens = comparativoEmArvore([
      linha("Despesas bancárias", null, 50, 45.9),
      linha("Taxas de cartão", "Despesas bancárias", 30, 12.5),
    ]);
    expect(itens.map((i) => [i.chave, i.categoriaNome, i.nivel, i.orcado, i.previsto, i.alerta])).toEqual([
      ["Despesas bancárias", "Despesas bancárias", 1, 80, 58.4, false],
      ["Despesas bancárias:direto", "Direto em Despesas bancárias", 2, 50, 45.9, false],
      ["Taxas de cartão", "Taxas de cartão", 2, 30, 12.5, false],
    ]);
    expect(itens[1].direto).toBe(true);
    expect(itens.map((i) => i.parentId)).toEqual([null, "Despesas bancárias", "Despesas bancárias"]);
    expect(itens[0].temFilhos).toBe(true);
  });

  test("uma filha estoura com o grupo dentro do orçado, e o grupo estoura sem filha estourar", () => {
    const filhaEstoura = comparativoEmArvore([linha("G", null, 100, 0), linha("F", "G", 10, 20)]);
    expect(filhaEstoura.find((i) => i.chave === "G")!.alerta).toBe(false);
    expect(filhaEstoura.find((i) => i.chave === "F")!.alerta).toBe(true);

    const grupoEstoura = comparativoEmArvore([linha("G", null, 0, 0), linha("F1", "G", 10, 10), linha("F2", "G", 0, 5)]);
    expect(grupoEstoura.find((i) => i.chave === "G")!.alerta).toBe(true);
    expect(grupoEstoura.find((i) => i.chave === "F1")!.alerta).toBe(false);
  });

  test("Receita dentro de Despesa fica no topo", () => {
    const receita = { ...montarLinhaComparativo("R", "R", "RECEITA", 2026, 11, 0, 10, 0), parentId: "D" };
    const itens = comparativoEmArvore([linha("D", null, 0, 0), receita]);
    expect(itens.map((i) => [i.chave, i.nivel])).toEqual([["D", 1], ["R", 1]]);
  });
});
