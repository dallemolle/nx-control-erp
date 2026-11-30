/**
 * Rateio na importação de títulos por planilha. Código puro, sem banco.
 * A célula da dimensão traz um código (100%) ou pares `código:percentual` separados por `;`.
 * Soma, faixa, casas e repetição são conferidas depois por `problemaDaSoma`.
 */

export type ItemDaCelula = { codigo: string; percentual: number | null };

const EXEMPLO = "LAV:50;POM:50";
const NUMERO = /^\d+(\.\d+)?$/;

export function lerCelulaDeRateio(celula: string | undefined): { itens: ItemDaCelula[]; erro?: string } {
  const partes = (celula ?? "")
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean);
  if (partes.length === 0) return { itens: [] };
  if (partes.length === 1 && !partes[0].includes(":")) return { itens: [{ codigo: partes[0], percentual: null }] };

  const itens: ItemDaCelula[] = [];
  for (const parte of partes) {
    const corte = parte.lastIndexOf(":");
    if (corte < 0) return { itens: [], erro: `informe o percentual de cada valor (ex.: ${EXEMPLO})` };
    const codigo = parte.slice(0, corte).trim();
    const bruto = parte.slice(corte + 1).trim();
    if (!codigo) return { itens: [], erro: `código vazio em "${parte}" (ex.: ${EXEMPLO})` };
    const texto = bruto.replace(/%$/, "").trim().replace(",", ".");
    if (!NUMERO.test(texto)) return { itens: [], erro: `percentual "${bruto}" inválido (use, por exemplo, ${EXEMPLO})` };
    itens.push({ codigo, percentual: Number(texto) });
  }
  return { itens };
}

/**
 * Delimitador do CSV pela linha de cabeçalho (os nomes das colunas não têm `,` nem `;`):
 * só `;` = CSV do Excel em português; o resto, vírgula. Não deixa o `;` do rateio enganar a detecção.
 */
export function delimitadorDoCsv(conteudo: string): "," | ";" {
  const cabecalho = conteudo.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
  return cabecalho.includes(";") && !cabecalho.includes(",") ? ";" : ",";
}
