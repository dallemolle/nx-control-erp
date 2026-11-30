import { prisma } from "@/server/db/client";
import type { ClientePrisma } from "@/server/audit/registrar";
import {
  referenciasDoLog,
  type LogParaLeitura,
  type NomesDaAuditoria,
} from "@/lib/auditoria/mudancas";
import { formatarValorDoCampo } from "@/lib/auditoria/valores";

/**
 * Nomes dos registros citados na Auditoria. Cada chave de resolvedor (a entidade do log ou a `entidade` de um campo
 * de referência, ver `campos.ts`) tem uma consulta própria, SEMPRE filtrada pela empresa da sessão (direto ou pela
 * filial): um código de outra empresa nunca revela nome. Id sem registro na empresa fica fora do resultado.
 */

const TAMANHO_DO_LOTE = 500;
const SEPARADOR = " · ";

type Item = { id: string; nome: string; link?: string };
type Resolvedor = (
  ids: string[],
  empresaId: string,
  db: ClientePrisma,
) => Promise<Item[]>;

const juntar = (...partes: (string | null | undefined)[]) =>
  partes.filter(Boolean).join(SEPARADOR);
/** Instante (ex.: `criadoEm`) mostrado como o dia de Brasília; datas de calendário usam `data`. */
const diaEmBrasilia = (v: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(v);
const data = (v: Date) =>
  formatarValorDoCampo(v, { rotulo: "Data", tipo: "data" });
const dinheiro = (v: { toString(): string }) =>
  formatarValorDoCampo(Number(v.toString()), {
    rotulo: "Valor",
    tipo: "moeda",
  });

const daFilial = (empresaId: string) => ({ filial: { empresaId } });

/** "Sicredi · ag. 0101 · cc 12345" */
const textoDaConta = (c: {
  agencia: string;
  conta: string;
  banco: { nome: string };
}) => juntar(c.banco.nome, `ag. ${c.agencia}`, `cc ${c.conta}`);
const INCLUIR_BANCO = {
  select: { agencia: true, conta: true, banco: { select: { nome: true } } },
} as const;

const linkDoTitulo = (tipo: string, id: string) =>
  `/financeiro/${tipo === "PAGAR" ? "contas-a-pagar" : "contas-a-receber"}?titulo=${id}`;

/** Cadastro com `nome`, filtrado direto pela empresa. */
function porNomeDaEmpresa(
  modelo: "cliente" | "fornecedor" | "fruta" | "insumo",
): Resolvedor {
  return async (ids, empresaId, db) => {
    // Os quatro delegates têm o mesmo formato para esta consulta.
    const linhas = await (db[modelo] as typeof db.cliente).findMany({
      where: { id: { in: ids }, empresaId },
      select: { id: true, nome: true },
    });
    return linhas;
  };
}

/** Cadastro com `nome`, filtrado pela filial. */
function porNomeDaFilial(
  modelo:
    | "safra"
    | "projeto"
    | "centroCusto"
    | "centroLucro"
    | "categoriaFinanceira"
    | "localArmazenamento"
    | "talhao"
    | "operadoraCartao",
): Resolvedor {
  return async (ids, empresaId, db) =>
    (db[modelo] as typeof db.safra).findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: { id: true, nome: true },
    });
}

const SELECAO_PARCELA = {
  id: true,
  numero: true,
  titulo: {
    select: {
      id: true,
      tipo: true,
      documento: true,
      _count: { select: { parcelas: true } },
    },
  },
} as const;

function itemDaParcela(p: {
  numero: number;
  titulo: {
    id: string;
    tipo: string;
    documento: string;
    _count: { parcelas: number };
  };
}): Omit<Item, "id"> {
  return {
    nome: juntar(
      p.titulo.documento,
      `parcela ${p.numero}/${p.titulo._count.parcelas}`,
    ),
    link: linkDoTitulo(p.titulo.tipo, p.titulo.id),
  };
}

const RESOLVEDORES: Record<string, Resolvedor> = {
  // --- cadastros da empresa
  Cliente: porNomeDaEmpresa("cliente"),
  Fornecedor: porNomeDaEmpresa("fornecedor"),
  Fruta: porNomeDaEmpresa("fruta"),
  Insumo: porNomeDaEmpresa("insumo"),
  Produto: async (ids, empresaId, db) => {
    const r = await db.produto.findMany({
      where: { id: { in: ids }, empresaId },
      select: { id: true, descricao: true },
    });
    return r.map((p) => ({ id: p.id, nome: p.descricao }));
  },
  Empresa: async (ids, empresaId, db) => {
    // Só a própria empresa da sessão: `id in ids` E `id = empresaId`.
    const r = await db.empresa.findMany({
      where: { AND: [{ id: { in: ids } }, { id: empresaId }] },
      select: { id: true, nomeFantasia: true, razaoSocial: true },
    });
    return r.map((e) => ({
      id: e.id,
      nome: e.nomeFantasia || e.razaoSocial,
      link: `/empresas/${e.id}/tema`,
    }));
  },
  CenarioEstrategico: async (ids, empresaId, db) => {
    const r = await db.cenarioEstrategico.findMany({
      where: { id: { in: ids }, empresaId },
      select: { id: true, tipo: true },
    });
    const rotulos: Record<string, string> = {
      BASE: "Base",
      OTIMISTA: "Otimista",
      PESSIMISTA: "Pessimista",
    };
    return r.map((c) => ({
      id: c.id,
      nome: `Cenário ${rotulos[c.tipo] ?? c.tipo}`,
    }));
  },
  Filial: async (ids, empresaId, db) =>
    db.filial.findMany({
      where: { id: { in: ids }, empresaId },
      select: { id: true, nome: true },
    }),

  // --- usuários (pessoa vinculada à empresa)
  UsuarioEmpresa: async (ids, empresaId, db) => {
    const r = await db.usuarioEmpresa.findMany({
      where: { id: { in: ids }, empresaId },
      select: { id: true, usuario: { select: { nome: true } } },
    });
    return r.map((v) => ({ id: v.id, nome: v.usuario.nome }));
  },
  Usuario: async (ids, empresaId, db) =>
    db.usuario.findMany({
      where: { id: { in: ids }, empresas: { some: { empresaId } } },
      select: { id: true, nome: true },
    }),
  UsuarioEmpresaFilial: async (ids, empresaId, db) => {
    const r = await db.usuarioEmpresaFilial.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: {
        id: true,
        filial: { select: { nome: true } },
        usuarioEmpresa: { select: { usuario: { select: { nome: true } } } },
      },
    });
    return r.map((v) => ({
      id: v.id,
      nome: juntar(v.usuarioEmpresa.usuario.nome, v.filial.nome),
    }));
  },
  ApiKey: async (ids, empresaId, db) =>
    db.apiKey.findMany({
      where: {
        id: { in: ids },
        usuario: { empresas: { some: { empresaId } } },
      },
      select: { id: true, nome: true },
    }),

  // --- cadastros da filial
  Safra: porNomeDaFilial("safra"),
  Projeto: porNomeDaFilial("projeto"),
  CentroCusto: porNomeDaFilial("centroCusto"),
  CentroLucro: porNomeDaFilial("centroLucro"),
  CategoriaFinanceira: porNomeDaFilial("categoriaFinanceira"),
  LocalArmazenamento: porNomeDaFilial("localArmazenamento"),
  Talhao: porNomeDaFilial("talhao"),
  OperadoraCartao: porNomeDaFilial("operadoraCartao"),
  ConfiguracaoProducao: async (ids, empresaId, db) => {
    const r = await db.configuracaoProducao.findMany({
      where: { filialId: { in: ids }, ...daFilial(empresaId) },
      select: { filialId: true, filial: { select: { nome: true } } },
    });
    return r.map((c) => ({
      id: c.filialId,
      nome: juntar("Configuração", c.filial.nome),
    }));
  },
  Orcamento: async (ids, empresaId, db) => {
    const r = await db.orcamento.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: {
        id: true,
        ano: true,
        mes: true,
        categoriaFinanceira: { select: { nome: true } },
      },
    });
    return r.map((o) => ({
      id: o.id,
      nome: juntar(
        o.categoriaFinanceira.nome,
        `${String(o.mes).padStart(2, "0")}/${o.ano}`,
      ),
    }));
  },
  OrcamentoSafra: async (ids, empresaId, db) => {
    const r = await db.orcamentoSafra.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: { id: true, safra: { select: { nome: true } } },
    });
    return r.map((o) => ({ id: o.id, nome: o.safra.nome }));
  },

  // --- financeiro
  Banco: async (ids, _empresaId, db) =>
    // Banco é cadastro global (sem empresa): o nome do banco não é dado de nenhuma empresa.
    db.banco.findMany({
      where: { id: { in: ids } },
      select: { id: true, nome: true },
    }),
  ContaBancaria: async (ids, empresaId, db) => {
    const r = await db.contaBancaria.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: {
        id: true,
        agencia: true,
        conta: true,
        banco: { select: { nome: true } },
      },
    });
    return r.map((c) => ({ id: c.id, nome: textoDaConta(c) }));
  },
  Titulo: async (ids, empresaId, db) => {
    const r = await db.titulo.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: {
        id: true,
        tipo: true,
        documento: true,
        fornecedor: { select: { nome: true } },
        cliente: { select: { nome: true } },
      },
    });
    return r.map((t) => ({
      id: t.id,
      nome: juntar(t.documento, t.fornecedor?.nome ?? t.cliente?.nome),
      link: linkDoTitulo(t.tipo, t.id),
    }));
  },
  Parcela: async (ids, empresaId, db) => {
    const r = await db.parcela.findMany({
      where: { id: { in: ids }, titulo: daFilial(empresaId) },
      select: SELECAO_PARCELA,
    });
    return r.map((p) => ({ id: p.id, ...itemDaParcela(p) }));
  },
  Baixa: async (ids, empresaId, db) => {
    const r = await db.baixa.findMany({
      where: { id: { in: ids }, parcela: { titulo: daFilial(empresaId) } },
      select: { id: true, parcela: { select: SELECAO_PARCELA } },
    });
    return r.map((b) => ({ id: b.id, ...itemDaParcela(b.parcela) }));
  },
  Anexo: async (ids, empresaId, db) =>
    (
      await db.anexo.findMany({
        where: { id: { in: ids }, titulo: daFilial(empresaId) },
        select: { id: true, nomeArquivo: true },
      })
    ).map((a) => ({ id: a.id, nome: a.nomeArquivo })),
  LancamentoBancario: async (ids, empresaId, db) => {
    const r = await db.lancamentoBancario.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: { id: true, data: true, descricao: true, valor: true },
    });
    return r.map((l) => ({
      id: l.id,
      nome: juntar(data(l.data), l.descricao, dinheiro(l.valor)),
    }));
  },
  LinhaExtrato: async (ids, empresaId, db) => {
    const r = await db.linhaExtrato.findMany({
      where: { id: { in: ids }, extratoImportado: daFilial(empresaId) },
      select: { id: true, data: true, historico: true, valor: true },
    });
    return r.map((l) => ({
      id: l.id,
      nome: juntar(data(l.data), l.historico, dinheiro(l.valor)),
    }));
  },
  ExtratoImportado: async (ids, empresaId, db) =>
    (
      await db.extratoImportado.findMany({
        where: { id: { in: ids }, ...daFilial(empresaId) },
        select: { id: true, nomeArquivo: true },
      })
    ).map((e) => ({ id: e.id, nome: e.nomeArquivo })),
  GrupoConciliacao: async (ids, empresaId, db) => {
    const r = await db.grupoConciliacao.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: { id: true, criadoEm: true },
    });
    return r.map((g) => ({
      id: g.id,
      nome: juntar("Conciliação em grupo", diaEmBrasilia(g.criadoEm)),
    }));
  },
  SaldoBancarioInformado: async (ids, empresaId, db) => {
    const r = await db.saldoBancarioInformado.findMany({
      where: { id: { in: ids }, contaBancaria: daFilial(empresaId) },
      select: { id: true, data: true, contaBancaria: INCLUIR_BANCO },
    });
    return r.map((s) => ({
      id: s.id,
      nome: juntar(textoDaConta(s.contaBancaria), data(s.data)),
    }));
  },

  // --- produção e vendas
  Lote: async (ids, empresaId, db) =>
    (
      await db.lote.findMany({
        where: { id: { in: ids }, ...daFilial(empresaId) },
        select: { id: true, codigo: true },
      })
    ).map((l) => ({ id: l.id, nome: `Lote ${l.codigo}` })),
  AjusteEstoque: async (ids, empresaId, db) => {
    const r = await db.ajusteEstoque.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: { id: true, data: true, lote: { select: { codigo: true } } },
    });
    return r.map((a) => ({
      id: a.id,
      nome: juntar(`Lote ${a.lote.codigo}`, data(a.data)),
    }));
  },
  RecepcaoFruto: async (ids, empresaId, db) => {
    const r = await db.recepcaoFruto.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: {
        id: true,
        lote: { select: { codigo: true } },
        fornecedor: { select: { nome: true } },
        talhao: { select: { nome: true } },
      },
    });
    return r.map((x) => ({
      id: x.id,
      nome: juntar(
        `Lote ${x.lote.codigo}`,
        x.fornecedor?.nome ?? x.talhao?.nome,
      ),
    }));
  },
  OrdemProducao: async (ids, empresaId, db) =>
    (
      await db.ordemProducao.findMany({
        where: { id: { in: ids }, ...daFilial(empresaId) },
        select: { id: true, numero: true },
      })
    ).map((o) => ({
      id: o.id,
      nome: `OP ${o.numero}`,
      link: `/producao/processamento/${o.numero}`,
    })),
  PedidoVenda: async (ids, empresaId, db) => {
    const r = await db.pedidoVenda.findMany({
      where: { id: { in: ids }, ...daFilial(empresaId) },
      select: { id: true, numero: true, cliente: { select: { nome: true } } },
    });
    return r.map((p) => ({
      id: p.id,
      nome: juntar(`Pedido ${p.numero}`, p.cliente.nome),
      link: `/vendas/pedidos/${p.numero}`,
    }));
  },
  Entrega: async (ids, empresaId, db) => {
    const r = await db.entrega.findMany({
      where: { pedidoId: { in: ids }, pedido: daFilial(empresaId) },
      select: {
        pedidoId: true,
        pedido: {
          select: { numero: true, cliente: { select: { nome: true } } },
        },
      },
    });
    return r.map((e) => ({
      id: e.pedidoId,
      nome: juntar(`Pedido ${e.pedido.numero}`, e.pedido.cliente.nome),
    }));
  },
};

function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho)
    lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

/** Chave do resolvedor → ids que os logs mencionam (o próprio registro e as referências dos valores). */
function idsPorChave(logs: LogParaLeitura[]): Map<string, Set<string>> {
  const todos = new Map<string, Set<string>>();
  for (const l of logs) {
    for (const [chave, ids] of referenciasDoLog(l)) {
      const acumulado = todos.get(chave) ?? new Set<string>();
      ids.forEach((id) => acumulado.add(id));
      todos.set(chave, acumulado);
    }
  }
  return todos;
}

export async function buscarNomesDaAuditoria(
  empresaId: string,
  logs: LogParaLeitura[],
  db: ClientePrisma = prisma,
): Promise<NomesDaAuditoria> {
  const resultado: NomesDaAuditoria = { nomes: {}, links: {} };

  await Promise.all(
    [...idsPorChave(logs)].map(async ([chave, ids]) => {
      if (!Object.hasOwn(RESOLVEDORES, chave)) return;
      const nomes: Record<string, string> = {};
      const links: Record<string, string> = {};
      for (const lote of emLotes([...ids], TAMANHO_DO_LOTE)) {
        for (const item of await RESOLVEDORES[chave](lote, empresaId, db)) {
          nomes[item.id] = item.nome;
          if (item.link) links[item.id] = item.link;
        }
      }
      resultado.nomes[chave] = nomes;
      if (Object.keys(links).length > 0) resultado.links[chave] = links;
    }),
  );

  return resultado;
}
