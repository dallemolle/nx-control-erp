import type { DefinicaoCampo } from "./campos";

/** Formatação dos valores da Auditoria conforme o tipo do campo (ver `campos.ts`). Referências são resolvidas fora daqui. */

const VAZIO = "—";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Sao_Paulo",
});

/** Data e hora no fuso de Brasília (mesmo formato da coluna "Quando" da Auditoria). */
export function formatarDataHora(valor: Date | string): string {
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  return dataHora.format(d).replace(",", "");
}

function formatarDataUtc(valor: unknown): string {
  const d = new Date(valor as string);
  if (Number.isNaN(d.getTime())) return String(valor);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

function paraNumero(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : Number(valor);
  return typeof valor !== "boolean" && valor !== "" && Number.isFinite(n) ? n : null;
}

function textoSimples(valor: unknown): string {
  if (Array.isArray(valor) && valor.every((v) => v === null || typeof v !== "object")) return valor.join(", ");
  return typeof valor === "object" ? JSON.stringify(valor) : String(valor);
}

export function formatarValorDoCampo(valor: unknown, definicao: DefinicaoCampo): string {
  if (valor === null || valor === undefined || valor === "") return VAZIO;
  switch (definicao.tipo) {
    case "moeda": {
      const n = paraNumero(valor);
      return n === null ? textoSimples(valor) : moeda.format(n).replace(/ /g, " ");
    }
    case "kg": {
      const n = paraNumero(valor);
      return n === null ? textoSimples(valor) : `${decimal.format(n)} kg`;
    }
    case "percentual": {
      const n = paraNumero(valor);
      return n === null ? textoSimples(valor) : `${decimal.format(definicao.fracao ? n * 100 : n)}%`;
    }
    case "numero": {
      const n = paraNumero(valor);
      return n === null ? textoSimples(valor) : decimal.format(n);
    }
    case "booleano":
      return valor === true || valor === "true" ? "Sim" : "Não";
    case "data":
      return formatarDataUtc(valor);
    case "dataHora":
      return formatarDataHora(valor as Date | string);
    case "opcao": {
      const codigo = String(valor);
      const opcoes = definicao.opcoes;
      return opcoes && Object.hasOwn(opcoes, codigo) ? opcoes[codigo] : codigo;
    }
    default:
      return textoSimples(valor);
  }
}
