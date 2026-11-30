import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { prisma } from "@/server/db/client";
import { criarFixtureFinanceiro, limparFixtureFinanceiro, type FixtureFinanceiro } from "./financeiroTestFixtures";
import { validarCsv, confirmarImportacao } from "./importacaoTitulo";

describe("importação de títulos via CSV", () => {
  let fixture: FixtureFinanceiro;
  let fornecedorCnpj: string;
  let categoriaNome: string;
  let centroCustoCodigo: string;
  let centroCustoId: string;
  let centroCusto2Id: string;
  let centroInativoId: string;
  let categoriaInativaId: string;
  let contaAgencia: string;
  let contaConta: string;

  beforeAll(async () => {
    fixture = await criarFixtureFinanceiro("IMP");

    const fornecedor = await prisma.fornecedor.findUniqueOrThrow({ where: { id: fixture.fornecedorId } });
    fornecedorCnpj = fornecedor.cnpjCpf;

    const categoria = await prisma.categoriaFinanceira.findUniqueOrThrow({
      where: { id: fixture.categoriaFinanceiraId },
    });
    categoriaNome = categoria.nome;

    const contaBancaria = await prisma.contaBancaria.findUniqueOrThrow({ where: { id: fixture.contaBancariaId } });
    contaAgencia = contaBancaria.agencia;
    contaConta = contaBancaria.conta;

    centroCustoCodigo = "CC-IMP";
    const centroCusto = await prisma.centroCusto.create({
      data: { filialId: fixture.filialId, nome: "Centro CSV", codigo: centroCustoCodigo },
    });
    centroCustoId = centroCusto.id;
    centroCusto2Id = (
      await prisma.centroCusto.create({ data: { filialId: fixture.filialId, nome: "Centro CSV 2", codigo: "CC-IMP2" } })
    ).id;
    centroInativoId = (
      await prisma.centroCusto.create({
        data: { filialId: fixture.filialId, nome: "Centro CSV parado", codigo: "CC-OFF", ativo: false },
      })
    ).id;
    categoriaInativaId = (
      await prisma.categoriaFinanceira.create({
        data: { filialId: fixture.filialId, nome: "Categoria CSV parada", tipo: "DESPESA", ativo: false },
      })
    ).id;
  });

  afterAll(async () => {
    const centros = [centroCustoId, centroCusto2Id, centroInativoId];
    await prisma.rateioTitulo.deleteMany({ where: { centroCustoId: { in: centros } } });
    await prisma.centroCusto.deleteMany({ where: { id: { in: centros } } });
    await prisma.categoriaFinanceira.delete({ where: { id: categoriaInativaId } });
    await limparFixtureFinanceiro(fixture);
    await prisma.$disconnect();
  });

  function cabecalho() {
    return "cnpjCpf,documento,dataEmissao,dataCompetencia,categoriaFinanceira,centroCusto,centroLucro,safra,projeto,contaBancariaAgencia,contaBancariaConta,formaPagamento,numeroParcela,dataVencimento,valorOriginal";
  }

  function csvValido() {
    return [
      cabecalho(),
      `${fornecedorCnpj},NF-CSV-1,2026-08-01,2026-08-01,${categoriaNome},,,,,,,,1,2026-09-01,150.00`,
    ].join("\n");
  }

  test("validarCsv aceita uma linha bem formada sem erros, resolvendo CNPJ e nome da categoria", async () => {
    const linhas = await validarCsv(fixture.sessao, "PAGAR", csvValido());
    expect(linhas).toHaveLength(1);
    expect(linhas[0].erros).toEqual([]);
  });

  test("validarCsv resolve centro de custo pelo código e conta bancária por agência+conta", async () => {
    const csv = [
      cabecalho(),
      `${fornecedorCnpj},NF-CSV-2,2026-08-01,2026-08-01,${categoriaNome},${centroCustoCodigo},,,,${contaAgencia},${contaConta},PIX,1,2026-09-01,200.00`,
    ].join("\n");

    const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
    expect(linhas[0].erros).toEqual([]);
  });

  test("confirmarImportacao com código de centro de custo grava uma linha de rateio de 100%", async () => {
    const csv = [
      cabecalho(),
      `${fornecedorCnpj},NF-CSV-RATEIO,2026-08-01,2026-08-01,${categoriaNome},${centroCustoCodigo},,,,,,,1,2026-09-01,90.00`,
    ].join("\n");
    const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
    expect(linhas[0].erros).toEqual([]);
    const [titulo] = await confirmarImportacao(fixture.sessao, "PAGAR", linhas);
    const rateio = await prisma.rateioTitulo.findMany({ where: { tituloId: titulo.id } });
    expect(rateio).toHaveLength(1);
    expect(rateio[0]).toMatchObject({ dimensao: "CENTRO_CUSTO", centroCustoId });
    expect(Number(rateio[0].percentual)).toBe(100);
  });

  test("validarCsv reporta erro claro quando CNPJ/CPF não é encontrado", async () => {
    const csv = [cabecalho(), `00.000.000/0000-00,NF-CSV-3,2026-08-01,2026-08-01,${categoriaNome},,,,,,,,1,2026-09-01,150.00`].join(
      "\n",
    );

    const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
    expect(linhas[0].erros).toEqual([expect.stringContaining("não encontrado")]);
  });

  test("validarCsv reporta erro claro quando categoria financeira não é encontrada", async () => {
    const csv = [cabecalho(), `${fornecedorCnpj},NF-CSV-4,2026-08-01,2026-08-01,Categoria Inexistente,,,,,,,,1,2026-09-01,150.00`].join(
      "\n",
    );

    const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
    expect(linhas[0].erros).toEqual([expect.stringContaining('Categoria financeira "Categoria Inexistente" não encontrada')]);
  });

  test("validarCsv reporta erro em linha com valor inválido", async () => {
    const csv = [
      cabecalho(),
      `${fornecedorCnpj},NF-CSV-5,2026-08-01,2026-08-01,${categoriaNome},,,,,,,,1,2026-09-01,-10`,
    ].join("\n");

    const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
    expect(linhas[0].erros.length).toBeGreaterThan(0);
  });

  test("confirmarImportacao cria os títulos quando todas as linhas são válidas", async () => {
    const linhas = await validarCsv(fixture.sessao, "PAGAR", csvValido());
    const criados = await confirmarImportacao(fixture.sessao, "PAGAR", linhas);

    expect(criados).toHaveLength(1);
    expect(criados[0].documento).toBe("NF-CSV-1");
  });

  test("confirmarImportacao rejeita tudo (nenhum título é criado) se qualquer linha tiver erro", async () => {
    const linhaValida = (await validarCsv(fixture.sessao, "PAGAR", csvValido()))[0];
    const linhaInvalida = { linha: 3, bruta: { ...linhaValida.bruta, valorOriginal: "-5" }, erros: ["inválido"] };

    const totalAntes = await prisma.titulo.count({ where: { filialId: fixture.filialId } });

    await expect(confirmarImportacao(fixture.sessao, "PAGAR", [linhaValida, linhaInvalida])).rejects.toThrow(
      "Existem linhas inválidas",
    );

    const totalDepois = await prisma.titulo.count({ where: { filialId: fixture.filialId } });
    expect(totalDepois).toBe(totalAntes);
  });

  describe("rateio na célula da dimensão", () => {
    function linhaComCentro(documento: string, centro: string, sep = ",") {
      return [fornecedorCnpj, documento, "2026-08-01", "2026-08-01", categoriaNome, centro, "", "", "", "", "", "", "1", "2026-09-01", "100.00"].join(
        sep,
      );
    }

    test("CSV com ponto e vírgula (Excel em português) e célula entre aspas grava o rateio dividido", async () => {
      const csv = [cabecalho().replaceAll(",", ";"), linhaComCentro("CSV-RAT-1", '"CC-IMP:60;cc-imp2:40%"', ";")].join(
        "\r\n",
      );
      const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
      expect(linhas[0].erros).toEqual([]);
      const [titulo] = await confirmarImportacao(fixture.sessao, "PAGAR", linhas);
      const rateio = await prisma.rateioTitulo.findMany({ where: { tituloId: titulo.id }, orderBy: { percentual: "desc" } });
      expect(rateio.map((r) => [r.centroCustoId, Number(r.percentual)])).toEqual([
        [centroCustoId, 60],
        [centroCusto2Id, 40],
      ]);
    });

    test("CSV com vírgula aceita o ponto e vírgula sem aspas e o decimal com aspas", async () => {
      const csv = [cabecalho(), linhaComCentro("CSV-RAT-2", '"CC-IMP:33,33;CC-IMP2:66,67"')].join("\n");
      const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
      expect(linhas[0].erros).toEqual([]);
    });

    test("soma diferente de 100, valor repetido e código desconhecido aparecem na linha", async () => {
      const csv = [
        cabecalho(),
        linhaComCentro("CSV-RAT-3", "CC-IMP:50;CC-IMP2:40"),
        linhaComCentro("CSV-RAT-4", "CC-IMP:50;cc-imp:50"),
        linhaComCentro("CSV-RAT-5", "CC-IMP:50;XYZ:50"),
        linhaComCentro("CSV-RAT-6", "CC-IMP;CC-IMP2"),
      ].join("\n");
      const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
      expect(linhas.map((l) => l.erros)).toEqual([
        ["Centro de custo: a soma dá 90,00%; precisa dar 100,00%"],
        ["Centro de custo: o mesmo valor aparece duas vezes"],
        ['Centro de custo "XYZ" não encontrado'],
        ["Centro de custo: informe o percentual de cada valor (ex.: LAV:50;POM:50)"],
      ]);
    });

    test("centro de custo e categoria inativos são recusados já na prévia", async () => {
      const csv = [
        cabecalho(),
        linhaComCentro("CSV-RAT-7", "CC-IMP:50;CC-OFF:50"),
        `${fornecedorCnpj},CSV-RAT-8,2026-08-01,2026-08-01,Categoria CSV parada,,,,,,,,1,2026-09-01,100.00`,
      ].join("\n");
      const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
      expect(linhas.map((l) => l.erros)).toEqual([
        ['Centro de custo "CC-OFF" está inativo'],
        ['Categoria financeira "Categoria CSV parada" está inativa'],
      ]);
    });
  });

  describe("colunas fiscais (opcionais)", () => {
    function cabecalhoFiscal() {
      return `${cabecalho()},classificacaoFiscal,tipoComprovante,numeroDocumentoFiscal,serieDocumentoFiscal,chaveAcesso`;
    }

    function linha(documento: string, fiscais: string) {
      return `${fornecedorCnpj},${documento},2026-08-01,2026-08-01,${categoriaNome},,,,,,,,1,2026-09-01,100.00,${fiscais}`;
    }

    test("aceita G/F em minúsculas e grava classificação e comprovante", async () => {
      const csv = [cabecalhoFiscal(), linha("CSV-G", "g,recibo,,,"), linha("CSV-F", "f,nfse,55,A,")].join("\n");

      const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
      expect(linhas.map((l) => l.erros)).toEqual([[], []]);

      const [gerencial, fiscal] = await confirmarImportacao(fixture.sessao, "PAGAR", linhas);
      expect(gerencial.classificacaoFiscal).toBe("GERENCIAL");
      expect(gerencial.tipoComprovante).toBe("RECIBO");
      expect(fiscal.classificacaoFiscal).toBe("FISCAL");
      expect(fiscal.numeroDocumentoFiscal).toBe("55");
      expect(fiscal.serieDocumentoFiscal).toBe("A");
    });

    test("classificação e tipo de comprovante desconhecidos viram erro da linha", async () => {
      const csv = [cabecalhoFiscal(), linha("CSV-X", "talvez,boleto,,,")].join("\n");
      const [resultado] = await validarCsv(fixture.sessao, "PAGAR", csv);
      expect(resultado.erros).toEqual([
        expect.stringContaining('Classificação "talvez" inválida'),
        expect.stringContaining('Tipo de comprovante "boleto" inválido'),
      ]);
    });

    test("sem classificação, recibo de fornecedor sem padrão gerencial é recusado já na validação", async () => {
      const csv = [cabecalhoFiscal(), linha("CSV-R", ",RECIBO,,,")].join("\n");
      const [resultado] = await validarCsv(fixture.sessao, "PAGAR", csv);
      expect(resultado.erros).toEqual([expect.stringContaining("gerencial não pode ser usado em lançamento fiscal")]);
    });

    test("nota repetida dentro do mesmo arquivo derruba a importação inteira", async () => {
      const csv = [cabecalhoFiscal(), linha("CSV-D1", "F,NFSE,900,1,"), linha("CSV-D2", "F,NFSE,900,1,")].join("\n");
      const linhas = await validarCsv(fixture.sessao, "PAGAR", csv);
      const totalAntes = await prisma.titulo.count({ where: { filialId: fixture.filialId } });

      await expect(confirmarImportacao(fixture.sessao, "PAGAR", linhas)).rejects.toThrow(/CSV-D1/);
      expect(await prisma.titulo.count({ where: { filialId: fixture.filialId } })).toBe(totalAntes);
    });
  });
});
