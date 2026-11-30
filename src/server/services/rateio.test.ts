import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { prisma } from "@/server/db/client";
import { criarFixtureFinanceiro, limparFixtureFinanceiro, type FixtureFinanceiro } from "./financeiroTestFixtures";
import { rateioVazio } from "@/lib/financeiro/rateio";
import {
  ErroRateio,
  gravarRateioDoLancamento,
  gravarRateioDoTitulo,
  rateioDasLinhas,
  SELECT_RATEIO,
  textosDoRateio,
  validarRateio,
} from "./rateio";

describe("rateio no servidor", () => {
  let fixture: FixtureFinanceiro;
  let centroA: string;
  let centroB: string;
  let centroInativo: string;
  let centroOutraFilial: string;
  let outraFixture: FixtureFinanceiro;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("RATSRV", "FINANCEIRO");
    outraFixture = await criarFixtureFinanceiro("RATSRV2", "FINANCEIRO");
    const criar = (filialId: string, nome: string, codigo: string, ativo = true) =>
      prisma.centroCusto.create({ data: { filialId, nome, codigo, ativo } });
    centroA = (await criar(fixture.filialId, "Lavoura", "LAV")).id;
    centroB = (await criar(fixture.filialId, "Pomar", "POM")).id;
    centroInativo = (await criar(fixture.filialId, "Antigo", "ANT", false)).id;
    centroOutraFilial = (await criar(outraFixture.filialId, "Alheio", "ALH")).id;
  });

  afterAll(async () => {
    await limparFixtureFinanceiro(outraFixture);
    await limparFixtureFinanceiro(fixture);
  });

  const comCentros = (linhas: { id: string; percentual: number }[]) => ({ ...rateioVazio(), CENTRO_CUSTO: linhas });

  test("soma diferente de 100 é recusada com o campo", async () => {
    const erro = await validarRateio(
      fixture.filialId,
      comCentros([
        { id: centroA, percentual: 50 },
        { id: centroB, percentual: 30 },
      ]),
    ).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroRateio);
    expect(erro.message).toBe("Centro de custo: a soma dá 80,00%; precisa dar 100,00%");
    expect(erro.campos).toEqual(["rateioCentroCusto"]);
  });

  test("id repetido é recusado", async () => {
    await expect(
      validarRateio(
        fixture.filialId,
        comCentros([
          { id: centroA, percentual: 50 },
          { id: centroA, percentual: 50 },
        ]),
      ),
    ).rejects.toThrow("Centro de custo: o mesmo valor aparece duas vezes");
  });

  test("centro de outra filial é recusado", async () => {
    const erro = await validarRateio(fixture.filialId, comCentros([{ id: centroOutraFilial, percentual: 100 }])).catch(
      (e) => e,
    );
    expect(erro).toBeInstanceOf(ErroRateio);
    expect(erro.message).toBe("Centro de custo não pertence à filial ativa");
    expect(erro.campos).toEqual(["rateioCentroCusto"]);
  });

  test("inativo novo é recusado; o que já estava gravado passa mesmo com outro percentual", async () => {
    const novo = comCentros([
      { id: centroA, percentual: 60 },
      { id: centroInativo, percentual: 40 },
    ]);
    await expect(validarRateio(fixture.filialId, novo)).rejects.toThrow(
      "Centro de custo inativo: escolha outra ou reative o cadastro",
    );
    await expect(
      validarRateio(fixture.filialId, novo, {
        atual: { CENTRO_CUSTO: [{ id: centroInativo, percentual: 100 }] },
      }),
    ).resolves.toBeUndefined();
  });

  test("rateio vazio e rateio válido passam", async () => {
    await expect(validarRateio(fixture.filialId, rateioVazio())).resolves.toBeUndefined();
    await expect(
      validarRateio(
        fixture.filialId,
        comCentros([
          { id: centroA, percentual: 33.33 },
          { id: centroB, percentual: 66.67 },
        ]),
      ),
    ).resolves.toBeUndefined();
  });

  test("gravarRateioDoTitulo substitui o rateio anterior", async () => {
    const titulo = await prisma.titulo.create({
      data: {
        filialId: fixture.filialId,
        tipo: "PAGAR",
        fornecedorId: fixture.fornecedorId,
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        documento: "RAT-1",
        dataEmissao: new Date("2026-01-10T00:00:00Z"),
        dataCompetencia: new Date("2026-01-10T00:00:00Z"),
      },
    });
    await gravarRateioDoTitulo(
      prisma,
      titulo.id,
      comCentros([
        { id: centroA, percentual: 50 },
        { id: centroB, percentual: 50 },
      ]),
    );
    await gravarRateioDoTitulo(prisma, titulo.id, comCentros([{ id: centroB, percentual: 100 }]));
    const linhas = await prisma.rateioTitulo.findMany({ where: { tituloId: titulo.id }, select: SELECT_RATEIO });
    expect(linhas).toHaveLength(1);
    const rateio = rateioDasLinhas(linhas);
    expect(rateio.CENTRO_CUSTO).toEqual([{ id: centroB, percentual: 100 }]);
    expect(rateio.SAFRA).toEqual([]);

    const textos = await textosDoRateio(prisma, comCentros([{ id: centroB, percentual: 100 }]));
    expect(textos).toEqual({ rateioCentroCusto: "Pomar", rateioCentroLucro: "", rateioSafra: "", rateioProjeto: "" });
  });

  test("gravarRateioDoLancamento substitui o rateio anterior", async () => {
    const lanc = await prisma.lancamentoBancario.create({
      data: {
        filialId: fixture.filialId,
        contaBancariaId: fixture.contaBancariaId,
        data: new Date("2026-01-10T00:00:00Z"),
        tipo: "SAIDA",
        valor: 10,
        origem: "MANUAL",
        usuarioId: fixture.usuarioId,
        descricao: "Teste rateio",
      },
    });
    await gravarRateioDoLancamento(prisma, lanc.id, comCentros([{ id: centroA, percentual: 100 }]));
    await gravarRateioDoLancamento(
      prisma,
      lanc.id,
      comCentros([
        { id: centroA, percentual: 25 },
        { id: centroB, percentual: 75 },
      ]),
    );
    const linhas = await prisma.rateioLancamento.findMany({ where: { lancamentoId: lanc.id }, select: SELECT_RATEIO });
    expect(rateioDasLinhas(linhas).CENTRO_CUSTO).toHaveLength(2);
    expect(rateioDasLinhas(linhas).CENTRO_CUSTO.map((l) => l.percentual).sort((a, b) => a - b)).toEqual([25, 75]);
  });
});
