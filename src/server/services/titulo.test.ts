import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { rateioUnico } from "@/lib/financeiro/rateio";
import { prisma } from "@/server/db/client";
import { FilialSomenteLeituraError, PermissionError } from "@/server/auth/permissions";
import { SEM_VALOR } from "@/lib/schemas/enums";
import { criarFixtureFinanceiro, limparFixtureFinanceiro, type FixtureFinanceiro } from "./financeiroTestFixtures";
import { criarTitulo, criarTituloInterno, atualizarTitulo, listarTitulos, alterarVencimentoParcela, cancelarParcela, parcelaBateFiltroDeParcela } from "./titulo";
import { renegociarParcela } from "./renegociacao";
import { registrarBaixa, BaixaPendenteError } from "./baixa";
import { formatarMoeda } from "@/lib/formatacao";
import { tituloHeaderSchema, tituloSchema } from "@/lib/schemas/titulo";

describe("parcelaBateFiltroDeParcela (pura)", () => {
  test("sem filtro nenhum, sempre bate", () => {
    expect(
      parcelaBateFiltroDeParcela({ status: "VENCIDO", dataVencimento: new Date("2026-01-01") }, {}),
    ).toBe(true);
  });

  test("filtra só por status", () => {
    const parcela = { status: "VENCIDO" as const, dataVencimento: new Date("2026-01-01") };
    expect(parcelaBateFiltroDeParcela(parcela, { status: "PAGO" })).toBe(false);
    expect(parcelaBateFiltroDeParcela(parcela, { status: "VENCIDO" })).toBe(true);
  });

  test("filtra só por período (inclusivo nas duas pontas)", () => {
    const parcela = { status: "VENCIDO" as const, dataVencimento: new Date("2026-06-15") };
    expect(parcelaBateFiltroDeParcela(parcela, { vencimentoDe: new Date("2026-06-15") })).toBe(true);
    expect(parcelaBateFiltroDeParcela(parcela, { vencimentoDe: new Date("2026-06-16") })).toBe(false);
    expect(parcelaBateFiltroDeParcela(parcela, { vencimentoAte: new Date("2026-06-15") })).toBe(true);
    expect(parcelaBateFiltroDeParcela(parcela, { vencimentoAte: new Date("2026-06-14") })).toBe(false);
  });

  test("status e período juntos exigem que a mesma parcela bata os dois", () => {
    const parcela = { status: "VENCIDO" as const, dataVencimento: new Date("2026-06-15") };
    expect(
      parcelaBateFiltroDeParcela(parcela, {
        status: "VENCIDO",
        vencimentoDe: new Date("2026-06-01"),
        vencimentoAte: new Date("2026-06-30"),
      }),
    ).toBe(true);
    expect(
      parcelaBateFiltroDeParcela(parcela, {
        status: "PAGO",
        vencimentoDe: new Date("2026-06-01"),
        vencimentoAte: new Date("2026-06-30"),
      }),
    ).toBe(false);
  });
});

describe("titulo (filial-scoped)", () => {
  let fixture: FixtureFinanceiro;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("TIT");
  });

  afterAll(async () => {
    await limparFixtureFinanceiro(fixture);
    await prisma.$disconnect();
  });

  test("cria um titulo PAGAR com uma parcela", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-100",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: fixture.contaBancariaId,
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 1000 }],
    });

    expect(titulo.fornecedorId).toBe(fixture.fornecedorId);
    expect(titulo.clienteId).toBeNull();
    expect(titulo.parcelas).toHaveLength(1);
  });

  test("cria um titulo RECEBER vinculado a cliente, não a fornecedor", async () => {
    const titulo = await criarTitulo(fixture.sessao, "RECEBER", {
      contraparteId: fixture.clienteId,
      documento: "NF-200",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 800 }],
    });

    expect(titulo.clienteId).toBe(fixture.clienteId);
    expect(titulo.fornecedorId).toBeNull();
  });

  test("bloqueia criação quando a filial está em modo somente leitura", async () => {
    await expect(
      criarTitulo(fixture.sessaoSomenteLeitura, "PAGAR", {
        contraparteId: fixture.fornecedorId,
        documento: "NF-BLOQUEADO",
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
      }),
    ).rejects.toThrow(FilialSomenteLeituraError);
  });

  test("atualiza os dados de cabeçalho sem alterar as parcelas", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-EDITAR",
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

    const atualizado = await atualizarTitulo(fixture.sessao, titulo.id, {
      contraparteId: fixture.fornecedorId,
      documento: "NF-EDITADA",
      dataEmissao: titulo.dataEmissao,
      dataCompetencia: titulo.dataCompetencia,
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
    });

    expect(atualizado.documento).toBe("NF-EDITADA");
  });

  test("altera vencimento de parcela e recalcula status", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-VENC",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date("2020-01-01"), valorOriginal: 100 }],
    });

    await alterarVencimentoParcela(fixture.sessao, titulo.parcelas[0].id, new Date("2099-01-01"));

    const parcela = await prisma.parcela.findUniqueOrThrow({ where: { id: titulo.parcelas[0].id } });
    // getUTCFullYear (não getFullYear): "2099-01-01" é parseado como meia-noite UTC;
    // em fusos horários negativos (ex.: America/Sao_Paulo) getFullYear() local retornaria 2098.
    expect(parcela.dataVencimento.getUTCFullYear()).toBe(2099);
    expect(parcela.status).not.toBe("VENCIDO");
  });

  test("cancela uma parcela", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-CANCELAR",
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

    const cancelada = await cancelarParcela(fixture.sessao, titulo.parcelas[0].id);
    expect(cancelada.status).toBe("CANCELADO");
  });

  test("listarTitulos filtra por tipo", async () => {
    const titulos = await listarTitulos(fixture.filialId, "PAGAR");
    expect(titulos.every((titulo) => titulo.tipo === "PAGAR")).toBe(true);
  });

  test("listarTitulos com tituloId traz só aquele título (link das Pendências fiscais)", async () => {
    const todos = await listarTitulos(fixture.filialId, "PAGAR");
    expect(todos.length).toBeGreaterThan(1);
    const alvo = todos[1];
    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { tituloId: alvo.id });
    expect(filtrados.map((titulo) => titulo.id)).toEqual([alvo.id]);
  });

  test("listarTitulos isola por filial — título de uma filial irmã não aparece", async () => {
    const filialIrma = await prisma.filial.create({
      data: { empresaId: fixture.empresaId, nome: "Filial Irma TIT", cnpjCpf: "11.111.TIT/0001-99" },
    });
    // A categoria precisa ser da PRÓPRIA filial irmã: referências são validadas por filial.
    const categoriaDaIrma = await prisma.categoriaFinanceira.create({
      data: { filialId: filialIrma.id, nome: "Categoria Irma TIT", tipo: "DESPESA" },
    });
    const sessaoFilialIrma: typeof fixture.sessao = { ...fixture.sessaoAdmin, filialId: filialIrma.id };

    const tituloNaIrma = await criarTitulo(sessaoFilialIrma, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-FILIAL-IRMA",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: categoriaDaIrma.id,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    const titulosDaFixture = await listarTitulos(fixture.filialId, "PAGAR");
    expect(titulosDaFixture.find((titulo) => titulo.id === tituloNaIrma.id)).toBeUndefined();
    // O link das Pendências fiscais com o id de um título de outra filial não mostra nada.
    expect(await listarTitulos(fixture.filialId, "PAGAR", { tituloId: tituloNaIrma.id })).toEqual([]);

    await prisma.parcela.deleteMany({ where: { tituloId: tituloNaIrma.id } });
    await prisma.titulo.delete({ where: { id: tituloNaIrma.id } });
    await prisma.auditLog.deleteMany({ where: { filialId: filialIrma.id } });
    await prisma.categoriaFinanceira.delete({ where: { id: categoriaDaIrma.id } });
    await prisma.filial.delete({ where: { id: filialIrma.id } });
  });

  test('normaliza o sentinela "__nenhum__" dos Selects opcionais para null', async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-SENTINELA",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: SEM_VALOR,
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 500 }],
    });

    expect(titulo.centroCustoId).toBeNull();
    expect(titulo.centroLucroId).toBeNull();
    expect(titulo.safraId).toBeNull();
    expect(titulo.projetoId).toBeNull();
    expect(titulo.contaBancariaId).toBeNull();
  });

  test("atualizarTitulo com os mesmos valores não gera diff de auditoria", async () => {
    const dados = {
      contraparteId: fixture.fornecedorId,
      documento: "NF-SEM-DIFF",
      dataEmissao: new Date("2026-01-10T00:00:00.000Z"),
      dataCompetencia: new Date("2026-01-10T00:00:00.000Z"),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: fixture.contaBancariaId,
      formaPagamento: "",
    };

    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      ...dados,
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    await atualizarTitulo(fixture.sessao, titulo.id, dados);

    const log = await prisma.auditLog.findFirstOrThrow({
      where: { entidade: "Titulo", entidadeId: titulo.id, acao: "ATUALIZAR" },
      orderBy: { criadoEm: "desc" },
    });

    expect(log.valorAnterior).toEqual({});
    expect(log.valorNovo).toEqual({});
  });

  test("rejeita criação quando a categoria pertence a outra filial", async () => {
    const filialIrma = await prisma.filial.create({
      data: { empresaId: fixture.empresaId, nome: "Filial Irma REF", cnpjCpf: "11.111.REF/0001-99" },
    });
    const categoriaDaIrma = await prisma.categoriaFinanceira.create({
      data: { filialId: filialIrma.id, nome: "Categoria Irma REF", tipo: "DESPESA" },
    });

    await expect(
      criarTitulo(fixture.sessao, "PAGAR", {
        contraparteId: fixture.fornecedorId,
        documento: "NF-CATEGORIA-ALHEIA",
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: categoriaDaIrma.id,
        rateioCentroCusto: [],
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        contaBancariaId: "",
        formaPagamento: "",
        parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
      }),
    ).rejects.toThrow(/não pertence à filial ativa/);

    await prisma.categoriaFinanceira.delete({ where: { id: categoriaDaIrma.id } });
    await prisma.filial.delete({ where: { id: filialIrma.id } });
  });

  test("rejeita criação quando a contraparte pertence a outra empresa", async () => {
    const outraEmpresa = await prisma.empresa.create({
      data: {
        razaoSocial: "Outra Empresa TIT Ltda",
        nomeFantasia: "Outra TIT",
        cnpjCpf: "44.444.TIT/0001-11",
      },
    });
    const fornecedorAlheio = await prisma.fornecedor.create({
      data: { empresaId: outraEmpresa.id, nome: "Fornecedor Alheio", cnpjCpf: "55.555.TIT/0001-22" },
    });

    await expect(
      criarTitulo(fixture.sessao, "PAGAR", {
        contraparteId: fornecedorAlheio.id,
        documento: "NF-FORNECEDOR-ALHEIO",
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
      }),
    ).rejects.toThrow(/não pertence à empresa ativa/);

    await prisma.fornecedor.delete({ where: { id: fornecedorAlheio.id } });
    await prisma.empresa.delete({ where: { id: outraEmpresa.id } });
  });

  test("não permite cancelar uma parcela já renegociada", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-RENEG-CANCEL",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date("2020-01-01"), valorOriginal: 900 }],
    });

    await renegociarParcela(fixture.sessao, titulo.parcelas[0].id, [
      { dataVencimento: new Date("2099-01-01"), valorOriginal: 450 },
      { dataVencimento: new Date("2099-02-01"), valorOriginal: 450 },
    ]);

    await expect(cancelarParcela(fixture.sessao, titulo.parcelas[0].id)).rejects.toThrow(
      /já renegociada ou cancelada/,
    );
  });

  test("não permite cancelar duas vezes a mesma parcela", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-CANCEL-DUPLO",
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

    await cancelarParcela(fixture.sessao, titulo.parcelas[0].id);
    await expect(cancelarParcela(fixture.sessao, titulo.parcelas[0].id)).rejects.toThrow(
      /já renegociada ou cancelada/,
    );
  });

  test("cancelar parcela com baixa pendente é recusado, dizendo qual é a baixa", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-CANCEL-BAIXA-PEND",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 1000 }],
    });
    const parcelaId = titulo.parcelas[0].id;
    await registrarBaixa(fixture.sessaoAdmin, parcelaId, {
      data: new Date("2026-10-14T00:00:00Z"),
      valorPago: 300,
      valorJuros: 0,
      valorMulta: 0,
      valorDesconto: 0,
      contaBancariaId: fixture.contaBancariaId,
    });
    const admin = await prisma.usuario.findUniqueOrThrow({ where: { id: fixture.sessaoAdmin.usuarioId } });

    const tentativa = cancelarParcela(fixture.sessao, parcelaId);

    await expect(tentativa).rejects.toThrow(BaixaPendenteError);
    await expect(tentativa).rejects.toThrow(
      `Esta parcela já tem uma baixa aguardando aprovação: ${formatarMoeda(300)} de 14/10/2026, ` +
        `registrada por ${admin.nome}. Peça para aprovarem ou rejeitarem essa baixa antes de cancelar a parcela.`,
    );
    expect((await prisma.parcela.findUniqueOrThrow({ where: { id: parcelaId } })).status).not.toBe("CANCELADO");
  });

  test("listarTitulos filtra por categoria", async () => {
    const categoria = await prisma.categoriaFinanceira.create({
      data: { filialId: fixture.filialId, nome: "Categoria Filtro Dimensao TIT", tipo: "DESPESA" },
    });

    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-CATEGORIA-DIM-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: categoria.id,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { categoriaId: categoria.id });
    expect(filtrados.every((t) => t.categoriaFinanceiraId === categoria.id)).toBe(true);
    expect(filtrados.some((t) => t.id === titulo.id)).toBe(true);
  });

  test("listarTitulos filtra por contraparte (fornecedor)", async () => {
    const outroFornecedor = await prisma.fornecedor.create({
      data: { empresaId: fixture.empresaId, nome: "Fornecedor Filtro TIT", cnpjCpf: "77.777.TIT/0001-88" },
    });

    const tituloOutroFornecedor = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: outroFornecedor.id,
      documento: "NF-OUTRO-FORNECEDOR-TIT",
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

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { contraparteId: fixture.fornecedorId });
    expect(filtrados.every((t) => t.fornecedorId === fixture.fornecedorId)).toBe(true);
    expect(filtrados.some((t) => t.id === tituloOutroFornecedor.id)).toBe(false);
  });

  test("listarTitulos filtra por centro de custo", async () => {
    const centroCusto = await prisma.centroCusto.create({
      data: { filialId: fixture.filialId, nome: "Centro Custo Filtro TIT", codigo: "CC-FILTRO-TIT" },
    });

    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-CENTRO-CUSTO-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: rateioUnico(centroCusto.id),
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { centroCustoId: centroCusto.id });
    expect(filtrados.every((t) => t.centroCustoId === centroCusto.id)).toBe(true);
    expect(filtrados.some((t) => t.id === titulo.id)).toBe(true);
  });

  test("listarTitulos filtra por centro de lucro", async () => {
    const centroLucro = await prisma.centroLucro.create({
      data: { filialId: fixture.filialId, nome: "Centro Lucro Filtro TIT", codigo: "CL-FILTRO-TIT" },
    });

    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-CENTRO-LUCRO-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: rateioUnico(centroLucro.id),
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { centroLucroId: centroLucro.id });
    expect(filtrados.every((t) => t.centroLucroId === centroLucro.id)).toBe(true);
    expect(filtrados.some((t) => t.id === titulo.id)).toBe(true);
  });

  test("listarTitulos filtra por safra", async () => {
    const safra = await prisma.safra.create({
      data: {
        filialId: fixture.filialId,
        nome: "Safra Filtro TIT",
        dataInicio: new Date("2026-01-01"),
        dataFim: new Date("2026-12-31"),
      },
    });

    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-SAFRA-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: rateioUnico(safra.id),
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { safraId: safra.id });
    expect(filtrados.every((t) => t.safraId === safra.id)).toBe(true);
    expect(filtrados.some((t) => t.id === titulo.id)).toBe(true);
  });

  test("listarTitulos filtra por projeto", async () => {
    const projeto = await prisma.projeto.create({
      data: { filialId: fixture.filialId, nome: "Projeto Filtro TIT", codigo: "PRJ-FILTRO-TIT" },
    });

    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-PROJETO-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: rateioUnico(projeto.id),
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { projetoId: projeto.id });
    expect(filtrados.every((t) => t.projetoId === projeto.id)).toBe(true);
    expect(filtrados.some((t) => t.id === titulo.id)).toBe(true);
  });

  test("listarTitulos filtra por status", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-STATUS-TIT",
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
    await cancelarParcela(fixture.sessao, titulo.parcelas[0].id);

    const cancelados = await listarTitulos(fixture.filialId, "PAGAR", { status: "CANCELADO" });
    expect(cancelados.some((t) => t.id === titulo.id)).toBe(true);

    const pagos = await listarTitulos(fixture.filialId, "PAGAR", { status: "PAGO" });
    expect(pagos.some((t) => t.id === titulo.id)).toBe(false);
  });

  test("listarTitulos filtra por período de vencimento (inclusivo)", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-PERIODO-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date("2027-03-10T00:00:00.000Z"), valorOriginal: 100 }],
    });

    const dentro = await listarTitulos(fixture.filialId, "PAGAR", {
      vencimentoDe: new Date("2027-03-01T00:00:00.000Z"),
      vencimentoAte: new Date("2027-03-31T00:00:00.000Z"),
    });
    expect(dentro.some((t) => t.id === titulo.id)).toBe(true);

    const fora = await listarTitulos(fixture.filialId, "PAGAR", {
      vencimentoDe: new Date("2027-04-01T00:00:00.000Z"),
    });
    expect(fora.some((t) => t.id === titulo.id)).toBe(false);
  });

  test("listarTitulos combina categoria e status: interseção, não união", async () => {
    const categoriaCombo = await prisma.categoriaFinanceira.create({
      data: { filialId: fixture.filialId, nome: "Categoria Combo TIT", tipo: "DESPESA" },
    });

    const tituloBateOsDois = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-COMBO-BATE-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: categoriaCombo.id,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });
    await cancelarParcela(fixture.sessao, tituloBateOsDois.parcelas[0].id);

    const tituloSoCategoria = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-COMBO-SO-CATEGORIA-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: categoriaCombo.id,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", {
      categoriaId: categoriaCombo.id,
      status: "CANCELADO",
    });

    expect(filtrados.some((t) => t.id === tituloBateOsDois.id)).toBe(true);
    expect(filtrados.some((t) => t.id === tituloSoCategoria.id)).toBe(false);
  });

  test("listarTitulos com filtro que não bate nada devolve lista vazia", async () => {
    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { vencimentoDe: new Date("2200-01-01") });
    expect(filtrados).toEqual([]);
  });

  test("listarTitulos com filtro não vaza entre filiais mesmo quando os valores do filtro combinam", async () => {
    const filialIrma = await prisma.filial.create({
      data: { empresaId: fixture.empresaId, nome: "Filial Irma Filtro TIT", cnpjCpf: "11.111.FLT/0001-99" },
    });
    const categoriaDaIrma = await prisma.categoriaFinanceira.create({
      data: { filialId: filialIrma.id, nome: "Categoria Irma Filtro TIT", tipo: "DESPESA" },
    });
    const sessaoFilialIrma: typeof fixture.sessao = { ...fixture.sessaoAdmin, filialId: filialIrma.id };

    await criarTitulo(sessaoFilialIrma, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-FILTRO-FILIAL-IRMA",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: categoriaDaIrma.id,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }],
    });

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", { categoriaId: categoriaDaIrma.id });
    expect(filtrados).toEqual([]);

    await prisma.parcela.deleteMany({ where: { titulo: { filialId: filialIrma.id } } });
    await prisma.titulo.deleteMany({ where: { filialId: filialIrma.id } });
    await prisma.auditLog.deleteMany({ where: { filialId: filialIrma.id } });
    await prisma.categoriaFinanceira.delete({ where: { id: categoriaDaIrma.id } });
    await prisma.filial.delete({ where: { id: filialIrma.id } });
  });

  test("listarTitulos: título com múltiplas parcelas, só uma bate o filtro, mas todas continuam visíveis", async () => {
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      contraparteId: fixture.fornecedorId,
      documento: "NF-MULTI-PARCELA-TIT",
      dataEmissao: new Date(),
      dataCompetencia: new Date(),
      categoriaFinanceiraId: fixture.categoriaFinanceiraId,
      rateioCentroCusto: [],
      rateioCentroLucro: [],
      rateioSafra: [],
      rateioProjeto: [],
      contaBancariaId: "",
      formaPagamento: "",
      parcelas: [
        { numero: 1, dataVencimento: new Date("2028-01-15T00:00:00.000Z"), valorOriginal: 100 },
        { numero: 2, dataVencimento: new Date("2028-06-15T00:00:00.000Z"), valorOriginal: 100 },
      ],
    });

    const filtrados = await listarTitulos(fixture.filialId, "PAGAR", {
      vencimentoDe: new Date("2028-06-01T00:00:00.000Z"),
      vencimentoAte: new Date("2028-06-30T23:59:59.999Z"),
    });

    const tituloFiltrado = filtrados.find((t) => t.id === titulo.id);
    expect(tituloFiltrado).toBeDefined();
    expect(tituloFiltrado?.parcelas).toHaveLength(2);
    expect(tituloFiltrado?.parcelas.map((p) => p.numero).sort()).toEqual([1, 2]);
  });
});

describe("criarTituloInterno (núcleo usado por outros módulos)", () => {
  let fixture: FixtureFinanceiro;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("INTERNO", "CONSULTA");
  });

  afterAll(async () => {
    await limparFixtureFinanceiro(fixture);
  });

  test("cria título sem exigir titulo:escrever, com auditoria", async () => {
    const titulo = await criarTituloInterno(
      { empresaId: fixture.empresaId, filialId: fixture.filialId, usuarioId: fixture.usuarioId },
      "PAGAR",
      {
        contraparteId: fixture.fornecedorId,
        documento: "RF-FA-261109-01",
        dataEmissao: new Date("2026-11-09"),
        dataCompetencia: new Date("2026-11-09"),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: [],
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        parcelas: [{ numero: 1, dataVencimento: new Date("2026-11-16"), valorOriginal: 240 }],
      },
      prisma,
    );
    expect(titulo.parcelas).toHaveLength(1);
    expect(Number(titulo.parcelas[0].valorOriginal)).toBe(240);
    const auditoria = await prisma.auditLog.count({ where: { entidade: "Titulo", entidadeId: titulo.id, acao: "CRIAR" } });
    expect(auditoria).toBe(1);
  });

  test("criarTitulo continua exigindo titulo:escrever", async () => {
    await expect(
      criarTitulo(fixture.sessao, "PAGAR", {
        contraparteId: fixture.fornecedorId,
        documento: "X",
        dataEmissao: new Date(),
        dataCompetencia: new Date(),
        categoriaFinanceiraId: fixture.categoriaFinanceiraId,
        rateioCentroCusto: [],
        rateioCentroLucro: [],
        rateioSafra: [],
        rateioProjeto: [],
        parcelas: [{ numero: 1, dataVencimento: new Date(), valorOriginal: 1 }],
      }),
    ).rejects.toThrow(PermissionError);
  });
});

describe("título e contraparte inativa", () => {
  let fixture: FixtureFinanceiro;
  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("TITINATIVA");
  });
  afterAll(async () => {
    await limparFixtureFinanceiro(fixture);
  });

  const dados = (contraparteId: string) => ({
    contraparteId,
    documento: "NF-INATIVA",
    dataEmissao: new Date("2026-11-20"),
    dataCompetencia: new Date("2026-11-20"),
    categoriaFinanceiraId: fixture.categoriaFinanceiraId,
    rateioCentroCusto: [],
    rateioCentroLucro: [],
    rateioSafra: [],
    rateioProjeto: [],
    contaBancariaId: "",
    formaPagamento: "",
    parcelas: [{ numero: 1, dataVencimento: new Date("2026-12-20"), valorOriginal: 100 }],
  });
  let seq = 0;
  const doc = () => `INATIVA-${Date.now()}-${seq++}`;
  const inativar = (id: string, tipo: "PAGAR" | "RECEBER") =>
    tipo === "PAGAR"
      ? prisma.fornecedor.update({ where: { id }, data: { ativo: false } })
      : prisma.cliente.update({ where: { id }, data: { ativo: false } });

  test("título novo recusa fornecedor e cliente inativos", async () => {
    const fornecedor = await prisma.fornecedor.create({
      data: { empresaId: fixture.sessao.empresaId, nome: "Fornecedor fechado", cnpjCpf: doc(), ativo: false },
    });
    const cliente = await prisma.cliente.create({
      data: { empresaId: fixture.sessao.empresaId, nome: "Lanchonete Tucumã", cnpjCpf: doc(), ativo: false },
    });
    await expect(criarTitulo(fixture.sessao, "PAGAR", dados(fornecedor.id))).rejects.toThrow(
      "Fornecedor inativo: reative o cadastro para lançar título para ele",
    );
    await expect(criarTitulo(fixture.sessao, "RECEBER", dados(cliente.id))).rejects.toThrow("Cliente inativo");
  });

  test("na edição, mantém a contraparte já escolhida mesmo inativa, mas não troca para outra inativa", async () => {
    const fornecedor = await prisma.fornecedor.create({
      data: { empresaId: fixture.sessao.empresaId, nome: "Fornecedor que vai fechar", cnpjCpf: doc() },
    });
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", dados(fornecedor.id));
    await inativar(fornecedor.id, "PAGAR");

    const editado = await atualizarTitulo(fixture.sessao, titulo.id, { ...dados(fornecedor.id), documento: "NF-NOVA" });
    expect(editado.documento).toBe("NF-NOVA");

    const outro = await prisma.fornecedor.create({
      data: { empresaId: fixture.sessao.empresaId, nome: "Outro fechado", cnpjCpf: doc(), ativo: false },
    });
    await expect(atualizarTitulo(fixture.sessao, titulo.id, dados(outro.id))).rejects.toThrow("Fornecedor inativo");
  });
});

describe("título com categoria e dimensões inativas", () => {
  let fixture: FixtureFinanceiro;
  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("TITDIMINATIVA");
  });
  afterAll(async () => {
    await limparFixtureFinanceiro(fixture);
  });

  const dados = (categoriaFinanceiraId: string, centroCustoId = "") => ({
    contraparteId: fixture.fornecedorId,
    documento: "NF-DIM",
    dataEmissao: new Date("2026-11-20"),
    dataCompetencia: new Date("2026-11-20"),
    categoriaFinanceiraId,
    rateioCentroCusto: rateioUnico(centroCustoId),
    rateioCentroLucro: [],
    rateioSafra: [],
    rateioProjeto: [],
    contaBancariaId: "",
    formaPagamento: "",
    parcelas: [{ numero: 1, dataVencimento: new Date("2026-12-20"), valorOriginal: 100 }],
  });
  const novaCategoria = (nome: string, ativo = true) =>
    prisma.categoriaFinanceira.create({ data: { filialId: fixture.filialId, nome, tipo: "DESPESA", ativo } });
  let seq = 0;
  const novoCentro = (ativo = true) =>
    prisma.centroCusto.create({
      data: { filialId: fixture.filialId, nome: "Centro", codigo: `CC-${Date.now()}-${seq++}`, ativo },
    });

  test("título novo recusa categoria e centro de custo inativos", async () => {
    const categoria = await novaCategoria("Venda de bens usados", false);
    await expect(criarTitulo(fixture.sessao, "PAGAR", dados(categoria.id))).rejects.toThrow(
      "Categoria financeira inativa: escolha outra ou reative o cadastro",
    );
    const centro = await novoCentro(false);
    await expect(criarTitulo(fixture.sessao, "PAGAR", dados(fixture.categoriaFinanceiraId, centro.id))).rejects.toThrow(
      "Centro de custo inativo",
    );
  });

  test("na edição, mantém a categoria e o centro já escolhidos mesmo inativos, mas não troca para outro inativo", async () => {
    const categoria = await novaCategoria("Manutenção do trator");
    const centro = await novoCentro();
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", dados(categoria.id, centro.id));
    await prisma.categoriaFinanceira.update({ where: { id: categoria.id }, data: { ativo: false } });
    await prisma.centroCusto.update({ where: { id: centro.id }, data: { ativo: false } });

    const editado = await atualizarTitulo(fixture.sessao, titulo.id, { ...dados(categoria.id, centro.id), documento: "NF-DIM-2" });
    expect(editado.documento).toBe("NF-DIM-2");

    const outroCentro = await novoCentro(false);
    await expect(
      atualizarTitulo(fixture.sessao, titulo.id, dados(categoria.id, outroCentro.id)),
    ).rejects.toThrow("Centro de custo inativo");
  });
});

describe("título com rateio por dimensão", () => {
  let fixture: FixtureFinanceiro;
  let seq = 0;
  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("TITRATEIO");
  });
  afterAll(async () => {
    await limparFixtureFinanceiro(fixture);
  });

  const novoCentro = (nome: string) =>
    prisma.centroCusto.create({
      data: { filialId: fixture.filialId, nome, codigo: `RT-${Date.now()}-${seq++}` },
    });

  const dados = (rateioCentroCusto: { id: string; percentual: number }[], documento: string) => ({
    contraparteId: fixture.fornecedorId,
    documento,
    dataEmissao: new Date(),
    dataCompetencia: new Date(),
    categoriaFinanceiraId: fixture.categoriaFinanceiraId,
    rateioCentroCusto,
    rateioCentroLucro: [],
    rateioSafra: [],
    rateioProjeto: [],
    contaBancariaId: "",
    formaPagamento: "",
  });
  const parcelas = [{ numero: 1, dataVencimento: new Date(), valorOriginal: 100 }];
  const meioAMeio = (a: string, b: string) => [
    { id: a, percentual: 50 },
    { id: b, percentual: 50 },
  ];

  test("criar com {A 50, B 50} grava duas linhas e deixa as colunas antigas nulas", async () => {
    const a = await novoCentro("Centro A");
    const b = await novoCentro("Centro B");
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      ...dados(meioAMeio(a.id, b.id), "NF-RATEIO-2"),
      parcelas,
    });
    const linhas = await prisma.rateioTitulo.findMany({ where: { tituloId: titulo.id } });
    expect(linhas).toHaveLength(2);
    expect(linhas.map((l) => Number(l.percentual))).toEqual([50, 50]);
    expect(linhas.every((l) => l.dimensao === "CENTRO_CUSTO")).toBe(true);
    const gravado = await prisma.titulo.findUniqueOrThrow({ where: { id: titulo.id } });
    expect(gravado.centroCustoId).toBeNull();
    const auditoria = await prisma.auditLog.findFirstOrThrow({
      where: { entidade: "Titulo", entidadeId: titulo.id, acao: "CRIAR" },
    });
    expect((auditoria.valorNovo as Record<string, unknown>).rateioCentroCusto).toBe("Centro A 50% · Centro B 50%");
  });

  test("criar com um valor só a 100% grava a coluna antiga (escrita de compatibilidade)", async () => {
    const a = await novoCentro("Centro Único");
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", { ...dados(rateioUnico(a.id), "NF-RATEIO-1"), parcelas });
    const gravado = await prisma.titulo.findUniqueOrThrow({ where: { id: titulo.id } });
    expect(gravado.centroCustoId).toBe(a.id);
    expect(await prisma.rateioTitulo.count({ where: { tituloId: titulo.id } })).toBe(1);
  });

  test("editar trocando para {A 100}: uma linha, e a auditoria traz o texto antes e depois", async () => {
    const a = await novoCentro("Centro Alfa");
    const b = await novoCentro("Centro Beta");
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      ...dados(meioAMeio(a.id, b.id), "NF-RATEIO-EDIT"),
      parcelas,
    });
    await atualizarTitulo(fixture.sessao, titulo.id, dados(rateioUnico(a.id), "NF-RATEIO-EDIT"));

    const linhas = await prisma.rateioTitulo.findMany({ where: { tituloId: titulo.id } });
    expect(linhas).toHaveLength(1);
    expect(linhas[0].centroCustoId).toBe(a.id);
    expect((await prisma.titulo.findUniqueOrThrow({ where: { id: titulo.id } })).centroCustoId).toBe(a.id);
    const auditoria = await prisma.auditLog.findFirstOrThrow({
      where: { entidade: "Titulo", entidadeId: titulo.id, acao: "ATUALIZAR" },
    });
    expect((auditoria.valorAnterior as Record<string, unknown>).rateioCentroCusto).toBe(
      "Centro Alfa 50% · Centro Beta 50%",
    );
    expect((auditoria.valorNovo as Record<string, unknown>).rateioCentroCusto).toBe("Centro Alfa");
  });

  test("editar só o percentual de um centro que ficou inativo continua aceito", async () => {
    const a = await novoCentro("Centro Que Fecha");
    const b = await novoCentro("Centro Que Fica");
    const titulo = await criarTitulo(fixture.sessao, "PAGAR", {
      ...dados(meioAMeio(a.id, b.id), "NF-RATEIO-INATIVO"),
      parcelas,
    });
    await prisma.centroCusto.update({ where: { id: a.id }, data: { ativo: false } });
    await atualizarTitulo(
      fixture.sessao,
      titulo.id,
      dados(
        [
          { id: a.id, percentual: 70 },
          { id: b.id, percentual: 30 },
        ],
        "NF-RATEIO-INATIVO",
      ),
    );
    const linhas = await prisma.rateioTitulo.findMany({
      where: { tituloId: titulo.id },
      orderBy: { percentual: "desc" },
    });
    expect(linhas.map((l) => Number(l.percentual))).toEqual([70, 30]);
  });

  test("rateio que não soma 100% é recusado e não grava nada", async () => {
    const a = await novoCentro("Centro Soma");
    await expect(
      criarTitulo(fixture.sessao, "PAGAR", { ...dados([{ id: a.id, percentual: 60 }], "NF-RATEIO-SOMA"), parcelas }),
    ).rejects.toThrow("Centro de custo: a soma dá 60,00%");
    expect(await prisma.titulo.count({ where: { filialId: fixture.filialId, documento: "NF-RATEIO-SOMA" } })).toBe(0);
  });

  test("listarTitulos filtra pelo rateio: acha o título dividido A/B pelo B", async () => {
    const a = await novoCentro("Centro Filtro A");
    const b = await novoCentro("Centro Filtro B");
    const dividido = await criarTitulo(fixture.sessao, "PAGAR", {
      ...dados(meioAMeio(a.id, b.id), "NF-RATEIO-FILTRO"),
      parcelas,
    });
    const soDoA = await criarTitulo(fixture.sessao, "PAGAR", {
      ...dados(rateioUnico(a.id), "NF-RATEIO-SO-A"),
      parcelas,
    });

    const doB = await listarTitulos(fixture.filialId, "PAGAR", { centroCustoId: b.id });
    expect(doB.map((t) => t.id)).toEqual([dividido.id]);
    expect(doB[0].rateios.map((r) => r.centroCusto?.nome).sort()).toEqual(["Centro Filtro A", "Centro Filtro B"]);
    const doA = await listarTitulos(fixture.filialId, "PAGAR", { centroCustoId: a.id });
    expect(doA.map((t) => t.id).sort()).toEqual([dividido.id, soDoA.id].sort());
  });
});

describe("tituloSchema com o rateio ausente", () => {
  const base = {
    contraparteId: "f1",
    documento: "D",
    dataEmissao: "2026-01-01",
    dataCompetencia: "2026-01-01",
    categoriaFinanceiraId: "c1",
  };

  test("sem as quatro chaves, cada uma vira lista vazia (tituloSchema e tituloHeaderSchema)", () => {
    const completo = tituloSchema.parse({
      ...base,
      parcelas: [{ numero: 1, dataVencimento: "2026-02-01", valorOriginal: 10 }],
    });
    const cabecalho = tituloHeaderSchema.parse(base);
    for (const dados of [completo, cabecalho]) {
      expect(dados.rateioCentroCusto).toEqual([]);
      expect(dados.rateioCentroLucro).toEqual([]);
      expect(dados.rateioSafra).toEqual([]);
      expect(dados.rateioProjeto).toEqual([]);
    }
  });

  test("um id simples vira uma linha de 100%", () => {
    expect(tituloHeaderSchema.parse({ ...base, rateioSafra: "s1" }).rateioSafra).toEqual([
      { id: "s1", percentual: 100 },
    ]);
  });
});
