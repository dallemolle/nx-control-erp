import { definicaoDoCampo, rotuloPorPalavras, type DefinicaoCampo } from "./campos";
import { formatarValorDoCampo } from "./valores";

/**
 * Transforma o valor anterior/novo de um log da Auditoria em mudanças legíveis: campo com rótulo, valores formatados
 * pelo tipo, referências trocadas por nomes e objetos aninhados achatados ("Débito · Taxa"). Funções puras: os nomes
 * já vêm resolvidos em `NomesDaAuditoria`.
 */

export type LogParaLeitura = {
  entidade: string;
  entidadeId: string;
  acao: string;
  valorAnterior: unknown;
  valorNovo: unknown;
};

export type NomesDaAuditoria = {
  /** Chave de resolvedor → id → nome. */
  nomes: Record<string, Record<string, string>>;
  /** Chave de resolvedor → id → href. */
  links: Record<string, Record<string, string>>;
};

export type ItemDaMudanca = { id: string; nome: string };

export type Mudanca = {
  rotulo: string;
  /** `null` = sem coluna "Antes" (criação). */
  antes: string | null;
  depois: string;
  /** Só em `listaDeReferencias`. */
  itens?: { antes: ItemDaMudanca[]; depois: ItemDaMudanca[] };
};

export type RegistroDaAuditoria = { nome: string; excluido: boolean; link?: string };

const VAZIO = "—";
const EXCLUIDO = "(excluído)";
const SEPARADOR = " · ";

type Objeto = Record<string, unknown>;

function comoObjeto(valor: unknown): Objeto | null {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor) ? (valor as Objeto) : null;
}

function temValor(valor: unknown): boolean {
  return valor !== null && valor !== undefined;
}

function iguais(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function juntar(prefixo: string, filho: string): string {
  return prefixo ? `${prefixo}${SEPARADOR}${filho}` : filho;
}

/** A conciliação é gravada com o id da linha do extrato. */
export function entidadeDoRegistro(entidade: string): string {
  return entidade === "Conciliacao" ? "LinhaExtrato" : entidade;
}

export function ehCriacao(log: LogParaLeitura): boolean {
  const novo = comoObjeto(log.valorNovo);
  return !temValor(log.valorAnterior) && novo !== null && Object.keys(novo).length > 0;
}

function nomeDe(n: NomesDaAuditoria, entidade: string, id: string): string {
  const porId = Object.hasOwn(n.nomes, entidade) ? n.nomes[entidade] : undefined;
  return porId && Object.hasOwn(porId, id) ? porId[id] : EXCLUIDO;
}

function filhoDe(def: DefinicaoCampo, chave: string): DefinicaoCampo {
  const filho = def.campos && Object.hasOwn(def.campos, chave) ? def.campos[chave] : undefined;
  return filho ?? { rotulo: rotuloPorPalavras(chave), tipo: "texto" };
}

// ---------------------------------------------------------------- referências do log

function coletar(def: DefinicaoCampo, valor: unknown, mapa: Map<string, Set<string>>): void {
  const adicionar = (entidade: string | undefined, id: unknown) => {
    if (!entidade || typeof id !== "string" || !id) return;
    const ids = mapa.get(entidade) ?? new Set<string>();
    ids.add(id);
    mapa.set(entidade, ids);
  };
  if (def.tipo === "referencia") adicionar(def.entidade, valor);
  else if (def.tipo === "listaDeReferencias" && Array.isArray(valor)) valor.forEach((id) => adicionar(def.entidade, id));
  else if (def.tipo === "objeto") {
    const itens = Array.isArray(valor) ? valor : [valor];
    for (const item of itens) {
      const o = comoObjeto(item);
      if (o) for (const [k, v] of Object.entries(o)) coletar(filhoDe(def, k), v, mapa);
    }
  }
}

/** Entidade do resolvedor → ids que o log menciona (o próprio registro e tudo que ele referencia). */
export function referenciasDoLog(log: LogParaLeitura): Map<string, Set<string>> {
  const mapa = new Map<string, Set<string>>();
  mapa.set(entidadeDoRegistro(log.entidade), new Set([log.entidadeId]));
  for (const valor of [log.valorAnterior, log.valorNovo]) {
    const o = comoObjeto(valor);
    if (!o) continue;
    for (const [campo, v] of Object.entries(o)) coletar(definicaoDoCampo(log.entidade, campo), v, mapa);
  }
  return mapa;
}

// ---------------------------------------------------------------- mudanças

const UNIDADES: Record<string, { um: string; varios: string; nenhum: string }> = {
  LinhaExtrato: { um: "linha do extrato", varios: "linhas do extrato", nenhum: "nenhuma" },
  LancamentoBancario: { um: "lançamento", varios: "lançamentos", nenhum: "nenhum" },
  Parcela: { um: "parcela", varios: "parcelas", nenhum: "nenhuma" },
};
const UNIDADE_PADRAO = { um: "item", varios: "itens", nenhum: "nenhum" };

function contagem(entidade: string | undefined, qtd: number): string {
  const u = (entidade && Object.hasOwn(UNIDADES, entidade) ? UNIDADES[entidade] : undefined) ?? UNIDADE_PADRAO;
  if (qtd === 0) return u.nenhum;
  return `${qtd} ${qtd === 1 ? u.um : u.varios}`;
}

function itensDaLista(valor: unknown, entidade: string, n: NomesDaAuditoria): ItemDaMudanca[] {
  if (!Array.isArray(valor)) return [];
  return valor.map((id) => ({ id: String(id), nome: nomeDe(n, entidade, String(id)) }));
}

function textoDeReferencia(valor: unknown, entidade: string, n: NomesDaAuditoria): string {
  if (!temValor(valor) || valor === "") return VAZIO;
  return nomeDe(n, entidade, String(valor));
}

type Contexto = { n: NomesDaAuditoria; criacao: boolean; saida: Mudanca[] };

function folha(def: DefinicaoCampo, rotulo: string, antes: unknown, depois: unknown, c: Contexto): void {
  if (c.criacao ? !temValor(depois) || depois === "" : iguais(antes, depois)) return;

  if (def.tipo === "listaDeReferencias") {
    const entidade = def.entidade ?? "";
    const itensAntes = c.criacao ? [] : itensDaLista(antes, entidade, c.n);
    const itensDepois = itensDaLista(depois, entidade, c.n);
    c.saida.push({
      rotulo,
      antes: c.criacao ? null : contagem(def.entidade, itensAntes.length),
      depois: contagem(def.entidade, itensDepois.length),
      itens: { antes: itensAntes, depois: itensDepois },
    });
    return;
  }

  const formatar = (v: unknown) =>
    def.tipo === "referencia" ? textoDeReferencia(v, def.entidade ?? "", c.n) : formatarValorDoCampo(v, def);
  c.saida.push({ rotulo, antes: c.criacao ? null : formatar(antes), depois: formatar(depois) });
}

/** Chaves do novo primeiro, depois as que só existem no anterior. */
function uniaoDeChaves(a: Objeto | null, d: Objeto | null): string[] {
  const chaves = Object.keys(d ?? {});
  for (const k of Object.keys(a ?? {})) if (!chaves.includes(k)) chaves.push(k);
  return chaves;
}

type ItemCasado = { chave: string; nome: string; a?: Objeto; d?: Objeto };

/** Itens com a mesma chave (ex.: duas faixas iguais) casam pela ordem em que aparecem; o nome ganha "(n)". */
function indexarItens(def: DefinicaoCampo, lista: Objeto[]): Map<string, { item: Objeto; nome: string }> {
  const campos = typeof def.chave === "string" ? [def.chave] : [...(def.chave ?? [])];
  const defPrimeiro = filhoDe(def, campos[0]);
  const base = lista.map((item, i) => ({
    item,
    chave: JSON.stringify(campos.map((k) => item[k] ?? null)),
    nome: def.nomeDoItem ? def.nomeDoItem(item, i + 1) : formatarValorDoCampo(item[campos[0]], defPrimeiro),
  }));
  const total = new Map<string, number>();
  for (const b of base) total.set(b.chave, (total.get(b.chave) ?? 0) + 1);
  const vistos = new Map<string, number>();
  const mapa = new Map<string, { item: Objeto; nome: string }>();
  for (const b of base) {
    const n = (vistos.get(b.chave) ?? 0) + 1;
    vistos.set(b.chave, n);
    const repetido = (total.get(b.chave) ?? 0) > 1;
    mapa.set(repetido ? `${b.chave}#${n}` : b.chave, { item: b.item, nome: repetido ? `${b.nome} (${n})` : b.nome });
  }
  return mapa;
}

function visitarObjetoPorChave(def: DefinicaoCampo, a: unknown, d: unknown, c: Contexto): void {
  const chaves = typeof def.chave === "string" ? [def.chave] : [...(def.chave ?? [])];
  const listaA = Array.isArray(a) ? a.map(comoObjeto).filter((o): o is Objeto => o !== null) : [];
  const listaD = Array.isArray(d) ? d.map(comoObjeto).filter((o): o is Objeto => o !== null) : [];
  const porA = indexarItens(def, listaA);
  const porD = indexarItens(def, listaD);
  const itens: ItemCasado[] = [...porD.entries()].map(([chave, v]) => ({
    chave,
    nome: v.nome,
    d: v.item,
    a: porA.get(chave)?.item,
  }));
  for (const [chave, v] of porA) if (!porD.has(chave)) itens.push({ chave, nome: v.nome, a: v.item });

  for (const { nome, a: itemA, d: itemD } of itens) {
    const soUmLado = !c.criacao && (!itemA || !itemD);
    if (soUmLado) c.saida.push({ rotulo: nome, antes: VAZIO, depois: itemA ? "removido" : "incluído" });
    for (const k of uniaoDeChaves(itemA ?? null, itemD ?? null)) {
      if (chaves.includes(k)) continue;
      // Item que só existe de um lado: mostra o que ele tinha (ou passa a ter), sem campos vazios.
      const presente = itemD ? itemD[k] : itemA?.[k];
      if (soUmLado && (!temValor(presente) || presente === "")) continue;
      const filho = filhoDe(def, k);
      visitar(filho, juntar(nome, filho.rotulo), itemA?.[k], itemD?.[k], c);
    }
  }
}

function visitar(def: DefinicaoCampo, rotulo: string, a: unknown, d: unknown, c: Contexto): void {
  const antes = c.criacao ? undefined : a;
  const ehLista = Array.isArray(antes) || Array.isArray(d);
  const temObjeto = comoObjeto(antes) !== null || comoObjeto(d) !== null;

  if (def.tipo !== "objeto" || !(ehLista || temObjeto)) {
    folha(def, rotulo, antes, d, c);
    return;
  }
  if (!c.criacao && iguais(antes, d)) return;

  if (def.chave && ehLista) {
    visitarObjetoPorChave(def, antes, d, c);
  } else if (ehLista) {
    // Itens por posição ("Gráficos · 2"), cada um objeto (com filhos do dicionário) ou valor simples.
    const la = Array.isArray(antes) ? antes : [];
    const ld = Array.isArray(d) ? d : [];
    for (let i = 0; i < Math.max(la.length, ld.length); i++) {
      const rotuloDoItem = juntar(rotulo, String(i + 1));
      if (comoObjeto(la[i]) || comoObjeto(ld[i])) visitar(def, rotuloDoItem, la[i], ld[i], c);
      else folha({ rotulo: rotuloDoItem, tipo: "texto" }, rotuloDoItem, la[i], ld[i], c);
    }
  } else {
    const oa = comoObjeto(antes);
    const od = comoObjeto(d);
    for (const k of uniaoDeChaves(oa, od)) {
      const filho = filhoDe(def, k);
      visitar(filho, juntar(rotulo, filho.rotulo), oa?.[k], od?.[k], c);
    }
  }
}

export function mudancasDoRegistro(log: LogParaLeitura, n: NomesDaAuditoria): Mudanca[] {
  const antes = comoObjeto(log.valorAnterior);
  const depois = comoObjeto(log.valorNovo);
  const c: Contexto = { n, criacao: ehCriacao(log), saida: [] };
  for (const campo of uniaoDeChaves(antes, depois)) {
    const def = definicaoDoCampo(log.entidade, campo);
    visitar(def, def.rotulo, antes?.[campo], depois?.[campo], c);
  }
  return c.saida;
}

function textoDaMudanca(m: Mudanca, comNomes: boolean): string {
  const lado = (itens: ItemDaMudanca[], resumo: string) =>
    comNomes && itens.length > 0 ? itens.map((i) => i.nome).join(", ") : resumo;
  const antes = m.itens && m.antes !== null ? lado(m.itens.antes, m.antes) : m.antes;
  const depois = m.itens ? lado(m.itens.depois, m.depois) : m.depois;
  return antes === null ? `${m.rotulo}: ${depois}` : `${m.rotulo}: ${antes} → ${depois}`;
}

export function resumoDoRegistro(log: LogParaLeitura, n: NomesDaAuditoria): string {
  if (log.acao === "CRIAR" && ehCriacao(log)) return "Criado";
  const mudancas = mudancasDoRegistro(log, n);
  if (mudancas.length === 0) return VAZIO;
  if (mudancas.length === 1) return textoDaMudanca(mudancas[0], false);
  return `${mudancas.length} campos alterados`;
}

/** Texto corrido para o export (CSV): listas trazem os nomes dos itens. */
export function textoDasMudancas(log: LogParaLeitura, n: NomesDaAuditoria): string {
  return mudancasDoRegistro(log, n)
    .map((m) => textoDaMudanca(m, true))
    .join("; ");
}

export function registroDaAuditoria(log: LogParaLeitura, n: NomesDaAuditoria): RegistroDaAuditoria {
  const entidade = entidadeDoRegistro(log.entidade);
  const porId = Object.hasOwn(n.nomes, entidade) ? n.nomes[entidade] : undefined;
  if (porId && Object.hasOwn(porId, log.entidadeId)) {
    const links = Object.hasOwn(n.links, entidade) ? n.links[entidade] : undefined;
    const link = links && Object.hasOwn(links, log.entidadeId) ? links[log.entidadeId] : undefined;
    return { nome: porId[log.entidadeId], excluido: false, ...(link ? { link } : {}) };
  }
  for (const valor of [log.valorAnterior, log.valorNovo]) {
    const o = comoObjeto(valor);
    for (const campo of ["nome", "documento", "descricao"]) {
      const v = o?.[campo];
      if (typeof v === "string" && v.trim()) return { nome: v, excluido: true };
    }
  }
  return { nome: "Registro excluído", excluido: true };
}
