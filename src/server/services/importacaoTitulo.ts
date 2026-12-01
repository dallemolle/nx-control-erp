import * as Papa from "papaparse";
import { prisma } from "@/server/db/client";
import {
  CAMPO_RATEIO,
  ROTULO_DIMENSAO,
  problemaDaSoma,
  type DimensaoRateio,
  type LinhaRateio,
} from "@/lib/financeiro/rateio";
import { delimitadorDoCsv, lerCelulaDeRateio } from "@/lib/financeiro/rateioDaPlanilha";
import { tituloSchema } from "@/lib/schemas/titulo";
import { criarTitulo } from "@/server/services/titulo";
import {
  carregarCadastrosParaResolucao,
  normalizarChave,
  resolverContraparte,
  resolverCategoriaFinanceira,
  resolverContaBancariaOpcional,
  type CadastrosParaResolucao,
} from "@/server/services/resolucaoCadastros";
import {
  normalizarChaveAcesso,
  resolverClassificacao,
  validarComprovante,
} from "@/server/services/classificacaoFiscal";
import { TIPO_COMPROVANTE } from "@/lib/schemas/enums";
import type { SessaoAtiva } from "@/server/auth/sessao";
import type { ClassificacaoFiscal, TipoComprovante, TipoTitulo } from "@prisma/client";

export type LinhaImportacao = {
  linha: number;
  bruta: Record<string, string>;
  erros: string[];
};

const CLASSIFICACAO_POR_SIGLA: Record<string, ClassificacaoFiscal> = {
  FISCAL: "FISCAL",
  F: "FISCAL",
  GERENCIAL: "GERENCIAL",
  G: "GERENCIAL",
};

/** Aceita FISCAL/GERENCIAL/F/G sem diferenciar maiúsculas; vazio = omitida. */
function classificacaoDaPlanilha(
  valor: string | undefined,
  erros: string[],
  camposComErro: Set<string>,
): ClassificacaoFiscal | undefined {
  const normalizado = valor?.trim().toUpperCase();
  if (!normalizado) return undefined;
  const classificacao = CLASSIFICACAO_POR_SIGLA[normalizado];
  if (!classificacao) {
    erros.push(`Classificação "${valor}" inválida — use FISCAL ou GERENCIAL`);
    camposComErro.add("classificacaoFiscal");
  }
  return classificacao;
}

function tipoComprovanteDaPlanilha(
  valor: string | undefined,
  erros: string[],
  camposComErro: Set<string>,
): TipoComprovante | undefined {
  const normalizado = valor?.trim().toUpperCase();
  if (!normalizado) return undefined;
  if (!(TIPO_COMPROVANTE as readonly string[]).includes(normalizado)) {
    erros.push(`Tipo de comprovante "${valor}" inválido — use um de: ${TIPO_COMPROVANTE.join(", ")}`);
    camposComErro.add("tipoComprovante");
    return undefined;
  }
  return normalizado as TipoComprovante;
}

const INATIVO: Record<DimensaoRateio, string> = {
  CENTRO_CUSTO: "inativo",
  CENTRO_LUCRO: "inativo",
  SAFRA: "inativa",
  PROJETO: "inativo",
};

/**
 * Célula de uma dimensão -> linhas de rateio. Código sozinho = 100%; `LAV:50;POM:50` = dividido.
 * Código desconhecido ou inativo, formato inválido e soma/faixa/repetição (`problemaDaSoma`) vão para `erros`.
 */
function resolverRateioDaCelula(
  cadastros: CadastrosParaResolucao,
  mapa: Map<string, string>,
  dimensao: DimensaoRateio,
  celula: string | undefined,
  erros: string[],
  camposComErro: Set<string>,
): LinhaRateio[] {
  const rotulo = ROTULO_DIMENSAO[dimensao];
  const campo = CAMPO_RATEIO[dimensao];
  const antes = erros.length;
  const falhou = () => {
    camposComErro.add(campo);
    return [];
  };

  // A célula inteira que é um código cadastrado vale 100% (nome de safra pode ter ":" ou ";").
  const inteira = (celula ?? "").trim();
  const direto = inteira ? mapa.get(normalizarChave(inteira)) : undefined;
  let itens: { codigo: string; id: string | undefined; percentual: number }[];
  if (direto) {
    itens = [{ codigo: inteira, id: direto, percentual: 100 }];
  } else {
    const lida = lerCelulaDeRateio(celula);
    if (lida.erro) {
      erros.push(`${rotulo}: ${lida.erro}`);
      return falhou();
    }
    itens = lida.itens.map((i) => ({
      codigo: i.codigo,
      id: mapa.get(normalizarChave(i.codigo)),
      percentual: i.percentual ?? 100,
    }));
  }

  for (const item of itens) {
    if (!item.id) erros.push(`${rotulo} "${item.codigo}" não encontrado`);
    else if (cadastros.inativos.has(item.id)) erros.push(`${rotulo} "${item.codigo}" está ${INATIVO[dimensao]}`);
  }
  if (erros.length > antes) return falhou();

  const linhas = itens.map((i) => ({ id: i.id!, percentual: i.percentual }));
  const problema = problemaDaSoma(linhas);
  if (problema) {
    erros.push(`${rotulo}: ${problema}`);
    return falhou();
  }
  return linhas;
}

async function construirResolvedor(sessao: SessaoAtiva, tipo: TipoTitulo) {
  const cadastros = await carregarCadastrosParaResolucao(sessao, tipo);

  function resolverLinha(bruta: Record<string, string>): {
    dados: Record<string, unknown>;
    erros: string[];
    camposComErroResolucao: Set<string>;
  } {
    const erros: string[] = [];
    const camposComErroResolucao = new Set<string>();

    // Passa o nome de campo interno do schema (não o rótulo da API) — é o que
    // a filtragem de duplicidade abaixo (`camposComErroResolucao.has(...)`) espera.
    const contraparteId = resolverContraparte(
      cadastros,
      bruta.cnpjCpf ?? "",
      erros,
      camposComErroResolucao,
      "contraparteId",
    );
    const categoriaFinanceiraId = resolverCategoriaFinanceira(
      cadastros,
      bruta.categoriaFinanceira ?? "",
      erros,
      camposComErroResolucao,
      "categoriaFinanceiraId",
    );
    const rateio = (mapa: Map<string, string>, dimensao: DimensaoRateio, celula: string | undefined) =>
      resolverRateioDaCelula(cadastros, mapa, dimensao, celula, erros, camposComErroResolucao);
    const rateioCentroCusto = rateio(cadastros.mapaCentroCusto, "CENTRO_CUSTO", bruta.centroCusto);
    const rateioCentroLucro = rateio(cadastros.mapaCentroLucro, "CENTRO_LUCRO", bruta.centroLucro);
    const rateioSafra = rateio(cadastros.mapaSafra, "SAFRA", bruta.safra);
    const rateioProjeto = rateio(cadastros.mapaProjeto, "PROJETO", bruta.projeto);
    const contaBancariaId = resolverContaBancariaOpcional(
      cadastros,
      bruta.contaBancariaAgencia,
      bruta.contaBancariaConta,
      erros,
      camposComErroResolucao,
    );

    // Inativo seria recusado só no Confirmar, sem a linha: avisa já na prévia.
    if (contraparteId && cadastros.inativos.has(contraparteId)) {
      erros.push(`${cadastros.rotuloContraparte} com CNPJ/CPF "${(bruta.cnpjCpf ?? "").trim()}" está inativo`);
      camposComErroResolucao.add("contraparteId");
    }
    if (categoriaFinanceiraId && cadastros.inativos.has(categoriaFinanceiraId)) {
      erros.push(`Categoria financeira "${(bruta.categoriaFinanceira ?? "").trim()}" está inativa`);
      camposComErroResolucao.add("categoriaFinanceiraId");
    }
    if (contaBancariaId && cadastros.inativos.has(contaBancariaId)) {
      erros.push(
        `Conta bancária ${(bruta.contaBancariaAgencia ?? "").trim()}/${(bruta.contaBancariaConta ?? "").trim()} está inativa`,
      );
      camposComErroResolucao.add("contaBancariaId");
    }

    // Colunas fiscais são opcionais: planilhas antigas (sem elas) continuam válidas.
    const classificacaoFiscal = classificacaoDaPlanilha(bruta.classificacaoFiscal, erros, camposComErroResolucao);
    const tipoComprovante = tipoComprovanteDaPlanilha(bruta.tipoComprovante, erros, camposComErroResolucao);
    const numeroDocumentoFiscal = bruta.numeroDocumentoFiscal?.trim() || undefined;
    const serieDocumentoFiscal = bruta.serieDocumentoFiscal?.trim() || undefined;
    const chaveAcesso = bruta.chaveAcesso ? normalizarChaveAcesso(bruta.chaveAcesso) || undefined : undefined;

    // Classificação informada é validada pelo schema; omitida, vale o padrão da contraparte.
    if (!classificacaoFiscal && contraparteId && !camposComErroResolucao.has("tipoComprovante")) {
      const resolvida = resolverClassificacao(undefined, cadastros.classificacaoPadraoPorContraparte.get(contraparteId));
      for (const erro of validarComprovante({
        classificacaoFiscal: resolvida,
        tipoComprovante: tipoComprovante ?? null,
        numeroDocumentoFiscal: numeroDocumentoFiscal ?? null,
        serieDocumentoFiscal: serieDocumentoFiscal ?? null,
        chaveAcesso: chaveAcesso ?? null,
      })) {
        erros.push(erro.mensagem);
        camposComErroResolucao.add(erro.campo);
      }
    }

    const dados = {
      contraparteId,
      documento: bruta.documento,
      dataEmissao: bruta.dataEmissao,
      dataCompetencia: bruta.dataCompetencia,
      categoriaFinanceiraId,
      rateioCentroCusto,
      rateioCentroLucro,
      rateioSafra,
      rateioProjeto,
      contaBancariaId,
      formaPagamento: bruta.formaPagamento,
      classificacaoFiscal,
      tipoComprovante,
      numeroDocumentoFiscal,
      serieDocumentoFiscal,
      chaveAcesso,
      parcelas: [
        {
          numero: bruta.numeroParcela || "1",
          dataVencimento: bruta.dataVencimento,
          valorOriginal: bruta.valorOriginal,
        },
      ],
    };

    return { dados, erros, camposComErroResolucao };
  }

  return { resolverLinha };
}

export async function validarCsv(
  sessao: SessaoAtiva,
  tipo: TipoTitulo,
  conteudoCsv: string,
): Promise<LinhaImportacao[]> {
  // Sem BOM (o "CSV UTF-8" do Excel grava um, que grudaria no nome da primeira coluna) e com o delimitador
  // do cabeçalho: o ";" do rateio dentro das células enganaria a detecção automática.
  const conteudo = conteudoCsv.replace(/^﻿/, "");
  const resultado = Papa.parse<Record<string, string>>(conteudo, {
    header: true,
    skipEmptyLines: true,
    delimiter: delimitadorDoCsv(conteudo),
  });
  const { resolverLinha } = await construirResolvedor(sessao, tipo);

  return resultado.data.map((bruta, indice) => {
    const { dados, erros: errosResolucao, camposComErroResolucao } = resolverLinha(bruta);
    const parsed = tituloSchema.safeParse(dados);
    const errosSchema = parsed.success
      ? []
      : parsed.error.issues
          .filter((issue) => !camposComErroResolucao.has(String(issue.path[0])))
          .map((issue) => issue.message);
    return { linha: indice + 2, bruta, erros: [...errosResolucao, ...errosSchema] };
  });
}

export async function confirmarImportacao(sessao: SessaoAtiva, tipo: TipoTitulo, linhas: LinhaImportacao[]) {
  if (linhas.length === 0) {
    throw new Error("Nenhuma linha para importar");
  }
  if (linhas.some((linha) => linha.erros.length > 0)) {
    throw new Error("Existem linhas inválidas — corrija ou remova antes de importar");
  }

  const { resolverLinha } = await construirResolvedor(sessao, tipo);

  return prisma.$transaction(async (tx) => {
    const criados = [];
    for (const linha of linhas) {
      const { dados, erros } = resolverLinha(linha.bruta);
      if (erros.length > 0) {
        throw new Error("Existem linhas inválidas — corrija ou remova antes de importar");
      }
      const dadosValidados = tituloSchema.parse(dados);
      criados.push(await criarTitulo(sessao, tipo, dadosValidados, tx));
    }
    return criados;
  });
}
