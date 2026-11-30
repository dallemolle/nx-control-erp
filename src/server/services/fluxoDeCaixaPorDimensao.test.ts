import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { rateioUnico } from "@/lib/financeiro/rateio";
import { prisma } from "@/server/db/client";
import { criarFixtureFinanceiro, limparFixtureFinanceiro, type FixtureFinanceiro } from "./financeiroTestFixtures";
import { atualizarTitulo, criarTitulo } from "./titulo";
import { registrarBaixa, aprovarBaixa } from "./baixa";
import {
  buscarRealizadoPorDimensao,
  buscarProjetadoPorDimensao,
  buscarRealizadoPorDimensaoNoPeriodo,
  buscarProjetadoPorDimensaoNoPeriodo,
  buscarRealizadoPorSafras,
  buscarProjetadoPorSafras,
  listarValoresDimensao,
  listarFluxoDeCaixaPorDimensao,
} from "./fluxoDeCaixaPorDimensao";

const COLUNA = {
  CENTRO_CUSTO: "centroCustoId",
  CENTRO_LUCRO: "centroLucroId",
  SAFRA: "safraId",
  PROJETO: "projetoId",
} as const;

/** Rateio próprio de um lançamento manual (nested create): `[id, percentual]`; só um id = 100%. */
function rat(dimensao: keyof typeof COLUNA, id: string, percentual = 100) {
  return { create: [{ dimensao, [COLUNA[dimensao]]: id, percentual }] };
}

function ratVarios(dimensao: keyof typeof COLUNA, partes: [string, number][]) {
  return { create: partes.map(([id, percentual]) => ({ dimensao, [COLUNA[dimensao]]: id, percentual })) };
}

describe("fluxoDeCaixaPorDimensao", () => {
  let fixture: FixtureFinanceiro;
  let centroCustoAtivoId: string;
  let centroCustoInativoId: string;
  let centroCustoFilhoId: string;
  let centroLucroAtivoId: string;
  let safraAtivaId: string;
  let projetoAtivoId: string;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("FCD", "FINANCEIRO");

    const centroCustoAtivo = await prisma.centroCusto.create({
      data: { filialId: fixture.filialId, nome: "Ativo", codigo: "ATV" },
    });
    centroCustoAtivoId = centroCustoAtivo.id;

    const centroCustoInativo = await prisma.centroCusto.create({
      data: { filialId: fixture.filialId, nome: "Inativo", codigo: "INA", ativo: false },
    });
    centroCustoInativoId = centroCustoInativo.id;

    const centroCustoFilho = await prisma.centroCusto.create({
      data: { filialId: fixture.filialId, nome: "Filho", codigo: "FLH", parentId: centroCustoAtivoId },
    });
    centroCustoFilhoId = centroCustoFilho.id;

    const centroLucroAtivo = await prisma.centroLucro.create({
      data: { filialId: fixture.filialId, nome: "Lucro Ativo", codigo: "LCR" },
    });
    centroLucroAtivoId = centroLucroAtivo.id;

    const safraAtiva = await prisma.safra.create({
      data: {
        filialId: fixture.filialId,
        nome: "Safra Ativa",
        dataInicio: new Date("2026-01-01T00:00:00Z"),
        dataFim: new Date("2026-12-31T00:00:00Z"),
      },
    });
    safraAtivaId = safraAtiva.id;

    const projetoAtivo = await prisma.projeto.create({
      data: { filialId: fixture.filialId, nome: "Projeto Pivô", codigo: "PIV" },
    });
    projetoAtivoId = projetoAtivo.id;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { filialId: fixture.filialId } });
    await limparFixtureFinanceiro(fixture);
    await prisma.$disconnect();
  });

  describe("buscarRealizadoPorDimensao", () => {
    test("soma pelo campo direto quando presente", async () => {
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2026-04-10T00:00:00Z"),
          tipo: "SAIDA",
          valor: 200,
          descricao: "Direto",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
          rateios: rat("CENTRO_CUSTO", centroCustoAtivoId),
        },
      });

      const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 4);
      expect(totais.get(centroCustoAtivoId)?.saidas).toBe(200);
    });

    test("usa o fallback via baixa quando o campo direto está nulo (dado histórico)", async () => {
      const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
        contraparteId: fixture.fornecedorId,
        documento: `FCD-FALLBACK-${Date.now()}`,
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: rateioUnico(centroCustoAtivoId),
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        contaBancariaId: fixture.contaBancariaId,
        formaPagamento: "",
        parcelas: [{ numero: 1, dataVencimento: new Date("2026-05-01T00:00:00Z"), valorOriginal: 400 }],
      });
      const parcela = titulo.parcelas[0];

      const baixa = await registrarBaixa(fixture.sessao, parcela.id, {
        data: new Date("2026-05-05T00:00:00Z"),
        valorPago: 400,
        valorJuros: 0,
        valorMulta: 0,
        valorDesconto: 0,
        contaBancariaId: fixture.contaBancariaId,
      });
      await aprovarBaixa(fixture.sessaoAdmin, baixa.id);

      // Simula dado histórico anterior a esta correção: apaga o campo direto
      // que aprovarBaixa já copiou (Task 3), deixando só o vínculo via baixaId.
      // Também concilia o lançamento — aprovarBaixa não marca `conciliado`
      // (isso só acontece no fluxo de conciliação bancária, fora do escopo
      // desta task), e o realizado só considera lançamentos conciliados.
      await prisma.lancamentoBancario.updateMany({
        where: { baixaId: baixa.id },
        data: { conciliado: true },
      });

      const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 5);
      expect(totais.get(centroCustoAtivoId)?.saidas).toBe(400);
    });

    test("sem campo direto e sem baixa cai na chave null (Não classificado)", async () => {
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2026-06-10T00:00:00Z"),
          tipo: "ENTRADA",
          valor: 90,
          descricao: "Sem dimensão",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
        },
      });

      const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 6);
      expect(totais.get(null)?.entradas).toBe(90);
    });

    test("transferência entre contas não entra em nenhuma dimensão, nem em Não classificado", async () => {
      for (const [tipo, valor] of [["SAIDA", 5000], ["ENTRADA", 3000]] as const) {
        await prisma.lancamentoBancario.create({
          data: {
            filialId: fixture.filialId,
            contaBancariaId: fixture.contaBancariaId,
            data: new Date("2029-02-10T00:00:00Z"),
            tipo,
            valor,
            descricao: "Perna de transferência",
            origem: "TRANSFERENCIA",
            usuarioId: fixture.usuarioId,
            conciliado: true,
          },
        });
      }

      const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2029, 2);
      expect(totais.get(null)?.entradas ?? 0).toBe(0);
      expect(totais.get(null)?.saidas ?? 0).toBe(0);
    });

    test("escopo de filial — lançamento de outra filial não vaza", async () => {
      const outraFixture = await criarFixtureFinanceiro("FCD2", "FINANCEIRO");
      try {
        const outroCentro = await prisma.centroCusto.create({
          data: { filialId: outraFixture.filialId, nome: "Outro", codigo: "OUT" },
        });
        await prisma.lancamentoBancario.create({
          data: {
            filialId: outraFixture.filialId,
            contaBancariaId: outraFixture.contaBancariaId,
            data: new Date("2026-04-10T00:00:00Z"),
            tipo: "SAIDA",
            valor: 999,
            descricao: "Outra filial",
            origem: "MANUAL",
            usuarioId: outraFixture.usuarioId,
            conciliado: true,
            rateios: rat("CENTRO_CUSTO", outroCentro.id),
          },
        });

        const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 4);
        expect(totais.get(outroCentro.id)).toBeUndefined();
      } finally {
        await limparFixtureFinanceiro(outraFixture);
      }
    });

    test("CENTRO_LUCRO usa centroLucroId — não aparece em CENTRO_CUSTO nem SAFRA (pega mapeamento trocado)", async () => {
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2026-10-10T00:00:00Z"),
          tipo: "SAIDA",
          valor: 150,
          descricao: "Centro de lucro",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
          rateios: rat("CENTRO_LUCRO", centroLucroAtivoId),
        },
      });

      const porCentroLucro = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_LUCRO", 2026, 10);
      expect(porCentroLucro.get(centroLucroAtivoId)?.saidas).toBe(150);

      const porCentroCusto = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 10);
      expect(porCentroCusto.get(centroLucroAtivoId)).toBeUndefined();

      const porSafra = await buscarRealizadoPorDimensao(fixture.filialId, "SAFRA", 2026, 10);
      expect(porSafra.get(centroLucroAtivoId)).toBeUndefined();
    });

    test("SAFRA usa safraId — não aparece em CENTRO_CUSTO nem CENTRO_LUCRO (pega mapeamento trocado)", async () => {
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2026-11-10T00:00:00Z"),
          tipo: "ENTRADA",
          valor: 250,
          descricao: "Safra",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
          rateios: rat("SAFRA", safraAtivaId),
        },
      });

      const porSafra = await buscarRealizadoPorDimensao(fixture.filialId, "SAFRA", 2026, 11);
      expect(porSafra.get(safraAtivaId)?.entradas).toBe(250);

      const porCentroCusto = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 11);
      expect(porCentroCusto.get(safraAtivaId)).toBeUndefined();

      const porCentroLucro = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_LUCRO", 2026, 11);
      expect(porCentroLucro.get(safraAtivaId)).toBeUndefined();
    });

    test("PROJETO usa projetoId — não aparece em SAFRA (pega mapeamento trocado)", async () => {
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2028-03-10T00:00:00Z"),
          tipo: "SAIDA",
          valor: 75,
          descricao: "Projeto",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
          rateios: rat("PROJETO", projetoAtivoId),
        },
      });

      const porProjeto = await buscarRealizadoPorDimensao(fixture.filialId, "PROJETO", 2028, 3);
      expect(porProjeto.get(projetoAtivoId)?.saidas).toBe(75);

      const porSafra = await buscarRealizadoPorDimensao(fixture.filialId, "SAFRA", 2028, 3);
      expect(porSafra.get(projetoAtivoId)).toBeUndefined();

      const linhas = await listarFluxoDeCaixaPorDimensao(fixture.sessao, "PROJETO", 2028, 3);
      expect(linhas.find((l) => l.dimensaoId === projetoAtivoId)?.dimensaoNome).toBe("Projeto Pivô");
    });

    describe("buscarRealizadoPorDimensaoNoPeriodo", () => {
      test("soma lançamentos de vários meses dentro do intervalo informado", async () => {
        await prisma.lancamentoBancario.create({
          data: {
            filialId: fixture.filialId,
            contaBancariaId: fixture.contaBancariaId,
            data: new Date("2027-02-15T00:00:00Z"),
            tipo: "SAIDA",
            valor: 100,
            descricao: "Fevereiro",
            origem: "MANUAL",
            usuarioId: fixture.usuarioId,
            conciliado: true,
            rateios: rat("CENTRO_CUSTO", centroCustoAtivoId),
          },
        });
        await prisma.lancamentoBancario.create({
          data: {
            filialId: fixture.filialId,
            contaBancariaId: fixture.contaBancariaId,
            data: new Date("2027-05-10T00:00:00Z"),
            tipo: "SAIDA",
            valor: 50,
            descricao: "Maio",
            origem: "MANUAL",
            usuarioId: fixture.usuarioId,
            conciliado: true,
            rateios: rat("CENTRO_CUSTO", centroCustoAtivoId),
          },
        });

        const totais = await buscarRealizadoPorDimensaoNoPeriodo(
          fixture.filialId,
          "CENTRO_CUSTO",
          new Date("2027-01-01T00:00:00Z"),
          new Date("2027-06-30T23:59:59Z"),
        );
        expect(totais.get(centroCustoAtivoId)?.saidas).toBe(150);
      });

      test("exclui lançamento fora do intervalo, mesmo que dentro do mesmo ano", async () => {
        await prisma.lancamentoBancario.create({
          data: {
            filialId: fixture.filialId,
            contaBancariaId: fixture.contaBancariaId,
            data: new Date("2027-09-01T00:00:00Z"),
            tipo: "SAIDA",
            valor: 999,
            descricao: "Fora do intervalo",
            origem: "MANUAL",
            usuarioId: fixture.usuarioId,
            conciliado: true,
            rateios: rat("CENTRO_CUSTO", centroCustoAtivoId),
          },
        });

        const totais = await buscarRealizadoPorDimensaoNoPeriodo(
          fixture.filialId,
          "CENTRO_CUSTO",
          new Date("2027-01-01T00:00:00Z"),
          new Date("2027-06-30T23:59:59Z"),
        );
        expect(totais.get(centroCustoAtivoId)?.saidas).toBe(150);
      });

      test("buscarRealizadoPorDimensao(ano, mes) continua produzindo o mesmo resultado que antes da refatoração", async () => {
        const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2027, 2);
        expect(totais.get(centroCustoAtivoId)?.saidas).toBe(100);
      });
    });
  });

  describe("buscarProjetadoPorDimensao", () => {
    test("só considera parcelas em aberto dentro do mês, separadas por tipo", async () => {
      await criarTitulo(fixture.sessao, "PAGAR", {
        contraparteId: fixture.fornecedorId,
        documento: `FCD-PROJ-PAG-${Date.now()}`,
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: rateioUnico(centroCustoAtivoId),
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        contaBancariaId: fixture.contaBancariaId,
        formaPagamento: "",
        parcelas: [{ numero: 1, dataVencimento: new Date("2026-08-15T00:00:00Z"), valorOriginal: 500 }],
      });
      await criarTitulo(fixture.sessao, "RECEBER", {
        contraparteId: fixture.clienteId,
        documento: `FCD-PROJ-REC-${Date.now()}`,
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: rateioUnico(centroCustoAtivoId),
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        contaBancariaId: fixture.contaBancariaId,
        formaPagamento: "",
        parcelas: [{ numero: 1, dataVencimento: new Date("2026-08-20T00:00:00Z"), valorOriginal: 700 }],
      });

      const totais = await buscarProjetadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 8);
      expect(totais.get(centroCustoAtivoId)?.saidas).toBeGreaterThanOrEqual(500);
      expect(totais.get(centroCustoAtivoId)?.entradas).toBeGreaterThanOrEqual(700);

      const totaisMesErrado = await buscarProjetadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 9);
      expect(totaisMesErrado.get(centroCustoAtivoId)).toBeUndefined();
    });

    test("escopo de filial — parcela em aberto de outra filial não vaza", async () => {
      const outraFixture = await criarFixtureFinanceiro("FCD3", "FINANCEIRO");
      try {
        const outroCentro = await prisma.centroCusto.create({
          data: { filialId: outraFixture.filialId, nome: "Outro", codigo: "OUT" },
        });

        await criarTitulo(outraFixture.sessao, "PAGAR", {
          contraparteId: outraFixture.fornecedorId,
          documento: `FCD3-PROJ-PAG-${Date.now()}`,
          dataEmissao: new Date(),
          dataCompetencia: new Date(),
          categoriaFinanceiraId: outraFixture.categoriaFinanceiraId,
          rateioCentroCusto: rateioUnico(outroCentro.id),
          rateioCentroLucro: [],
          rateioSafra: [],
          rateioProjeto: [],
          contaBancariaId: outraFixture.contaBancariaId,
          formaPagamento: "",
          parcelas: [{ numero: 1, dataVencimento: new Date("2026-08-15T00:00:00Z"), valorOriginal: 999 }],
        });

        const totais = await buscarProjetadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2026, 8);
        expect(totais.get(outroCentro.id)).toBeUndefined();
      } finally {
        await limparFixtureFinanceiro(outraFixture);
      }
    });

    describe("buscarProjetadoPorDimensaoNoPeriodo", () => {
      test("soma parcelas em aberto de vários meses dentro do intervalo informado", async () => {
        await criarTitulo(fixture.sessao, "RECEBER", {
          contraparteId: fixture.clienteId,
          documento: `FCD-PERIODO-${Date.now()}`,
          dataEmissao: new Date(),
          dataCompetencia: new Date(),
          categoriaFinanceiraId: fixture.categoriaFinanceiraId,
          rateioCentroCusto: rateioUnico(centroCustoAtivoId),
          rateioCentroLucro: [],
          rateioSafra: [],
          rateioProjeto: [],
          contaBancariaId: fixture.contaBancariaId,
          formaPagamento: "",
          parcelas: [{ numero: 1, dataVencimento: new Date("2027-03-20T00:00:00Z"), valorOriginal: 300 }],
        });

        const totais = await buscarProjetadoPorDimensaoNoPeriodo(
          fixture.filialId,
          "CENTRO_CUSTO",
          new Date("2027-01-01T00:00:00Z"),
          new Date("2027-06-30T23:59:59Z"),
        );
        expect(totais.get(centroCustoAtivoId)?.entradas).toBeGreaterThanOrEqual(300);

        const totaisForaDoIntervalo = await buscarProjetadoPorDimensaoNoPeriodo(
          fixture.filialId,
          "CENTRO_CUSTO",
          new Date("2027-07-01T00:00:00Z"),
          new Date("2027-12-31T23:59:59Z"),
        );
        expect(totaisForaDoIntervalo.get(centroCustoAtivoId)).toBeUndefined();
      });
    });
  });

  describe("buscarRealizadoPorSafras / buscarProjetadoPorSafras (sem corte de data)", () => {
    // Cada teste cria a própria safra, com período mar–jun/2026, para não somar com os outros.
    async function criarSafra(nome: string) {
      const safra = await prisma.safra.create({
        data: {
          filialId: fixture.filialId,
          nome: `${nome} ${Date.now()}`,
          dataInicio: new Date("2026-03-01T00:00:00Z"),
          dataFim: new Date("2026-06-30T00:00:00Z"),
        },
      });
      return safra.id;
    }

    function lancamento(safraId: string | null, data: string, tipo: "ENTRADA" | "SAIDA", valor: number, conciliado = true) {
      return prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date(data),
          tipo,
          valor,
          descricao: "Lançamento de safra",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado,
          rateios: safraId ? rat("SAFRA", safraId) : undefined,
        },
      });
    }

    function tituloDaSafra(safraId: string, tipo: "PAGAR" | "RECEBER", parcelas: { dataVencimento: Date; valorOriginal: number }[]) {
      return criarTitulo(fixture.sessao, tipo, {
        contraparteId: tipo === "PAGAR" ? fixture.fornecedorId : fixture.clienteId,
        documento: `FCD-SAFRA-${Date.now()}-${Math.random()}`,
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: [],
        rateioCentroLucro: [],
        rateioSafra: rateioUnico(safraId),
        rateioProjeto: [],
        contaBancariaId: fixture.contaBancariaId,
        formaPagamento: "",
        parcelas: parcelas.map((p, i) => ({ numero: i + 1, ...p })),
      });
    }

    test("realizado soma lançamentos da safra antes do início e depois do fim; ignora outra safra e não conciliado", async () => {
      const safraId = await criarSafra("Sem corte");
      const outraSafraId = await criarSafra("Outra");
      await lancamento(safraId, "2025-12-10T00:00:00Z", "SAIDA", 100);
      await lancamento(safraId, "2026-09-10T00:00:00Z", "ENTRADA", 250);
      await lancamento(safraId, "2026-04-01T00:00:00Z", "SAIDA", 777, false);
      await lancamento(outraSafraId, "2026-04-01T00:00:00Z", "SAIDA", 999);

      const totais = await buscarRealizadoPorSafras(fixture.filialId, [safraId]);
      expect(totais.get(safraId)).toEqual({ entradas: 250, saidas: 100 });
      expect(totais.has(outraSafraId)).toBe(false);
    });

    test("realizado usa o título da baixa quando o lançamento não tem safra, fora do período", async () => {
      const safraId = await criarSafra("Fallback");
      const titulo = await tituloDaSafra(safraId, "PAGAR", [
        { dataVencimento: new Date("2027-02-01T00:00:00Z"), valorOriginal: 400 },
      ]);
      const baixa = await registrarBaixa(fixture.sessao, titulo.parcelas[0].id, {
        data: new Date("2027-02-05T00:00:00Z"),
        valorPago: 400,
        valorJuros: 0,
        valorMulta: 0,
        valorDesconto: 0,
        contaBancariaId: fixture.contaBancariaId,
      });
      await aprovarBaixa(fixture.sessaoAdmin, baixa.id);
      // Simula dado histórico: sem a safra direta no lançamento, só o vínculo via baixa.
      await prisma.lancamentoBancario.updateMany({
        where: { baixaId: baixa.id },
        data: { conciliado: true },
      });

      const totais = await buscarRealizadoPorSafras(fixture.filialId, [safraId]);
      expect(totais.get(safraId)?.saidas).toBe(400);
    });

    test("projetado soma parcelas em aberto vencidas antes do início e vencendo depois do fim; ignora paga", async () => {
      const safraId = await criarSafra("Projetado");
      const titulo = await tituloDaSafra(safraId, "PAGAR", [
        { dataVencimento: new Date("2027-08-01T00:00:00Z"), valorOriginal: 300 },
        { dataVencimento: new Date("2025-01-10T00:00:00Z"), valorOriginal: 200 },
        { dataVencimento: new Date("2026-04-10T00:00:00Z"), valorOriginal: 50 },
      ]);
      const paga = titulo.parcelas.find((p) => Number(p.valorOriginal) === 50)!;
      const baixa = await registrarBaixa(fixture.sessao, paga.id, {
        data: new Date("2026-04-10T00:00:00Z"),
        valorPago: 50,
        valorJuros: 0,
        valorMulta: 0,
        valorDesconto: 0,
        contaBancariaId: fixture.contaBancariaId,
      });
      await aprovarBaixa(fixture.sessaoAdmin, baixa.id);

      const totais = await buscarProjetadoPorSafras(fixture.filialId, [safraId]);
      expect(totais.get(safraId)).toEqual({ entradas: 0, saidas: 500 });
    });

    test("realizado das safras: título S1 60% / S2 40% — S1 recebe 60%, S2 (fora da lista) não aparece", async () => {
      const s1 = await criarSafra("Rateio S1");
      const s2 = await criarSafra("Rateio S2");
      const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
        contraparteId: fixture.fornecedorId,
        documento: `FCD-RAT-SAFRA-${Date.now()}`,
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: [],
        rateioCentroLucro: [],
        rateioSafra: [
          { id: s1, percentual: 60 },
          { id: s2, percentual: 40 },
        ],
        rateioProjeto: [],
        contaBancariaId: fixture.contaBancariaId,
        formaPagamento: "",
        parcelas: [{ numero: 1, dataVencimento: new Date("2027-03-01T00:00:00Z"), valorOriginal: 1000 }],
      });
      const projetado = await buscarProjetadoPorSafras(fixture.filialId, [s1]);
      expect(projetado.get(s1)).toEqual({ entradas: 0, saidas: 600 });
      expect(projetado.has(s2)).toBe(false);
      expect(projetado.has(null)).toBe(false);

      const baixa = await registrarBaixa(fixture.sessao, titulo.parcelas[0].id, {
        data: new Date("2027-03-05T00:00:00Z"),
        valorPago: 1000,
        valorJuros: 0,
        valorMulta: 0,
        valorDesconto: 0,
        contaBancariaId: fixture.contaBancariaId,
      });
      await aprovarBaixa(fixture.sessaoAdmin, baixa.id);
      await prisma.lancamentoBancario.updateMany({ where: { baixaId: baixa.id }, data: { conciliado: true } });

      const realizado = await buscarRealizadoPorSafras(fixture.filialId, [s1]);
      expect(realizado.get(s1)).toEqual({ entradas: 0, saidas: 600 });
      expect(realizado.has(s2)).toBe(false);
      expect(realizado.has(null)).toBe(false);
    });

    test("lista de safras vazia devolve mapa vazio", async () => {
      expect((await buscarRealizadoPorSafras(fixture.filialId, [])).size).toBe(0);
      expect((await buscarProjetadoPorSafras(fixture.filialId, [])).size).toBe(0);
    });
  });

  describe("rateio por dimensão", () => {
    function tituloCom(centros: [string, number][], vencimento: string, valor: number, documento: string) {
      return criarTitulo(fixture.sessao, "PAGAR", {
        contraparteId: fixture.fornecedorId,
        documento: `${documento}-${Date.now()}`,
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: centros.map(([id, percentual]) => ({ id, percentual })),
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        contaBancariaId: fixture.contaBancariaId,
        formaPagamento: "",
        parcelas: [{ numero: 1, dataVencimento: new Date(vencimento), valorOriginal: valor }],
      });
    }

    async function baixarAprovando(parcelaId: string, data: string, valor: number) {
      const baixa = await registrarBaixa(fixture.sessao, parcelaId, {
        data: new Date(data),
        valorPago: valor,
        valorJuros: 0,
        valorMulta: 0,
        valorDesconto: 0,
        contaBancariaId: fixture.contaBancariaId,
      });
      await aprovarBaixa(fixture.sessaoAdmin, baixa.id);
      await prisma.lancamentoBancario.updateMany({ where: { baixaId: baixa.id }, data: { conciliado: true } });
    }

    test("título 50/50 baixado no mês: realizado divide metade para cada centro de custo", async () => {
      const centroB = await prisma.centroCusto.create({ data: { filialId: fixture.filialId, nome: "B50", codigo: "B50" } });
      const titulo = await tituloCom(
        [[centroCustoAtivoId, 50], [centroB.id, 50]],
        "2031-02-10T00:00:00Z",
        3000,
        "FCD-RAT-5050",
      );
      await baixarAprovando(titulo.parcelas[0].id, "2031-02-12T00:00:00Z", 3000);

      const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2031, 2);
      expect(totais.get(centroCustoAtivoId)?.saidas).toBe(1500);
      expect(totais.get(centroB.id)?.saidas).toBe(1500);
      expect(totais.has(null)).toBe(false);
    });

    test("título editado para 100% depois da baixa: o realizado vai todo para o rateio novo", async () => {
      const centroB = await prisma.centroCusto.create({ data: { filialId: fixture.filialId, nome: "B-ED", codigo: "BED" } });
      const titulo = await tituloCom(
        [[centroCustoAtivoId, 50], [centroB.id, 50]],
        "2031-03-10T00:00:00Z",
        3000,
        "FCD-RAT-EDIT",
      );
      await baixarAprovando(titulo.parcelas[0].id, "2031-03-12T00:00:00Z", 3000);

      await atualizarTitulo(fixture.sessao, titulo.id, {
        contraparteId: fixture.fornecedorId,
        documento: titulo.documento,
        dataEmissao: titulo.dataEmissao,
        dataCompetencia: titulo.dataCompetencia,
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: rateioUnico(centroCustoAtivoId),
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        contaBancariaId: "",
        formaPagamento: "",
      });

      const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2031, 3);
      expect(totais.get(centroCustoAtivoId)?.saidas).toBe(3000);
      expect(totais.has(centroB.id)).toBe(false);
    });

    test("projetado de R$ 100,00 em 33,33 / 33,33 / 33,34 soma exatamente 100", async () => {
      const c2 = await prisma.centroCusto.create({ data: { filialId: fixture.filialId, nome: "T2", codigo: "T2" } });
      const c3 = await prisma.centroCusto.create({ data: { filialId: fixture.filialId, nome: "T3", codigo: "T3" } });
      await tituloCom([[centroCustoAtivoId, 33.33], [c2.id, 33.33], [c3.id, 33.34]], "2031-04-10T00:00:00Z", 100, "FCD-RAT-3");

      const totais = await buscarProjetadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2031, 4);
      expect(totais.get(centroCustoAtivoId)?.saidas).toBe(33.33);
      expect(totais.get(c2.id)?.saidas).toBe(33.33);
      expect(totais.get(c3.id)?.saidas).toBe(33.34);
    });

    test("lançamento manual com projeto 70/30: realizado por projeto 70/30", async () => {
      const outroProjeto = await prisma.projeto.create({
        data: { filialId: fixture.filialId, nome: "Projeto 30", codigo: "P30" },
      });
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2031-05-10T00:00:00Z"),
          tipo: "SAIDA",
          valor: 1000,
          descricao: "Manual rateado",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
          rateios: ratVarios("PROJETO", [[projetoAtivoId, 70], [outroProjeto.id, 30]]),
        },
      });

      const totais = await buscarRealizadoPorDimensao(fixture.filialId, "PROJETO", 2031, 5);
      expect(totais.get(projetoAtivoId)?.saidas).toBe(700);
      expect(totais.get(outroProjeto.id)?.saidas).toBe(300);
    });

    test("lançamento manual sem rateio na dimensão pedida vai para Não classificado", async () => {
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2031-06-10T00:00:00Z"),
          tipo: "SAIDA",
          valor: 120,
          descricao: "Só projeto",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
          rateios: rat("PROJETO", projetoAtivoId),
        },
      });

      const totais = await buscarRealizadoPorDimensao(fixture.filialId, "CENTRO_CUSTO", 2031, 6);
      expect(totais.get(null)?.saidas).toBe(120);
    });
  });

  describe("listarValoresDimensao", () => {
    test("retorna só centros de custo ativos da filial", async () => {
      const valores = await listarValoresDimensao(fixture.filialId, "CENTRO_CUSTO");
      const ids = valores.map((v) => v.id);
      expect(ids).toContain(centroCustoAtivoId);
      expect(ids).toContain(centroCustoFilhoId);
      expect(ids).not.toContain(centroCustoInativoId);
    });
  });

  describe("listarFluxoDeCaixaPorDimensao", () => {
    test("inclui a linha Não classificado sempre, mesmo zerada", async () => {
      const linhas = await listarFluxoDeCaixaPorDimensao(fixture.sessao, "CENTRO_LUCRO", 2030, 1);
      const naoClassificado = linhas.find((l) => l.dimensaoId === null);
      expect(naoClassificado).toBeDefined();
      expect(naoClassificado?.dimensaoNome).toBe("Não classificado");
      expect(naoClassificado?.entradasRealizadas).toBe(0);
      expect(naoClassificado?.saidasRealizadas).toBe(0);
    });

    test("centro de custo filho não soma no total do pai (sem rollup)", async () => {
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2026-07-10T00:00:00Z"),
          tipo: "SAIDA",
          valor: 60,
          descricao: "Do filho",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
          rateios: rat("CENTRO_CUSTO", centroCustoFilhoId),
        },
      });

      const linhas = await listarFluxoDeCaixaPorDimensao(fixture.sessao, "CENTRO_CUSTO", 2026, 7);
      const linhaPai = linhas.find((l) => l.dimensaoId === centroCustoAtivoId);
      const linhaFilho = linhas.find((l) => l.dimensaoId === centroCustoFilhoId);
      expect(linhaPai?.saidasRealizadas ?? 0).toBe(0);
      expect(linhaFilho?.saidasRealizadas).toBe(60);
    });

    test("traz o parentId dos centros de custo; nas outras dimensões, null", async () => {
      const linhas = await listarFluxoDeCaixaPorDimensao(fixture.sessao, "CENTRO_CUSTO", 2026, 11);
      expect(linhas.find((l) => l.dimensaoId === centroCustoFilhoId)?.parentId).toBe(centroCustoAtivoId);
      expect(linhas.find((l) => l.dimensaoId === centroCustoAtivoId)?.parentId).toBeNull();
      expect(linhas.find((l) => l.dimensaoId === null)?.parentId).toBeNull();

      const porSafra = await listarFluxoDeCaixaPorDimensao(fixture.sessao, "SAFRA", 2026, 11);
      expect(porSafra.every((l) => l.parentId === null)).toBe(true);
    });

    test("dimensão inativa mas classificada aparece em linha própria '(inativo)', não some nem vira Não classificado", async () => {
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2026-12-10T00:00:00Z"),
          tipo: "SAIDA",
          valor: 80,
          descricao: "Centro de custo desativado depois de classificado",
          origem: "MANUAL",
          usuarioId: fixture.usuarioId,
          conciliado: true,
          rateios: rat("CENTRO_CUSTO", centroCustoInativoId),
        },
      });

      const linhas = await listarFluxoDeCaixaPorDimensao(fixture.sessao, "CENTRO_CUSTO", 2026, 12);

      const linhaInativa = linhas.find((l) => l.dimensaoId === centroCustoInativoId);
      expect(linhaInativa).toBeDefined();
      expect(linhaInativa?.dimensaoNome).toBe("Inativo (inativo)");
      expect(linhaInativa?.saidasRealizadas).toBe(80);

      const naoClassificado = linhas.find((l) => l.dimensaoId === null);
      expect(naoClassificado?.saidasRealizadas ?? 0).toBe(0);
    });
  });
});
