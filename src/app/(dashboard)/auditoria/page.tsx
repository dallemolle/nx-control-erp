import { requireSessaoAtiva } from "@/server/auth/sessao";
import { requirePermission } from "@/server/auth/permissions";
import {
  listarAuditoria,
  buscarOpcoesFiltroAuditoria,
  LIMITE_EXPORT_AUDITORIA,
  LIMITE_PDF_AUDITORIA,
} from "@/server/services/auditoria";
import { rotuloAcaoAuditoria, rotuloEntidadeAuditoria } from "@/lib/auditoria/rotulos";
import { formatarDataHora } from "@/lib/auditoria/valores";
import { ehCriacao, mudancasDoRegistro, registroDaAuditoria, resumoDoRegistro } from "@/lib/auditoria/mudancas";
import { buscarNomesDaAuditoria } from "@/server/services/auditoriaNomes";
import { BotaoAjuda } from "@/components/ajuda/botao-ajuda";
import { filtroAuditoriaDaUrl, paginaDaUrl, queryStringDoFiltroAuditoria } from "./filtro-auditoria-url";
import { ExportarLinks } from "../_shared/exportar-links";
import { BarraDeFiltrosAuditoria } from "./barra-de-filtros";
import { Paginacao } from "@/components/paginacao";
import { TabelaAuditoria, type LinhaDaAuditoria } from "./tabela-auditoria";

const NUMERO = new Intl.NumberFormat("pt-BR");

function paramCru(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

type SearchParams = {
  entidade?: string | string[];
  acao?: string | string[];
  usuarioId?: string | string[];
  filialId?: string | string[];
  dataDe?: string | string[];
  dataAte?: string | string[];
  pagina?: string | string[];
};

export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sessao = await requireSessaoAtiva();
  requirePermission(sessao.perfil, "auditoria:ler");

  const sp = await searchParams;
  const get = (campo: string) => paramCru((sp as Record<string, string | string[] | undefined>)[campo]);
  const filtro = filtroAuditoriaDaUrl(get);
  const pagina = paginaDaUrl(get);
  const filtroAtivo = Object.values(filtro).some((valor) => valor !== undefined);

  const [{ logs, totalPaginas }, opcoes] = await Promise.all([
    listarAuditoria(sessao, filtro, pagina),
    buscarOpcoesFiltroAuditoria(sessao),
  ]);

  // Sempre a empresa da sessão: nunca um id vindo da URL.
  const nomes = await buscarNomesDaAuditoria(sessao.empresaId, logs);
  const linhas: LinhaDaAuditoria[] = logs.map((log) => ({
    id: log.id,
    dataHora: formatarDataHora(log.criadoEm),
    usuario: log.usuario?.nome ?? "—",
    filial: log.filial?.nome ?? "—",
    entidade: rotuloEntidadeAuditoria(log.entidade),
    acao: rotuloAcaoAuditoria(log.acao),
    entidadeId: log.entidadeId,
    registro: registroDaAuditoria(log, nomes),
    resumo: resumoDoRegistro(log, nomes),
    mudancas: mudancasDoRegistro(log, nomes),
    criacao: ehCriacao(log),
  }));

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-1">
          <h1 className="text-lg font-semibold">Auditoria</h1>
          <BotaoAjuda tela="auditoria" />
        </div>
        <p className="text-sm text-muted-foreground">Alterações registradas nesta empresa.</p>
      </div>

      <BarraDeFiltrosAuditoria opcoes={opcoes} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <ExportarLinks baseHref="/auditoria/export" queryString={queryStringDoFiltroAuditoria(get)} />
        <p className="text-xs text-muted-foreground">
          PDF: até {NUMERO.format(LIMITE_PDF_AUDITORIA)} registros mais recentes · CSV e Excel: até{" "}
          {NUMERO.format(LIMITE_EXPORT_AUDITORIA)}
        </p>
      </div>

      <TabelaAuditoria linhas={linhas} filtroAtivo={filtroAtivo} />

      <Paginacao pagina={pagina} totalPaginas={totalPaginas} />
    </div>
  );
}
