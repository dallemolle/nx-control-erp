import { describe, expect, test } from "vitest";
import { definicaoDoCampo, rotuloPorPalavras } from "./campos";

/** Cada campo que a Auditoria grava: banco de dev em 2026-11-29 e leitura das chamadas de `registrarAuditoria`. */
const lista = (entidade: string, campos: string) => campos.split(",").map((campo): [string, string] => [entidade, campo]);

const CAMPOS_CONHECIDOS: [string, string][] = [
  ...lista(
    "Cliente",
    "nome,email,cnpjCpf,contato,telefone,conta,agencia,bancoId,titularConta,meioPagamento,tipoContaTerceiro,chavePix,tipoChavePix,municipio,canalVenda,enderecoEntrega,retiraNaPropriedade,classificacaoFiscalPadrao,ativo",
  ),
  ...lista(
    "Fornecedor",
    "nome,email,cnpjCpf,contato,telefone,chavePix,tipoChavePix,meioPagamento,conta,agencia,bancoId,titularConta,tipoContaTerceiro,municipio,classificacaoFiscalPadrao,ativo",
  ),
  ...lista("Banco", "codigo,nome"),
  ...lista("CategoriaFinanceira", "nome,tipo,parentId,naoOperacional,ativo"),
  ...lista("CentroCusto", "nome,codigo,parentId,ativo"),
  ...lista("CentroLucro", "nome,codigo,ativo"),
  ...lista("Safra", "nome,status,dataFim,dataInicio,ativo"),
  ...lista("Projeto", "nome,codigo,status,ativo"),
  ...lista("ContaBancaria", "tipo,conta,moeda,agencia,bancoId,saldoInicial,ativo"),
  ...lista(
    "Titulo",
    "tipo,parcelas,documento,classificacaoFiscal,fornecedorId,clienteId,dataEmissao,dataCompetencia,categoriaFinanceiraId,centroCustoId,centroLucroId,safraId,projetoId,rateioCentroCusto,rateioCentroLucro,rateioSafra,rateioProjeto,contaBancariaId,formaPagamento,tipoComprovante,numeroDocumentoFiscal,serieDocumentoFiscal,chaveAcesso,dataEmissaoDocumentoFiscal,motivoSemDocumento,motivoReclassificacao",
  ),
  ...lista("Parcela", "status,dataVencimento,novasParcelas,data,baixaRecebimentoId,baixaTaxaId"),
  ...lista(
    "Baixa",
    "parcelaId,valorPago,statusAprovacao,lancamentoBancarioId,motivoRejeicao,motivoEstorno,lancamentos,dispensadaEm,motivoDispensa",
  ),
  ...lista("Anexo", "tituloId,nomeArquivo"),
  ...lista("Filial", "cnpj,nome,cnpjCpf,ativo"),
  ...lista("UsuarioEmpresaFilial", "temAcesso,podeAlterar,filialId"),
  ...lista("UsuarioEmpresa", "email,perfil,usuarioId,ativo"),
  ...lista("Usuario", "email,trocarSenha"),
  ...lista("ApiKey", "usuarioId,nome,prefixo,expiraEm,revogadaEm"),
  ...lista(
    "LancamentoBancario",
    "data,tipo,valor,origem,filialId,descricao,usuarioId,contaBancariaId,categoriaFinanceiraId,safraId,projetoId,centroCustoId,centroLucroId,conciliado,tipoComprovante,numeroComprovante,classificacaoFiscal,contaOrigemId,contaDestinoId,transferenciaId,motivo,lancamentos,id,baixaId,grupoConciliacaoId,criadoEm",
  ),
  ...lista("SaldoBancarioInformado", "contaBancariaId,data,saldo"),
  ...lista(
    "CenarioEstrategico",
    "taxaJurosAnual,crescimentoCustos,crescimentoReceita,capexPercentualReceita,novoEndividamentoAnual",
  ),
  ...lista("Orcamento", "valor"),
  ...lista("OrcamentoSafra", "valor"),
  ...lista("Conciliacao", "status,lancamentoBancarioId,linhaIds,lancamentoIds,grupoConciliacaoId"),
  ...lista("GrupoConciliacao", "linhaIds,totalLinhas,lancamentoIds,totalLancamentos,lancamentoDiferencaId"),
  ...lista("ExtratoImportado", "linhasNovas,nomeArquivo,totalLinhas,contaBancariaId,linhasIgnoradas"),
  ...lista(
    "Empresa",
    "razaoSocial,corPrimaria,ativo,cnpj,moedaPadrao,nomeFantasia,tema,cnpjCpf,exigirAprovacaoPorOutro",
  ),
  ...lista("Fruta", "nome,custoPadraoKg,exigeBranqueamento,ativo"),
  ...lista("Insumo", "nome,unidade,custoUnitario,ativo"),
  ...lista(
    "Produto",
    "codigo,descricao,categoria,frutaId,conservacao,validadeDias,precoReferenciaKg,armazenamento,unidadeComercial,fatorUnidadeKg,textoEtiqueta,diasLiberacaoVencido,ativo",
  ),
  ...lista("Talhao", "nome,frutaId,areaHa,anoPlantio,espacamento,observacao,ativo"),
  ...lista("LocalArmazenamento", "nome,tipo,temperatura,capacidadeKg,ativo"),
  ...lista(
    "ConfiguracaoProducao",
    "toleranciaBalancoMassa,categoriaCompraFrutoId,prazoPagamentoProdutorDias,registroAdepara,enderecoEtiqueta,alertaVencimentoCongeladoDias,alertaVencimentoResfriadoDias,branqueamentoTemperaturaMinC,branqueamentoTempoMinS,categoriaVendaId,contaRecebimentoPadraoId,contaCaixaPadraoId",
  ),
  ...lista("RecepcaoFruto", "lote,origem,precoKg,tituloId,liquidoKg,valorTotal,status,motivo,qualidade,documento,observacao"),
  ...lista("AjusteEstoque", "lote,motivo,observacao,quantidadeKg,estornado"),
  ...lista("Lote", "localId,saldoKg,localDestinoId,kg,loteDestino,loteCriado,liberadoAte,motivo,familia"),
  ...lista(
    "OperadoraCartao",
    "nome,cnpjCpf,contaBancariaId,categoriaTaxaId,fornecedorId,clienteId,condicoes,ativo",
  ),
  ...lista(
    "PedidoVenda",
    "numero,clienteId,formaPagamento,condicaoPagamento,parcelas,cartao,tituloTaxaId,valor,itens,tituloId,baixaAutomaticaId,status,motivo,lancamentosApagados,observacao",
  ),
  ...lista("Entrega", "dataPrevista,endereco,responsavel,observacao,status,dataRealizada,recebidoPor"),
  ...lista(
    "OrdemProducao",
    "numero,data,frutaId,responsavel,branqueamentoTemperaturaC,branqueamentoTempoS,aguaLitros,carocoResiduoKg,perdaKg,observacao,lote,quantidadeKg,custoKg,motivoLiberacaoVencido,produto,embalagens,local,insumo,quantidade,custoUnitario,status,custo,rateio,rendimento,balanco,branqueamento,confirmouVerificar,motivo,custoKgPolpa,consumosEstornados,polpasZeradas",
  ),
];

describe("definicaoDoCampo", () => {
  test("campo da entidade traz rótulo, tipo e conhecido", () => {
    expect(definicaoDoCampo("Fruta", "custoPadraoKg")).toEqual({
      rotulo: "Custo padrão (kg)",
      tipo: "moeda",
      conhecido: true,
    });
  });

  test("campo da entidade vence o comum e o comum vale para as demais", () => {
    expect(definicaoDoCampo("Titulo", "parcelas")).toMatchObject({ rotulo: "Nº de parcelas", tipo: "numero" });
    expect(definicaoDoCampo("Cliente", "nome").rotulo).toBe("Nome");
  });

  test("id de outra entidade vira referência com a chave do resolvedor", () => {
    expect(definicaoDoCampo("Cliente", "bancoId")).toMatchObject({ tipo: "referencia", entidade: "Banco" });
    expect(definicaoDoCampo("Conciliacao", "linhaIds")).toMatchObject({
      tipo: "listaDeReferencias",
      entidade: "LinhaExtrato",
    });
    expect(definicaoDoCampo("CategoriaFinanceira", "parentId")).toMatchObject({ entidade: "CategoriaFinanceira" });
    expect(definicaoDoCampo("CentroCusto", "parentId")).toMatchObject({ entidade: "CentroCusto" });
  });

  test("condições da operadora e tema da empresa são objetos com filhos", () => {
    const condicoes = definicaoDoCampo("OperadoraCartao", "condicoes");
    expect(condicoes).toMatchObject({ tipo: "objeto", chave: ["modalidade", "parcelasDe"] });
    expect(Object.keys(condicoes.campos ?? {})).toEqual(
      expect.arrayContaining(["modalidade", "parcelasDe", "parcelasAte", "taxaPercentual", "prazoDias"]),
    );
    expect(condicoes.campos?.taxaPercentual.tipo).toBe("percentual");
    const cores = definicaoDoCampo("Empresa", "tema").campos?.cores.campos;
    expect(cores?.claro.rotulo).toBe("Cores claras");
    expect(cores?.escuro.rotulo).toBe("Cores escuras");
    expect(cores?.claro.campos?.primaria).toMatchObject({ rotulo: "Primária", tipo: "cor" });
  });

  test("campo inventado cai no nome em palavras, como texto, e não é conhecido", () => {
    expect(definicaoDoCampo("Fruta", "campoInventado")).toEqual({
      rotulo: "campo inventado",
      tipo: "texto",
      conhecido: false,
    });
  });

  test("entidade e campo com nome de propriedade do Object não quebram", () => {
    expect(definicaoDoCampo("constructor", "toString").conhecido).toBe(false);
  });

  test("rotuloPorPalavras separa as palavras do camelCase", () => {
    expect(rotuloPorPalavras("custoPadraoKg")).toBe("custo padrao kg");
  });

  test("todo campo gravado na Auditoria tem definição", () => {
    const semDefinicao = CAMPOS_CONHECIDOS.filter(([entidade, campo]) => !definicaoDoCampo(entidade, campo).conhecido);
    expect(semDefinicao).toEqual([]);
  });
});
