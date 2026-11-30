import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { prisma } from "@/server/db/client";
import {
  criarFixtureFinanceiro,
  limparFixtureFinanceiro,
  type FixtureFinanceiro,
} from "@/server/services/financeiroTestFixtures";
import { gerarChave } from "@/server/services/apiKey";
import { POST, GET } from "./route";

describe("POST/GET /api/v1/lancamentos-bancarios", () => {
  let fixture: FixtureFinanceiro;
  let chaveCompleta: string;
  let lavId: string;
  let pomId: string;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("APILAN", "TESOURARIA");
    lavId = (await prisma.centroCusto.create({ data: { filialId: fixture.filialId, nome: "Lavoura", codigo: "LAV" } })).id;
    pomId = (await prisma.centroCusto.create({ data: { filialId: fixture.filialId, nome: "Pomar", codigo: "POM" } })).id;
    chaveCompleta = (await gerarChave(fixture.sessaoAdmin, fixture.usuarioId, "Chave tesouraria")).chaveCompleta;
  });

  afterAll(async () => {
    await prisma.apiKey.deleteMany({ where: { usuarioId: fixture.usuarioId } });
    await limparFixtureFinanceiro(fixture);
    await prisma.$disconnect();
  });

  function headers() {
    return {
      authorization: `Bearer ${chaveCompleta}`,
      "x-filial-cnpjcpf": fixture.filialCnpjCpf,
      "content-type": "application/json",
    };
  }

  test("cria lançamento manual resolvendo conta bancária por agência+conta", async () => {
    const conta = await prisma.contaBancaria.findUniqueOrThrow({ where: { id: fixture.contaBancariaId } });

    const request = new Request("http://localhost/api/v1/lancamentos-bancarios", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        contaBancariaAgencia: conta.agencia,
        contaBancariaConta: conta.conta,
        data: "2026-09-10",
        tipo: "ENTRADA",
        valor: 1000,
        descricao: "Lançamento via API",
      }),
    });

    const resposta = await POST(request);
    expect(resposta.status).toBe(201);
    const corpo = await resposta.json();
    expect(corpo.descricao).toBe("Lançamento via API");
    expect(corpo.contaBancariaId).toBe(fixture.contaBancariaId);
  });

  test("conta bancária não encontrada -> 422", async () => {
    const request = new Request("http://localhost/api/v1/lancamentos-bancarios", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        contaBancariaAgencia: "9999",
        contaBancariaConta: "9999-9",
        data: "2026-09-10",
        tipo: "ENTRADA",
        valor: 1000,
        descricao: "Não deve criar",
      }),
    });

    expect((await POST(request)).status).toBe(422);
  });

  test("GET lista os lançamentos da filial", async () => {
    const request = new Request("http://localhost/api/v1/lancamentos-bancarios", { headers: headers() });
    const resposta = await GET(request);

    expect(resposta.status).toBe(200);
    const corpo = await resposta.json();
    expect(corpo.itens.some((l: { descricao: string }) => l.descricao === "Lançamento via API")).toBe(true);
    expect(corpo.proximoCursor).toBeNull();
  });

  test("POST com corpo que não é JSON válido -> 422, não 500", async () => {
    const request = new Request("http://localhost/api/v1/lancamentos-bancarios", {
      method: "POST",
      headers: headers(),
      body: "{ isso não é json",
    });

    const resposta = await POST(request);
    expect(resposta.status).toBe(422);
  });

  test("centro de custo não encontrado -> 422 com campo 'centroCusto' (nome de requisição, não interno)", async () => {
    const conta = await prisma.contaBancaria.findUniqueOrThrow({ where: { id: fixture.contaBancariaId } });

    const request = new Request("http://localhost/api/v1/lancamentos-bancarios", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        contaBancariaAgencia: conta.agencia,
        contaBancariaConta: conta.conta,
        data: "2026-09-10",
        tipo: "ENTRADA",
        valor: 1000,
        descricao: "Não deve criar",
        centroCusto: "CC-INEXISTENTE-API-LAN",
      }),
    });

    const resposta = await POST(request);
    expect(resposta.status).toBe(422);
    const corpo = await resposta.json();
    expect(corpo.campos).toContain("centroCusto");
  });

  test("classificação: omitida nasce FISCAL, GERENCIAL é gravada e GET filtra", async () => {
    const conta = await prisma.contaBancaria.findUniqueOrThrow({ where: { id: fixture.contaBancariaId } });
    const corpo = {
      contaBancariaAgencia: conta.agencia,
      contaBancariaConta: conta.conta,
      data: "2026-09-11",
      tipo: "SAIDA",
      valor: 20,
      descricao: "Classificado via API",
    };
    const post = (extra: object) =>
      POST(
        new Request("http://localhost/api/v1/lancamentos-bancarios", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ ...corpo, ...extra }),
        }),
      );

    expect((await (await post({})).json()).classificacaoFiscal).toBe("FISCAL");

    const gerencial = await post({ classificacaoFiscal: "GERENCIAL", tipoComprovante: "RECIBO", numeroComprovante: "R-1" });
    expect(gerencial.status).toBe(201);
    expect((await gerencial.json()).numeroComprovante).toBe("R-1");

    const incoerente = await post({ classificacaoFiscal: "GERENCIAL", tipoComprovante: "NFE" });
    expect(incoerente.status).toBe(422);

    const lista = await GET(
      new Request("http://localhost/api/v1/lancamentos-bancarios?classificacao=GERENCIAL", { headers: headers() }),
    );
    const gerenciais = (await lista.json()).itens;
    expect(gerenciais.length).toBe(1);
    expect(gerenciais[0].classificacaoFiscal).toBe("GERENCIAL");
  });

  test("GET paginado: limite=1 devolve um item e o cursor leva ao próximo", async () => {
    const get = (query: string) =>
      GET(new Request(`http://localhost/api/v1/lancamentos-bancarios${query}`, { headers: headers() }));

    const primeira = await (await get("?limite=1")).json();
    expect(primeira.itens).toHaveLength(1);
    expect(primeira.proximoCursor).toBe(primeira.itens[0].id);

    const segunda = await (await get(`?limite=1&cursor=${primeira.proximoCursor}`)).json();
    expect(segunda.itens).toHaveLength(1);
    expect(segunda.itens[0].id).not.toBe(primeira.itens[0].id);

    expect((await get("?cursor=nao-existe")).status).toBe(422);
  });

  describe("rateio por dimensão", () => {
    async function postar(extra: object, descricao: string) {
      const conta = await prisma.contaBancaria.findUniqueOrThrow({ where: { id: fixture.contaBancariaId } });
      return POST(
        new Request("http://localhost/api/v1/lancamentos-bancarios", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            contaBancariaAgencia: conta.agencia,
            contaBancariaConta: conta.conta,
            data: "2026-09-12",
            tipo: "SAIDA",
            valor: 100,
            descricao,
            ...extra,
          }),
        }),
      );
    }

    async function listar() {
      const resposta = await GET(
        new Request("http://localhost/api/v1/lancamentos-bancarios?limite=500", { headers: headers() }),
      );
      return (await resposta.json()).itens as {
        descricao: string;
        centroCustoId: string | null;
        baixa?: unknown;
        rateios?: unknown;
        rateio: { centroCusto: { codigo: string | null; percentual: number }[] };
      }[];
    }

    test("rateio dividido -> 201, id nulo e duas linhas; GET devolve o mesmo", async () => {
      const resposta = await postar(
        { rateio: { centroCusto: [{ codigo: "LAV", percentual: 70 }, { codigo: "POM", percentual: 30 }] } },
        "Rateado API",
      );
      expect(resposta.status).toBe(201);
      const corpo = await resposta.json();
      expect(corpo.centroCustoId).toBeNull();
      expect(corpo.rateio.centroCusto.map((l: { codigo: string; percentual: number }) => [l.codigo, l.percentual])).toEqual([
        ["LAV", 70],
        ["POM", 30],
      ]);

      const item = (await listar()).find((l) => l.descricao === "Rateado API")!;
      expect(item.centroCustoId).toBeNull();
      expect(item.rateio.centroCusto).toHaveLength(2);
      expect(item.rateios).toBeUndefined();
      expect(item.baixa).toBeUndefined();
    });

    test("código simples -> id preenchido", async () => {
      const corpo = await (await postar({ centroCusto: "LAV" }, "Simples API")).json();
      expect(corpo.centroCustoId).toBe(lavId);
      expect(corpo.rateio.centroCusto).toEqual([{ id: lavId, codigo: "LAV", nome: "Lavoura", percentual: 100 }]);
    });

    test("código e rateio juntos, soma 90, texto e desconhecido -> 422", async () => {
      const conflito = await postar(
        { centroCusto: "LAV", rateio: { centroCusto: [{ codigo: "POM", percentual: 100 }] } },
        "Conflito API",
      );
      expect(conflito.status).toBe(422);
      expect(await conflito.json()).toEqual({
        erro: "Informe centroCusto ou rateio.centroCusto, não os dois",
        campos: ["rateio.centroCusto"],
      });

      const soma = await postar(
        { rateio: { centroCusto: [{ codigo: "LAV", percentual: 50 }, { codigo: "POM", percentual: 40 }] } },
        "Soma API",
      );
      expect(soma.status).toBe(422);
      expect((await soma.json()).campos).toEqual(["rateioCentroCusto"]);

      const texto = await postar({ rateio: { centroCusto: [{ codigo: "LAV", percentual: "100" }] } }, "Texto API");
      expect(texto.status).toBe(422);
      expect((await texto.json()).campos).toEqual(["rateio.centroCusto"]);

      const desconhecido = await postar({ rateio: { centroCusto: [{ codigo: "XXX", percentual: 100 }] } }, "Desc API");
      expect(desconhecido.status).toBe(422);
      expect((await desconhecido.json()).campos).toEqual(["rateio.centroCusto"]);
    });

    test("lançamento de baixa traz o rateio do título; transferência, listas vazias", async () => {
      const titulo = await prisma.titulo.create({
        data: {
          filialId: fixture.filialId,
          tipo: "PAGAR",
          fornecedorId: fixture.fornecedorId,
          categoriaFinanceiraId: fixture.categoriaFinanceiraId,
          documento: "NF-RAT-BAIXA",
          dataEmissao: new Date("2026-09-01"),
          dataCompetencia: new Date("2026-09-01"),
          parcelas: { create: [{ numero: 1, dataVencimento: new Date("2026-10-01"), valorOriginal: 100, valorAtualizado: 100 }] },
        },
        include: { parcelas: true },
      });
      await prisma.rateioTitulo.createMany({
        data: [
          { tituloId: titulo.id, dimensao: "CENTRO_CUSTO", centroCustoId: lavId, percentual: 60 },
          { tituloId: titulo.id, dimensao: "CENTRO_CUSTO", centroCustoId: pomId, percentual: 40 },
        ],
      });
      const baixa = await prisma.baixa.create({
        data: {
          parcelaId: titulo.parcelas[0].id,
          data: new Date("2026-09-20"),
          valorPago: 100,
          contaBancariaId: fixture.contaBancariaId,
          usuarioId: fixture.usuarioId,
          statusAprovacao: "APROVADO",
        },
      });
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2026-09-20"),
          tipo: "SAIDA",
          valor: 100,
          descricao: "Baixa com rateio",
          origem: "BAIXA",
          baixaId: baixa.id,
          usuarioId: fixture.usuarioId,
        },
      });
      await prisma.lancamentoBancario.create({
        data: {
          filialId: fixture.filialId,
          contaBancariaId: fixture.contaBancariaId,
          data: new Date("2026-09-21"),
          tipo: "SAIDA",
          valor: 10,
          descricao: "Transferência sem rateio",
          origem: "TRANSFERENCIA",
          transferenciaId: "11111111-1111-1111-1111-111111111111",
          usuarioId: fixture.usuarioId,
        },
      });

      const itens = await listar();
      const deBaixa = itens.find((l) => l.descricao === "Baixa com rateio")!;
      expect(deBaixa.centroCustoId).toBeNull();
      expect(deBaixa.rateio.centroCusto.map((l) => [l.codigo, l.percentual])).toEqual([
        ["LAV", 60],
        ["POM", 40],
      ]);
      const transferencia = itens.find((l) => l.descricao === "Transferência sem rateio")!;
      expect(transferencia.centroCustoId).toBeNull();
      expect(transferencia.rateio.centroCusto).toEqual([]);
    });
  });
});
