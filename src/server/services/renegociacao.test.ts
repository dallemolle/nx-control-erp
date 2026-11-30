import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { rateioUnico } from "@/lib/financeiro/rateio";
import { prisma } from "@/server/db/client";
import { criarFixtureFinanceiro, limparFixtureFinanceiro, type FixtureFinanceiro } from "./financeiroTestFixtures";
import { criarTitulo } from "./titulo";
import { renegociarParcela } from "./renegociacao";
import { registrarBaixa, BaixaPendenteError } from "./baixa";

describe("renegociarParcela", () => {
  let fixture: FixtureFinanceiro;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("RENEG");
  });

  afterAll(async () => {
    await limparFixtureFinanceiro(fixture);
    await prisma.$disconnect();
  });

  async function criarTituloVencido(valor: number) {
    return criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-RENEG-VENCIDO",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date("2020-01-01"), valorOriginal: valor }],
    });
  }

  test("marca a parcela original como RENEGOCIADO e cria novas parcelas linkadas", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-RENEG",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date("2020-01-01"), valorOriginal: 1000 }],
    });
    const original = titulo.parcelas[0];

    const novas = await renegociarParcela(fixture.sessao, original.id, [
      { dataVencimento: new Date("2099-01-01"), valorOriginal: 500 },
      { dataVencimento: new Date("2099-02-01"), valorOriginal: 500 },
    ]);

    expect(novas).toHaveLength(2);
    expect(novas.every((parcela) => parcela.parcelaOrigemId === original.id)).toBe(true);
    expect(novas.map((parcela) => parcela.numero)).toEqual([2, 3]);

    const originalAtualizada = await prisma.parcela.findUniqueOrThrow({ where: { id: original.id } });
    expect(originalAtualizada.status).toBe("RENEGOCIADO");
  });

  test("rejeita renegociação sem nenhuma parcela nova", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-RENEG-VAZIO",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    await expect(renegociarParcela(fixture.sessao, titulo.parcelas[0].id, [])).rejects.toThrow(
      "Informe ao menos uma nova parcela",
    );
  });

  test("com baixa pendente é recusado, dizendo qual é a baixa", async () => {
    const original = (await criarTituloVencido(1000)).parcelas[0];
    await registrarBaixa(fixture.sessaoAdmin, original.id, {
      data: new Date("2026-10-14T00:00:00Z"),
      valorPago: 300,
      valorJuros: 0,
      valorMulta: 0,
      valorDesconto: 0,
      contaBancariaId: fixture.contaBancariaId,
    });

    const tentativa = renegociarParcela(fixture.sessao, original.id, [
      { dataVencimento: new Date("2099-01-01"), valorOriginal: 1000 },
    ]);

    await expect(tentativa).rejects.toThrow(BaixaPendenteError);
    await expect(tentativa).rejects.toThrow("antes de renegociar a parcela.");
    expect((await prisma.parcela.findUniqueOrThrow({ where: { id: original.id } })).status).not.toBe("RENEGOCIADO");
    expect(await prisma.parcela.count({ where: { parcelaOrigemId: original.id } })).toBe(0);
  });

  test.each([
    ["PAGO", "paga"],
    ["CANCELADO", "cancelada"],
    ["RENEGOCIADO", "renegociada"],
  ] as const)("parcela %s não é renegociada", async (status, rotulo) => {
    const original = (await criarTituloVencido(1000)).parcelas[0];
    await prisma.parcela.update({ where: { id: original.id }, data: { status } });

    await expect(
      renegociarParcela(fixture.sessao, original.id, [{ dataVencimento: new Date("2099-01-01"), valorOriginal: 1000 }]),
    ).rejects.toThrow(`Esta parcela está ${rotulo} e não pode ser renegociada`);
    expect(await prisma.parcela.count({ where: { parcelaOrigemId: original.id } })).toBe(0);
  });

  test.each(["EM_ABERTO", "A_VENCER", "PARCIALMENTE_PAGO"] as const)("parcela %s em aberto é renegociada", async (status) => {
    const original = (await criarTituloVencido(1000)).parcelas[0];
    await prisma.parcela.update({ where: { id: original.id }, data: { status } });

    const novas = await renegociarParcela(fixture.sessao, original.id, [
      { dataVencimento: new Date("2099-01-01"), valorOriginal: 1000 },
    ]);

    expect(novas).toHaveLength(1);
    expect((await prisma.parcela.findUniqueOrThrow({ where: { id: original.id } })).status).toBe("RENEGOCIADO");
  });
});
