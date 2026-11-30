import { requireSessaoAtiva } from "@/server/auth/sessao";
import { podeExecutar } from "@/server/auth/permissions";
import {
  buscarOpcoesFiltroAuditoria,
  listarAuditoriaParaExport,
  LIMITE_EXPORT_AUDITORIA,
  LIMITE_PDF_AUDITORIA,
  type FiltroAuditoria,
} from "@/server/services/auditoria";
import type { SessaoAtiva } from "@/server/auth/sessao";
import { formatoExportDaUrl, responderExport } from "@/lib/export/responder";
import { cabecalhoDoRelatorio } from "@/server/export/cabecalhoDoRelatorio";
import { rotuloAcaoAuditoria, rotuloEntidadeAuditoria } from "@/lib/auditoria/rotulos";
import { buscarNomesDaAuditoria } from "@/server/services/auditoriaNomes";
import { filtroAuditoriaDaUrl } from "../filtro-auditoria-url";
import { colunasDoExport } from "./colunas";

const NUMERO = new Intl.NumberFormat("pt-BR");

/** O dia do filtro é o de Brasília (o "até" termina às 02:59 UTC do dia seguinte). */
const DIA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });

export async function GET(request: Request) {
  const sessao = await requireSessaoAtiva();
  if (!podeExecutar(sessao.perfil, "auditoria:ler")) {
    return new Response("Acesso negado", { status: 403 });
  }

  const url = new URL(request.url);
  const filtro = filtroAuditoriaDaUrl((campo) => url.searchParams.get(campo) ?? undefined);
  const formato = url.searchParams.get("formato");
  const ehPdf = formatoExportDaUrl(formato) === "pdf";
  const limite = ehPdf ? LIMITE_PDF_AUDITORIA : LIMITE_EXPORT_AUDITORIA;
  const { logs, total } = await listarAuditoriaParaExport(sessao, filtro, limite);
  const nomes = await buscarNomesDaAuditoria(sessao.empresaId, logs);

  return responderExport(logs, colunasDoExport(ehPdf ? "pdf" : "csv", nomes), {
    nomeArquivo: "auditoria",
    nomeAba: "Auditoria",
    formato,
    cabecalhoPdf: async () =>
      cabecalhoDoRelatorio(sessao, {
        titulo: "Auditoria",
        consolidado: true,
        filtros: await descreverFiltro(sessao, filtro),
        avisos:
          total > logs.length
            ? [
                `Mostrando os ${NUMERO.format(logs.length)} registros mais recentes de ${NUMERO.format(total)}. ` +
                  "Para o restante, filtre por período ou exporte em Excel/CSV.",
              ]
            : [],
      }),
  });
}

/** Usuário e filial chegam como id na URL — o PDF mostra o nome. */
async function descreverFiltro(sessao: SessaoAtiva, filtro: FiltroAuditoria): Promise<(string | null)[]> {
  const opcoes = filtro.usuarioId || filtro.filialId ? await buscarOpcoesFiltroAuditoria(sessao) : null;
  const nomeDe = (lista: { id: string; nome: string }[] | undefined, id: string) =>
    lista?.find((item) => item.id === id)?.nome ?? id;

  return [
    filtro.entidade ? `Entidade: ${rotuloEntidadeAuditoria(filtro.entidade)}` : null,
    filtro.acao ? `Ação: ${rotuloAcaoAuditoria(filtro.acao)}` : null,
    filtro.usuarioId ? `Usuário: ${nomeDe(opcoes?.usuarios, filtro.usuarioId)}` : null,
    filtro.filialId ? `Filial: ${nomeDe(opcoes?.filiais, filtro.filialId)}` : null,
    filtro.dataDe ? `De: ${DIA.format(filtro.dataDe)}` : null,
    filtro.dataAte ? `Até: ${DIA.format(filtro.dataAte)}` : null,
  ];
}
