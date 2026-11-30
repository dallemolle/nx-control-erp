import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { prisma } from "@/server/db/client";
import type { LogParaLeitura } from "@/lib/auditoria/mudancas";
import {
  criarFixtureFinanceiro,
  limparFixtureFinanceiro,
  type FixtureFinanceiro,
} from "./financeiroTestFixtures";
import { buscarNomesDaAuditoria } from "./auditoriaNomes";

function log(
  entidade: string,
  entidadeId: string,
  valorNovo: unknown = null,
): LogParaLeitura {
  return {
    entidade,
    entidadeId,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo,
  };
}

describe("buscarNomesDaAuditoria (escopo da empresa)", () => {
  let a: FixtureFinanceiro;
  let b: FixtureFinanceiro;
  let tituloPagarId: string;
  let tituloReceberId: string;
  let parcela2Id: string;
  let lancamentoId: string;
  let linhaId: string;
  let usuarioEmpresaId: string;
  let usuarioEmpresaFilialId: string;

  beforeAll(async () => {
    a = await criarFixtureFinanceiro("NMA");
    b = await criarFixtureFinanceiro("NMB");

    const base = {
      filialId: a.filialId,
      dataEmissao: new Date("2026-11-01T12:00:00Z"),
      dataCompetencia: new Date("2026-11-01T12:00:00Z"),
      categoriaFinanceiraId: a.categoriaFinanceiraId,
    };
    const parcelas = [1, 2, 3].map((numero) => ({
      numero,
      dataVencimento: new Date("2026-12-01T12:00:00Z"),
      valorOriginal: 100,
      valorAtualizado: 100,
    }));
    const pagar = await prisma.titulo.create({
      data: {
        ...base,
        tipo: "PAGAR",
        fornecedorId: a.fornecedorId,
        documento: "NF-100",
        parcelas: { create: parcelas },
      },
      include: { parcelas: true },
    });
    tituloPagarId = pagar.id;
    parcela2Id = pagar.parcelas.find((p) => p.numero === 2)!.id;
    const receber = await prisma.titulo.create({
      data: {
        ...base,
        tipo: "RECEBER",
        clienteId: a.clienteId,
        documento: "NF-200",
        parcelas: { create: [parcelas[0]] },
      },
    });
    tituloReceberId = receber.id;

    const lanc = await prisma.lancamentoBancario.create({
      data: {
        filialId: a.filialId,
        contaBancariaId: a.contaBancariaId,
        data: new Date("2026-11-09T12:00:00Z"),
        tipo: "SAIDA",
        valor: 123.45,
        descricao: "Tarifa",
        usuarioId: a.usuarioId,
      },
    });
    lancamentoId = lanc.id;

    const extrato = await prisma.extratoImportado.create({
      data: {
        filialId: a.filialId,
        contaBancariaId: a.contaBancariaId,
        nomeArquivo: "extrato.ofx",
        totalLinhas: 1,
        linhasNovas: 1,
        linhasIgnoradas: 0,
        usuarioId: a.usuarioId,
      },
    });
    const linha = await prisma.linhaExtrato.create({
      data: {
        extratoImportadoId: extrato.id,
        contaBancariaId: a.contaBancariaId,
        data: new Date("2026-11-10T12:00:00Z"),
        valor: 50,
        tipo: "ENTRADA",
        historico: "PIX recebido",
        identificadorBancario: "ID-NMA-1",
      },
    });
    linhaId = linha.id;

    usuarioEmpresaId = (
      await prisma.usuarioEmpresa.findFirstOrThrow({
        where: { usuarioId: a.usuarioId },
      })
    ).id;
    usuarioEmpresaFilialId = (
      await prisma.usuarioEmpresaFilial.findFirstOrThrow({
        where: { usuarioEmpresaId },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.cliente.deleteMany({
      where: { nome: { startsWith: "Lote Cliente NMA" } },
    });
    await limparFixtureFinanceiro(a);
    await limparFixtureFinanceiro(b);
    await prisma.$disconnect();
  });

  test("resolve nomes dos cadastros, conta, título, parcela, lançamento, linha e usuário", async () => {
    const r = await buscarNomesDaAuditoria(a.empresaId, [
      log("Cliente", a.clienteId),
      log("Banco", a.bancoId),
      log("ContaBancaria", a.contaBancariaId),
      log("Titulo", tituloPagarId),
      log("Titulo", tituloReceberId),
      log("Parcela", parcela2Id),
      log("LancamentoBancario", lancamentoId),
      log("Conciliacao", linhaId),
      log("UsuarioEmpresa", usuarioEmpresaId),
      log("UsuarioEmpresaFilial", usuarioEmpresaFilialId),
      log("Empresa", a.empresaId),
      log("Usuario", a.usuarioId),
    ]);

    expect(r.nomes.Cliente[a.clienteId]).toBe("Cliente NMA");
    expect(r.nomes.Banco[a.bancoId]).toBe("Banco NMA");
    expect(r.nomes.ContaBancaria[a.contaBancariaId]).toBe(
      "Banco NMA · ag. 0001 · cc NMA-1",
    );
    expect(r.nomes.Titulo[tituloPagarId]).toBe("NF-100 · Fornecedor NMA");
    expect(r.nomes.Titulo[tituloReceberId]).toBe("NF-200 · Cliente NMA");
    expect(r.links.Titulo[tituloPagarId]).toBe(
      `/financeiro/contas-a-pagar?titulo=${tituloPagarId}`,
    );
    expect(r.links.Titulo[tituloReceberId]).toBe(
      `/financeiro/contas-a-receber?titulo=${tituloReceberId}`,
    );
    expect(r.nomes.Parcela[parcela2Id]).toBe("NF-100 · parcela 2/3");
    expect(r.links.Parcela[parcela2Id]).toBe(
      `/financeiro/contas-a-pagar?titulo=${tituloPagarId}`,
    );
    expect(r.nomes.LancamentoBancario[lancamentoId]).toBe(
      "09/11/2026 · Tarifa · R$ 123,45",
    );
    expect(r.nomes.LinhaExtrato[linhaId]).toBe(
      "10/11/2026 · PIX recebido · R$ 50,00",
    );
    expect(r.nomes.UsuarioEmpresa[usuarioEmpresaId]).toBe("Usuario NMA");
    expect(r.nomes.UsuarioEmpresaFilial[usuarioEmpresaFilialId]).toBe(
      "Usuario NMA · Filial NMA",
    );
    expect(r.nomes.Empresa[a.empresaId]).toBe("Teste Financeiro NMA");
    expect(r.links.Empresa[a.empresaId]).toBe(`/empresas/${a.empresaId}/tema`);
    expect(r.nomes.Usuario[a.usuarioId]).toBe("Usuario NMA");
  });

  test("referências dentro dos valores do log também são resolvidas", async () => {
    const r = await buscarNomesDaAuditoria(a.empresaId, [
      log("Titulo", tituloPagarId, {
        clienteId: a.clienteId,
        contaBancariaId: a.contaBancariaId,
      }),
    ]);
    expect(r.nomes.Cliente[a.clienteId]).toBe("Cliente NMA");
    expect(r.nomes.ContaBancaria[a.contaBancariaId]).toBeDefined();
  });

  test("isolamento: ids de outra empresa não revelam nome", async () => {
    const r = await buscarNomesDaAuditoria(a.empresaId, [
      log("Cliente", b.clienteId),
      log("ContaBancaria", b.contaBancariaId),
      log("Fornecedor", b.fornecedorId),
      log("Filial", b.filialId),
      log("Empresa", b.empresaId),
      log("Usuario", b.usuarioId),
      log("CategoriaFinanceira", b.categoriaFinanceiraId),
      // um id de outra empresa citado como valor de campo
      log("Titulo", tituloPagarId, { clienteId: b.clienteId }),
    ]);
    expect(r.nomes.Cliente?.[b.clienteId]).toBeUndefined();
    expect(r.nomes.ContaBancaria?.[b.contaBancariaId]).toBeUndefined();
    expect(r.nomes.Fornecedor?.[b.fornecedorId]).toBeUndefined();
    expect(r.nomes.Filial?.[b.filialId]).toBeUndefined();
    expect(r.nomes.Empresa?.[b.empresaId]).toBeUndefined();
    expect(r.nomes.Usuario?.[b.usuarioId]).toBeUndefined();
    expect(
      r.nomes.CategoriaFinanceira?.[b.categoriaFinanceiraId],
    ).toBeUndefined();
  });

  test("id inexistente fica ausente, sem erro; chave desconhecida é ignorada", async () => {
    const r = await buscarNomesDaAuditoria(a.empresaId, [
      log("Cliente", "nao-existe"),
      log("EntidadeQueNaoExiste", "x"),
      log("constructor", "y"),
    ]);
    expect(r.nomes.Cliente?.["nao-existe"]).toBeUndefined();
    expect(r.nomes.EntidadeQueNaoExiste).toBeUndefined();
  });

  test("Conciliação em grupo: criadoEm é mostrado como o dia de Brasília", async () => {
    const grupo = await prisma.grupoConciliacao.create({
      data: {
        filialId: a.filialId,
        contaBancariaId: a.contaBancariaId,
        usuarioId: a.usuarioId,
        criadoEm: new Date("2026-11-10T01:30:00Z"),
      },
    });
    const r = await buscarNomesDaAuditoria(a.empresaId, [
      log("GrupoConciliacao", grupo.id),
    ]);
    expect(r.nomes.GrupoConciliacao[grupo.id]).toBe(
      "Conciliação em grupo · 09/11/2026",
    );
  });

  test("lote de 1.200 ids de Cliente: consulta em partes e resolve os existentes", async () => {
    const criados = await Promise.all(
      [1, 2, 3].map((n) =>
        prisma.cliente.create({
          data: { empresaId: a.empresaId, nome: `Lote Cliente NMA ${n}` },
        }),
      ),
    );
    const ids = Array.from({ length: 1197 }, (_, i) => `inexistente-${i}`);
    ids.splice(10, 0, criados[0].id);
    ids.splice(600, 0, criados[1].id);
    ids.push(criados[2].id);
    expect(ids).toHaveLength(1200);

    const chamadas: { where: { id: { in: string[] } } }[] = [];
    const dbEspiao = new Proxy(prisma, {
      get(alvo, prop, receptor) {
        if (prop !== "cliente") return Reflect.get(alvo, prop, receptor);
        return {
          findMany: (args: { where: { id: { in: string[] } } }) => {
            chamadas.push(args);
            return alvo.cliente.findMany(args as never);
          },
        };
      },
    });
    const r = await buscarNomesDaAuditoria(
      a.empresaId,
      ids.map((id) => log("Cliente", id)),
      dbEspiao,
    );
    expect(chamadas.length).toBeGreaterThanOrEqual(3);
    expect(chamadas.every((c) => c.where.id.in.length <= 500)).toBe(true);
    expect(Object.keys(r.nomes.Cliente).sort()).toEqual(
      criados.map((c) => c.id).sort(),
    );
    expect(r.nomes.Cliente[criados[1].id]).toBe("Lote Cliente NMA 2");
  });
});
