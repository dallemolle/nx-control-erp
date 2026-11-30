"use client";

import type { ReactNode } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Alvo, BotaoSimulado, CampoSimulado, SelectSimulado } from "@/components/ajuda/campos-simulados";
import { rotuloAcaoAuditoria, rotuloEntidadeAuditoria } from "@/lib/auditoria/rotulos";
import {
  ehCriacao,
  mudancasDoRegistro,
  registroDaAuditoria,
  resumoDoRegistro,
  type LogParaLeitura,
  type NomesDaAuditoria,
} from "@/lib/auditoria/mudancas";
import { construtorDeRoteiros, type DefinicaoAjuda, type PropsCena, type Valores } from "@/ajuda/tipos";
import { NOVO_CUSTO_ACAI } from "@/ajuda/frutas";
import { NOVO_CUSTO_ENERGIA } from "@/ajuda/insumos";
import { FILIAL_ATIVA, LUCIA, OUTRA_FILIAL, VOCE } from "@/ajuda/usuarios/exemplo";

// Espelho de src/app/(dashboard)/auditoria/page.tsx, tabela-auditoria.tsx, barra-de-filtros.tsx e paginacao.tsx. Mudou
// um filtro, coluna ou rótulo lá? Ajuste aqui também.

/**
 * Exemplo: em 22/11/2026, a Lúcia Martins (a contadora, perfil Auditor, da ajuda de Usuários) confere o que mudou na
 * Empresa Demonstração. Os registros são as alterações que as outras ajudas contaram: o custo do açaí e da energia,
 * a taxa de débito da Cartões Rurais, a categoria Taxas de cartão, a Rita e o Pedro em Usuários, a Configuração de
 * produção e uma baixa aprovada pelo Carlos na outra filial. Como o banco grava: só os campos que mudaram, em JSON;
 * a tela os traduz com as mesmas funções de src/lib/auditoria/mudancas.ts. Mais recentes primeiro. Fictício e fixo.
 */
export type RegistroExemplo = {
  chave: string;
  /** Id do registro alterado, como o banco grava. */
  entidadeId: string;
  dia: string;
  hora: string;
  usuario: string;
  filial: string;
  entidade: string;
  acao: string;
  anterior: Record<string, unknown> | null;
  novo: Record<string, unknown> | null;
};

const MARIA = "Maria Souza";
const CARLOS = "Carlos Lima";

export const REGISTROS: readonly RegistroExemplo[] = [
  {
    chave: "rita",
    entidadeId: "cmj1a0rita0001ue1x7b3k9m2p",
    dia: "21/11/2026",
    hora: "21:40:12",
    usuario: VOCE.nome,
    filial: FILIAL_ATIVA,
    entidade: "UsuarioEmpresa",
    acao: "ATUALIZAR",
    anterior: { perfil: "VENDAS" },
    novo: { perfil: "FINANCEIRO" },
  },
  {
    chave: "pedro",
    entidadeId: "cmj1a0pedro0002ue1x4c8n6q1r",
    dia: "21/11/2026",
    hora: "16:05:31",
    usuario: VOCE.nome,
    filial: FILIAL_ATIVA,
    entidade: "UsuarioEmpresa",
    acao: "INATIVAR",
    anterior: { ativo: true },
    novo: { ativo: false },
  },
  {
    chave: "operadora",
    entidadeId: "cmh9k4op00007l8v3g2t5y8wd",
    dia: "21/11/2026",
    hora: "14:22:09",
    usuario: MARIA,
    filial: FILIAL_ATIVA,
    entidade: "OperadoraCartao",
    acao: "ATUALIZAR",
    anterior: {
      condicoes: [{ modalidade: "DEBITO", parcelasDe: 1, parcelasAte: 1, taxaPercentual: 1.5, prazoDias: 1 }],
    },
    novo: { condicoes: [{ modalidade: "DEBITO", parcelasDe: 1, parcelasAte: 1, taxaPercentual: 1.4, prazoDias: 1 }] },
  },
  {
    chave: "categoria",
    entidadeId: "cmh7q2x0a0006l8v3h4m9s2vb",
    dia: "21/11/2026",
    hora: "11:47:55",
    usuario: MARIA,
    filial: FILIAL_ATIVA,
    entidade: "CategoriaFinanceira",
    acao: "CRIAR",
    anterior: null,
    novo: { nome: "Taxas de cartão", tipo: "DESPESA", parentId: "cmh7q2x0a0004l8v3d9k1p6sz" },
  },
  {
    chave: "acai",
    entidadeId: "cmh2f1acai0001l8v3j6d7z4xa",
    dia: "21/11/2026",
    hora: "09:15:40",
    usuario: VOCE.nome,
    filial: FILIAL_ATIVA,
    entidade: "Fruta",
    acao: "ATUALIZAR",
    anterior: { custoPadraoKg: 4 },
    novo: { custoPadraoKg: NOVO_CUSTO_ACAI },
  },
  {
    chave: "energia",
    entidadeId: "cmh2f2ener0003l8v3k8e1c5ya",
    dia: "21/11/2026",
    hora: "09:10:03",
    usuario: VOCE.nome,
    filial: FILIAL_ATIVA,
    entidade: "Insumo",
    acao: "ATUALIZAR",
    anterior: { custoUnitario: 0.9 },
    novo: { custoUnitario: NOVO_CUSTO_ENERGIA },
  },
  {
    chave: "baixa",
    entidadeId: "cmi3v8bx00009m5w7q1a6d3ze",
    dia: "20/11/2026",
    hora: "17:30:48",
    usuario: CARLOS,
    filial: OUTRA_FILIAL,
    entidade: "Baixa",
    acao: "APROVAR",
    anterior: { statusAprovacao: "PENDENTE" },
    novo: { statusAprovacao: "APROVADO", lancamentoBancarioId: "cmi3v8r1t0012m5w7b2n4c9qe" },
  },
  {
    chave: "configuracao",
    entidadeId: "cmh0c3conf0001l8v3p2w9r6tc",
    dia: "19/11/2026",
    hora: "08:02:27",
    usuario: VOCE.nome,
    filial: FILIAL_ATIVA,
    entidade: "ConfiguracaoProducao",
    acao: "ATUALIZAR",
    anterior: { categoriaCompraFrutoId: null, prazoPagamentoProdutorDias: 0 },
    novo: { categoriaCompraFrutoId: "cmh7q2x0a0002l8v3f5j8w1ty", prazoPagamentoProdutorDias: 7 },
  },
];

/** Os nomes que a tela buscaria na hora para os registros do exemplo (chave de resolvedor → id → nome). */
export const NOMES_DO_EXEMPLO: NomesDaAuditoria = {
  nomes: {
    Fruta: { cmh2f1acai0001l8v3j6d7z4xa: "Açaí" },
    Insumo: { cmh2f2ener0003l8v3k8e1c5ya: "Energia elétrica" },
    OperadoraCartao: { cmh9k4op00007l8v3g2t5y8wd: "Cartões Rurais" },
    UsuarioEmpresa: { cmj1a0rita0001ue1x7b3k9m2p: "Rita", cmj1a0pedro0002ue1x4c8n6q1r: "Pedro" },
    CategoriaFinanceira: {
      cmh7q2x0a0006l8v3h4m9s2vb: "Taxas de cartão",
      cmh7q2x0a0004l8v3d9k1p6sz: "Despesas financeiras",
      cmh7q2x0a0002l8v3f5j8w1ty: "Compra de frutas",
    },
    Baixa: { cmi3v8bx00009m5w7q1a6d3ze: "NF 4512 · parcela 1/1" },
    LancamentoBancario: { cmi3v8r1t0012m5w7b2n4c9qe: "Pagamento NF 4512" },
    ConfiguracaoProducao: { cmh0c3conf0001l8v3p2w9r6tc: "Configuração de produção" },
  },
  links: {
    Fruta: { cmh2f1acai0001l8v3j6d7z4xa: "/frutas" },
    Insumo: { cmh2f2ener0003l8v3k8e1c5ya: "/insumos" },
  },
};

export const ALVOS = {
  lista: [
    "painel",
    "painel.campos",
    "linha.registro",
    "filtro.entidade",
    "filtro.usuario",
    "filtro.de",
    "filtro.ate",
    "filtro.limpar",
    "export.links",
    "export.limites",
    "tabela",
    "linha.quem",
    "linha.acao",
    "linha.rita",
    "paginacao",
  ],
} as const;

const TODAS = "Todas";
const TODOS = "Todos";

/** "21/11/2026" → 20261121, para comparar dias. */
function diaComoNumero(dia: string): number {
  const [d, m, a] = dia.split("/").map(Number);
  return a * 10000 + m * 100 + d;
}

/** Os registros que a lista mostra com os filtros do ponto do roteiro (o dia é o de Brasília, como a coluna). */
export function registrosDoRoteiro(valores: Valores): RegistroExemplo[] {
  const entidade = valores["filtro.entidade"];
  const usuario = valores["filtro.usuario"];
  const de = valores["filtro.de"];
  const ate = valores["filtro.ate"];
  return REGISTROS.filter(
    (r) =>
      (!entidade || rotuloEntidadeAuditoria(r.entidade) === entidade) &&
      (!usuario || r.usuario === usuario) &&
      (!de || diaComoNumero(r.dia) >= diaComoNumero(de)) &&
      (!ate || diaComoNumero(r.dia) <= diaComoNumero(ate)),
  );
}

function paraLeitura(r: RegistroExemplo): LogParaLeitura {
  return { entidade: r.entidade, entidadeId: r.entidadeId, acao: r.acao, valorAnterior: r.anterior, valorNovo: r.novo };
}

/** Painel lateral do registro (espelho de PainelDoRegistro em tabela-auditoria.tsx), mostrado abaixo da lista. */
function PainelSimulado({ registro }: { registro: RegistroExemplo }) {
  const log = paraLeitura(registro);
  const alterado = registroDaAuditoria(log, NOMES_DO_EXEMPLO);
  const mudancas = mudancasDoRegistro(log, NOMES_DO_EXEMPLO);
  const criacao = ehCriacao(log);
  const entidade = rotuloEntidadeAuditoria(registro.entidade);
  return (
    <Alvo nome="painel" className="space-y-3 rounded-lg border p-4">
      <div className="space-y-1">
        <p className="text-base font-semibold leading-snug">
          {entidade} · {alterado.nome}
        </p>
        {alterado.link && <p className="text-sm text-primary underline underline-offset-3">Abrir</p>}
        <p className="text-sm text-muted-foreground">
          {[
            rotuloAcaoAuditoria(registro.acao),
            registro.usuario,
            `${registro.dia}, ${registro.hora}`,
            registro.filial,
          ].join(" · ")}
        </p>
      </div>
      <Alvo nome="painel.campos" className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Campo</TableHead>
              {!criacao && <TableHead>Antes</TableHead>}
              <TableHead>Depois</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {mudancas.map((m, i) => (
              <TableRow key={`${m.rotulo}-${i}`}>
                <TableCell className="align-top text-xs font-medium whitespace-normal">{m.rotulo}</TableCell>
                {!criacao && (
                  <TableCell className="align-top text-xs whitespace-normal text-muted-foreground">
                    {m.antes ?? "—"}
                  </TableCell>
                )}
                <TableCell className="align-top text-xs whitespace-normal">{m.depois}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Alvo>
    </Alvo>
  );
}

function Filtro({ alvo, rotulo, valor }: { alvo?: string; rotulo: string; valor: string }) {
  return <SelectSimulado alvo={alvo} rotulo={rotulo} valor={valor} compacto className="w-48" />;
}

/** Destaca uma célula da linha do açaí (ou a linha das 21h40) sem mudar o desenho da tabela. */
function Celula({ alvo, children, className }: { alvo?: string; children: ReactNode; className?: string }) {
  return (
    <TableCell className={className}>
      {alvo ? (
        <Alvo nome={alvo} className="-mx-1 inline-block max-w-full truncate px-1 align-top">
          {children}
        </Alvo>
      ) : (
        children
      )}
    </TableCell>
  );
}

function CenaLista({ valores }: PropsCena) {
  const registros = registrosDoRoteiro(valores);
  const painel = REGISTROS.find((r) => r.chave === valores["painel"]);
  return (
    <div className="space-y-6">
      <div>
        <p className="text-lg font-semibold">Auditoria</p>
        <p className="text-sm text-muted-foreground">Alterações registradas nesta empresa.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Filtro alvo="filtro.entidade" rotulo="Entidade" valor={valores["filtro.entidade"] ?? TODAS} />
        <Filtro rotulo="Ação" valor={TODAS} />
        <Filtro alvo="filtro.usuario" rotulo="Usuário" valor={valores["filtro.usuario"] ?? TODOS} />
        <Filtro rotulo="Filial" valor={TODAS} />
        <CampoSimulado
          alvo="filtro.de"
          rotulo="Data de"
          valor={valores["filtro.de"]}
          placeholder="dd/mm/aaaa"
          compacto
          className="w-40"
        />
        <CampoSimulado
          alvo="filtro.ate"
          rotulo="Data até"
          valor={valores["filtro.ate"]}
          placeholder="dd/mm/aaaa"
          compacto
          className="w-40"
        />
        <BotaoSimulado alvo="filtro.limpar" variant="outline" size="sm">
          Limpar filtros
        </BotaoSimulado>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Alvo nome="export.links" className="inline-flex flex-wrap gap-x-3 px-1 text-sm">
          <span className="text-primary">Exportar CSV</span>
          <span className="text-primary">Exportar Excel</span>
          <span className="text-primary">Exportar PDF</span>
        </Alvo>
        <Alvo nome="export.limites" className="inline-block px-1">
          <p className="text-xs text-muted-foreground">
            PDF: até 2.000 registros mais recentes · CSV e Excel: até 10.000
          </p>
        </Alvo>
      </div>

      <Alvo nome="tabela" className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data/hora</TableHead>
              <TableHead>Usuário</TableHead>
              <TableHead>Filial</TableHead>
              <TableHead>Entidade</TableHead>
              <TableHead>Ação</TableHead>
              <TableHead>Registro</TableHead>
              <TableHead>O que mudou</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {registros.map((r) => {
              const acai = r.chave === "acai";
              return (
                <TableRow key={r.chave}>
                  <Celula alvo={r.chave === "rita" ? "linha.rita" : undefined} className="whitespace-nowrap text-xs">
                    {r.dia}, {r.hora}
                  </Celula>
                  <Celula alvo={acai ? "linha.quem" : undefined} className="text-xs">
                    {r.usuario}
                  </Celula>
                  <TableCell className="text-xs">{r.filial}</TableCell>
                  <TableCell className="text-xs">{rotuloEntidadeAuditoria(r.entidade)}</TableCell>
                  <Celula alvo={acai ? "linha.acao" : undefined} className="text-xs">
                    {rotuloAcaoAuditoria(r.acao)}
                  </Celula>
                  <Celula alvo={acai ? "linha.registro" : undefined} className="max-w-56 truncate text-xs">
                    {registroDaAuditoria(paraLeitura(r), NOMES_DO_EXEMPLO).nome}
                  </Celula>
                  <TableCell className="max-w-72 truncate text-xs text-muted-foreground">
                    {resumoDoRegistro(paraLeitura(r), NOMES_DO_EXEMPLO)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Alvo>

      {painel && <PainelSimulado registro={painel} />}

      <Alvo nome="paginacao" className="flex items-center justify-end gap-2">
        <span className="text-xs text-muted-foreground">Página 1 de 1</span>
        <BotaoSimulado variant="outline" size="sm" className="opacity-50">
          Anterior
        </BotaoSimulado>
        <BotaoSimulado variant="outline" size="sm" className="opacity-50">
          Próximo
        </BotaoSimulado>
      </Alvo>
    </div>
  );
}

const roteiro = construtorDeRoteiros<typeof ALVOS>();

const QUEM_PODE =
  "Quem pode: os perfis Administrador, Gestor e Auditor. A tela é da empresa: mostra todas as filiais, também as " +
  "em que a pessoa não tem acesso. Ninguém altera nem apaga um registro.";

const ACAI = REGISTROS.find((r) => r.chave === "acai")!;
const RITA = REGISTROS.find((r) => r.chave === "rita")!;

export const ajudaAuditoria: DefinicaoAjuda = {
  tituloTela: "Auditoria",
  resumo:
    "O registro automático de cada alteração feita na empresa: quem, quando, em qual filial, em quê e o que mudou. " +
    "Serve para descobrir quem mexeu num cadastro ou num lançamento e para entregar o histórico ao contador.",
  cenas: { lista: CenaLista },
  roteiros: [
    roteiro({
      id: "quem-alterou",
      titulo: "Descobrir quem alterou um registro",
      quandoUsar: "Quando um valor mudou e você quer saber quem mudou, quando e o que era antes.",
      quemPode: QUEM_PODE,
      passos: [
        {
          cena: "lista",
          alvo: "tabela",
          instrucao: "Veja a lista",
          explicacao:
            `Cada linha é uma alteração, das mais recentes para as mais antigas. No exemplo, a ${LUCIA.nome}, ` +
            "contadora, quer saber por que o custo do açaí colhido subiu.",
        },
        {
          cena: "lista",
          alvo: "filtro.entidade",
          instrucao: "Em “Entidade”, escolha o tipo de registro",
          explicacao:
            "Entidade é o que foi alterado: Título, Baixa, Cliente, Fruta… A lista traz só os tipos que já têm " +
            "registro na empresa. No exemplo, Fruta.",
          preenche: { "filtro.entidade": rotuloEntidadeAuditoria(ACAI.entidade) },
        },
        {
          cena: "lista",
          alvo: "linha.quem",
          instrucao: "Veja quem e quando",
          explicacao:
            `${ACAI.usuario}, em ${ACAI.dia} às ${ACAI.hora.slice(0, 5)}, horário de Brasília. A coluna Filial diz ` +
            "em qual filial a pessoa estava.",
        },
        {
          cena: "lista",
          alvo: "linha.acao",
          instrucao: "Veja a ação",
          explicacao: "Criar, Atualizar, Inativar, Aprovar, Conciliar… No exemplo, Atualizar: o cadastro foi editado.",
        },
        {
          cena: "lista",
          alvo: "linha.registro",
          instrucao: "Abra o registro",
          explicacao:
            "Clique na linha. O painel mostra o registro alterado e, para título, parcela, OP, pedido e tema, o " +
            "link Abrir.",
          preenche: { painel: "acai" },
        },
        {
          cena: "lista",
          alvo: "painel.campos",
          instrucao: "Leia campo a campo",
          explicacao:
            "Antes e depois de cada campo que mudou, em português e formatado: Custo padrão (kg) de R$ 4,00 para " +
            "R$ 4,20. Num registro criado só há a coluna Depois.",
          dica: "Campos que apontam para outro registro mostram o nome dele; se ele foi excluído, aparece “(excluído)”.",
        },
        {
          cena: "lista",
          alvo: "filtro.limpar",
          instrucao: "Clique em “Limpar filtros”",
          explicacao: "Volta a mostrar tudo. Os filtros ficam no endereço da página: dá para mandar o link a alguém.",
          preenche: { "filtro.entidade": "", painel: "" },
        },
      ],
      eDepois: {
        texto: "Para ver tudo o que uma pessoa fez num período, combine os filtros de Usuário e de data.",
        proximoRoteiro: "o-que-fez",
      },
    }),
    roteiro({
      id: "o-que-fez",
      titulo: "Ver o que uma pessoa fez num período",
      quandoUsar: "Para revisar o dia de alguém, ou quando uma pessoa sai e você quer ver o que ela mexeu por último.",
      quemPode: QUEM_PODE,
      passos: [
        {
          cena: "lista",
          alvo: "filtro.usuario",
          instrucao: "Em “Usuário”, escolha a pessoa",
          explicacao: `A lista traz quem já tem registro na empresa. No exemplo, ${VOCE.nome}, o Administrador.`,
          preenche: { "filtro.usuario": VOCE.nome },
        },
        {
          cena: "lista",
          alvo: "filtro.de",
          instrucao: "Informe a data inicial",
          explicacao: "A lista muda na hora, sem botão de buscar.",
          preenche: { "filtro.de": RITA.dia },
        },
        {
          cena: "lista",
          alvo: "filtro.ate",
          instrucao: "Informe a data final",
          explicacao: `Para um dia só, a mesma data nos dois campos. No exemplo, ${RITA.dia}.`,
          preenche: { "filtro.ate": RITA.dia },
        },
        {
          cena: "lista",
          alvo: "linha.rita",
          instrucao: "Confira as alterações do dia",
          explicacao:
            `A troca de perfil da Rita, às ${RITA.hora.slice(0, 5)}, entra no dia ${RITA.dia}: o dia do filtro é ` +
            "o de Brasília, o mesmo da coluna Data/hora.",
        },
        {
          cena: "lista",
          alvo: "paginacao",
          instrucao: "Muitas linhas? Use a paginação",
          explicacao: "São 50 registros por página. Trocar um filtro volta para a página 1.",
        },
      ],
      eDepois: {
        texto: "Para guardar ou mandar o resultado, exporte com os mesmos filtros.",
        proximoRoteiro: "exportar",
      },
    }),
    roteiro({
      id: "exportar",
      titulo: "Exportar para o contador",
      quandoUsar: "Para entregar o histórico a alguém de fora.",
      quemPode: QUEM_PODE,
      passos: [
        {
          cena: "lista",
          alvo: "filtro.de",
          instrucao: "Filtre o que vai exportar",
          explicacao: "O arquivo sai com os filtros da tela. No exemplo, a Lúcia quer novembro inteiro.",
          preenche: { "filtro.de": "01/11/2026", "filtro.ate": "30/11/2026" },
        },
        {
          cena: "lista",
          alvo: "export.links",
          instrucao: "Escolha o formato",
          explicacao:
            "Excel e CSV trazem as colunas Registro e O que mudou e, no fim, o ID do registro e os valores " +
            "anterior e novo em JSON, para conferência técnica. O PDF traz só as colunas legíveis e os filtros " +
            "usados no cabeçalho.",
        },
        {
          cena: "lista",
          alvo: "export.limites",
          instrucao: "Atenção aos limites",
          explicacao:
            "O arquivo traz os registros mais recentes até o limite. Se o filtro casar com mais, o PDF avisa no " +
            "topo; para o resto, filtre um período menor.",
        },
      ],
      eDepois: {
        texto:
          "A Auditoria só mostra: ninguém, nem o Administrador, apaga ou altera um registro. Se algo foi mudado por " +
          "engano, corrija na tela de origem; a correção também fica registrada.",
      },
    }),
  ],
};
