import type { listarAuditoriaParaExport } from "@/server/services/auditoria";
import type { ColunaExport } from "@/lib/export/csv";
import { rotuloAcaoAuditoria, rotuloEntidadeAuditoria } from "@/lib/auditoria/rotulos";
import { formatarDataHora } from "@/lib/auditoria/valores";
import { registroDaAuditoria, textoDasMudancas, type NomesDaAuditoria } from "@/lib/auditoria/mudancas";
import type { FormatoExport } from "@/lib/export/responder";

type LogAuditoria = Awaited<ReturnType<typeof listarAuditoriaParaExport>>["logs"][number];

/** Número de colunas legíveis, as primeiras da lista: o PDF fica só com elas. */
const COLUNAS_DO_PDF = 7;

/**
 * Colunas do export. CSV e Excel levam também o id do registro e o JSON completo (valor anterior/novo); o PDF fica só
 * com as colunas legíveis, que já dizem o que mudou.
 */
export function colunasDoExport(formato: FormatoExport | null, nomes: NomesDaAuditoria): ColunaExport<LogAuditoria>[] {
  const todas: ColunaExport<LogAuditoria>[] = [
    { rotulo: "Data/hora", valor: (l) => formatarDataHora(l.criadoEm) },
    { rotulo: "Usuário", valor: (l) => l.usuario?.nome ?? "" },
    { rotulo: "Filial", valor: (l) => l.filial?.nome ?? "" },
    { rotulo: "Entidade", valor: (l) => rotuloEntidadeAuditoria(l.entidade) },
    { rotulo: "Registro", valor: (l) => registroDaAuditoria(l, nomes).nome },
    { rotulo: "Ação", valor: (l) => rotuloAcaoAuditoria(l.acao) },
    { rotulo: "O que mudou", valor: (l) => textoDasMudancas(l, nomes) },
    { rotulo: "ID do registro", valor: (l) => l.entidadeId },
    { rotulo: "Valor anterior", valor: (l) => (l.valorAnterior ? JSON.stringify(l.valorAnterior) : "") },
    { rotulo: "Valor novo", valor: (l) => (l.valorNovo ? JSON.stringify(l.valorNovo) : "") },
  ];
  return formato === "pdf" ? todas.slice(0, COLUNAS_DO_PDF) : todas;
}
