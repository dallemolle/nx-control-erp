/** Lógica pura do campo de rateio por dimensão (sem React): estado das linhas, rodapé, prévia e serialização. */
import { dividirPorRateio, type LinhaRateio } from "@/lib/financeiro/rateio";

/** Linha em edição: o percentual fica como texto digitado ("33,33"). */
export type LinhaEditavel = { id: string; percentual: string };

export type OpcaoRateio = { id: string; nome: string; ativo?: boolean };

/** Texto digitado em número; vazio ou ilegível = NaN. Aceita vírgula. */
function lerPercentual(texto: string): number {
  const t = texto.trim().replace(",", ".");
  return t === "" ? NaN : Number(t);
}

/** Percentual em centésimos inteiros (texto ilegível = 0): a soma nunca passa por float. */
function centesimosDe(texto: string): number {
  const p = lerPercentual(texto);
  return Number.isFinite(p) ? Math.round(p * 100) : 0;
}

function formatarCentesimos(c: number): string {
  return (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function percentualParaCampo(p: number): string {
  return String(p).replace(".", ",");
}

/** Sem valor gravado: uma linha vazia de 100% (o select simples). Com valor: uma linha por valor. */
export function linhasIniciais(atual: LinhaRateio[] | null | undefined): LinhaEditavel[] {
  if (!atual || atual.length === 0) return [{ id: "", percentual: "100" }];
  return atual.map((l) => ({ id: l.id, percentual: percentualParaCampo(l.percentual) }));
}

export function estadoDoRodape(linhas: LinhaEditavel[]): { tipo: "ok" | "falta" | "passa"; texto: string } {
  const total = linhas.reduce((soma, l) => soma + centesimosDe(l.percentual), 0);
  if (total === 10000) return { tipo: "ok", texto: "Total: 100,00%" };
  if (total < 10000) return { tipo: "falta", texto: `Faltam ${formatarCentesimos(10000 - total)}%` };
  return { tipo: "passa", texto: `Passou ${formatarCentesimos(total - 10000)}%` };
}

/**
 * JSON `[{ id, percentual }]` do campo escondido. Linha sem valor escolhido some (select vazio manda `[]`).
 * Percentual ilegível segue como texto, para o servidor recusar com mensagem em vez de o cliente engolir.
 */
export function serializarRateio(linhas: LinhaEditavel[]): string {
  const lista = linhas
    .filter((l) => l.id !== "")
    .map((l) => {
      const p = lerPercentual(l.percentual);
      return { id: l.id, percentual: Number.isFinite(p) ? p : l.percentual };
    });
  return JSON.stringify(lista);
}

/** Valor em reais de cada linha (mesma ordem). Sem total ou com soma diferente de 100%: null. */
export function previaDasLinhas(linhas: LinhaEditavel[], valorTotal: number | undefined): number[] | null {
  if (valorTotal === undefined || !Number.isFinite(valorTotal)) return null;
  if (estadoDoRodape(linhas).tipo !== "ok") return null;
  const partes = dividirPorRateio(
    Math.round(valorTotal * 100),
    linhas.map((l, i) => ({ id: String(i), percentual: centesimosDe(l.percentual) / 100 })),
  );
  return linhas.map((_, i) => (partes.get(String(i)) ?? 0) / 100);
}

/** Inativo só fica na lista se já estava gravado (marcado); o chamador não precisa marcar nada. */
export function opcoesParaRateio(
  opcoes: OpcaoRateio[],
  idsAtuais: string[],
  inativo: "inativo" | "inativa",
): { id: string; nome: string }[] {
  return opcoes
    .filter((o) => o.ativo !== false || idsAtuais.includes(o.id))
    .map((o) => ({ id: o.id, nome: o.ativo === false ? `${o.nome} (${inativo})` : o.nome }));
}
