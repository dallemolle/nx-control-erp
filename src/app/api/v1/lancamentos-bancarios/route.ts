import { executarRotaApi, ErroValidacaoApi, classificacaoDaQuery, paginacaoDaQuery } from "@/server/api/executarRotaApi";
import {
  carregarCadastrosParaResolucao,
  resolverCodigoOpcional,
  resolverContaBancariaOpcional,
} from "@/server/services/resolucaoCadastros";
import { dimensoesParaApi, resolverRateioDaApi, type RateioNaApi } from "@/server/api/rateioDaApi";
import { prisma } from "@/server/db/client";
import { SELECT_RATEIO_COM_CADASTRO } from "@/server/services/rateio";
import { lancamentoManualSchema } from "@/lib/schemas/lancamentoBancario";
import { criarLancamentoManual, listarLancamentosPaginado } from "@/server/services/lancamentoBancario";
import { requirePermission } from "@/server/auth/permissions";

type CorpoLancamento = {
  contaBancariaAgencia: string;
  contaBancariaConta: string;
  data: string;
  tipo: "ENTRADA" | "SAIDA";
  valor: number;
  descricao: string;
  categoriaFinanceira?: string;
  centroCusto?: string;
  centroLucro?: string;
  safra?: string;
  projeto?: string;
  rateio?: RateioNaApi;
  /** Omitida = FISCAL. */
  classificacaoFiscal?: "FISCAL" | "GERENCIAL";
  tipoComprovante?: string;
  numeroComprovante?: string;
};

export async function POST(request: Request): Promise<Response> {
  return executarRotaApi(request, async (sessao) => {
    let corpo: CorpoLancamento;
    try {
      corpo = await request.json();
    } catch {
      throw new ErroValidacaoApi("Corpo da requisição não é um JSON válido", []);
    }

    // "PAGAR" é arbitrário aqui — lançamento não tem contraparte, então mapaContraparte/rotuloContraparte
    // resultantes não são usados; só as demais dimensões (categoria, centros, safra, projeto, conta) importam.
    const cadastros = await carregarCadastrosParaResolucao(sessao, "PAGAR");
    const erros: string[] = [];
    const camposComErroResolucao = new Set<string>();

    const contaBancariaId = resolverContaBancariaOpcional(
      cadastros,
      corpo.contaBancariaAgencia,
      corpo.contaBancariaConta,
      erros,
      camposComErroResolucao,
    );
    if (!contaBancariaId && erros.length === 0) {
      erros.push("Informe a conta bancária (agência e conta)");
    }
    const categoriaFinanceiraId = resolverCodigoOpcional(
      cadastros.mapaCategoria,
      corpo.categoriaFinanceira,
      "Categoria financeira",
      "categoriaFinanceira",
      erros,
      camposComErroResolucao,
    );
    const rateio = resolverRateioDaApi(cadastros, corpo, erros, camposComErroResolucao);

    if (erros.length > 0) {
      throw new ErroValidacaoApi(erros.join("; "), Array.from(camposComErroResolucao));
    }

    const dados = lancamentoManualSchema.parse({
      contaBancariaId,
      data: corpo.data,
      tipo: corpo.tipo,
      valor: corpo.valor,
      descricao: corpo.descricao,
      categoriaFinanceiraId,
      rateioCentroCusto: rateio.CENTRO_CUSTO,
      rateioCentroLucro: rateio.CENTRO_LUCRO,
      rateioSafra: rateio.SAFRA,
      rateioProjeto: rateio.PROJETO,
      classificacaoFiscal: corpo.classificacaoFiscal,
      tipoComprovante: corpo.tipoComprovante,
      numeroComprovante: corpo.numeroComprovante,
    });

    const lancamento = await criarLancamentoManual(sessao, dados);
    const rateios = await prisma.rateioLancamento.findMany({
      where: { lancamentoId: lancamento.id },
      select: SELECT_RATEIO_COM_CADASTRO,
    });
    return Response.json({ ...lancamento, ...dimensoesParaApi(rateios) }, { status: 201 });
  });
}

export async function GET(request: Request): Promise<Response> {
  return executarRotaApi(request, async (sessao) => {
    requirePermission(sessao.perfil, "lancamento:ler");
    const url = new URL(request.url);
    const pagina = await listarLancamentosPaginado(
      sessao.filialId,
      { classificacao: classificacaoDaQuery(url) },
      paginacaoDaQuery(url),
    );
    const itens = pagina.itens.map(({ rateios, baixa, ...lancamento }) => ({
      ...lancamento,
      // Lançamento de baixa não tem rateio próprio: vale o do título.
      ...dimensoesParaApi(lancamento.origem === "BAIXA" && baixa ? baixa.parcela.titulo.rateios : rateios),
    }));
    return Response.json({ ...pagina, itens }, { status: 200 });
  });
}
