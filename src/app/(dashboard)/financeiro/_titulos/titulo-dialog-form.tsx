"use client";
// Espelhado na ajuda (src/ajuda/_titulos/cenas.tsx): mudou rótulo, campo ou botão? Ajuste a ajuda junto.

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ClassificacaoFiscal, TipoTitulo } from "@prisma/client";
import { SEM_VALOR } from "@/lib/schemas/enums";
import { criarTituloAction, atualizarTituloAction, type FormState } from "./actions";
import { SecaoDocumentoFiscal, type DocumentoFiscalEditavel } from "./secao-documento-fiscal";
import { useAcaoDoDialogo } from "../../_shared/use-acao-do-dialogo";

type Opcao = { id: string; nome: string; ativo?: boolean };

/** Inativo não entra em título novo; na edição, o já escolhido continua na lista, marcado. */
function opcoesEmUso(opcoes: Opcao[], atual: string | null | undefined) {
  return opcoes.filter((opcao) => opcao.ativo !== false || opcao.id === atual);
}

function nomeDaOpcao(opcao: Opcao, inativo: "inativo" | "inativa") {
  return opcao.ativo === false ? `${opcao.nome} (${inativo})` : opcao.nome;
}

/** Fornecedor/cliente com a classificação padrão que pré-preenche títulos novos. */
type OpcaoContraparte = Opcao & { classificacaoFiscalPadrao?: ClassificacaoFiscal | null; ativo?: boolean };

type ParcelaLinha = { numero: number; dataVencimento: string; valorOriginal: string };

/** Cabeçalho do título já achatado para o formulário (ver `tituloParaFormulario`). */
export type TituloEditavel = DocumentoFiscalEditavel & {
  id: string;
  contraparteId: string;
  documento: string;
  dataEmissao: string;
  dataCompetencia: string;
  categoriaFinanceiraId: string;
  /** Id único das dimensões (100% num valor só); o editor de rateio completo vem na Tarefa 8. */
  rateioCentroCusto: string | null;
  rateioCentroLucro: string | null;
  rateioSafra: string | null;
  rateioProjeto: string | null;
  contaBancariaId: string | null;
  formaPagamento: string | null;
};

const ESTADO_INICIAL: FormState = {};

/** `<input type="date">` só aceita `yyyy-MM-dd`. */
export function paraInputDate(data: Date | string): string {
  return new Date(data).toISOString().slice(0, 10);
}

function opcional(valor: string | null | undefined): string {
  return valor && valor.length > 0 ? valor : SEM_VALOR;
}

export function TituloDialogForm({
  tipo,
  titulo,
  contrapartes,
  categorias,
  centrosCusto,
  centrosLucro,
  safras,
  projetos,
  contasBancarias,
}: {
  tipo: TipoTitulo;
  titulo?: TituloEditavel;
  contrapartes: OpcaoContraparte[];
  categorias: Opcao[];
  centrosCusto: Opcao[];
  centrosLucro: Opcao[];
  safras: Opcao[];
  projetos: Opcao[];
  contasBancarias: (Opcao & { ativo?: boolean })[];
}) {
  const action = titulo
    ? atualizarTituloAction.bind(null, tipo)
    : criarTituloAction.bind(null, tipo);
  const { aberto, setAberto, state, formAction, pendente } = useAcaoDoDialogo(action, ESTADO_INICIAL);
  const [parcelas, setParcelas] = useState<ParcelaLinha[]>([
    { numero: 1, dataVencimento: "", valorOriginal: "" },
  ]);

  const [classificacao, setClassificacao] = useState<ClassificacaoFiscal>(titulo?.classificacaoFiscal ?? "FISCAL");
  // Inativo não recebe título novo; na edição, o já escolhido continua na lista, marcado.
  const opcoesContraparte = contrapartes.filter((opcao) => opcao.ativo !== false || opcao.id === titulo?.contraparteId);
  const opcoesConta = contasBancarias.filter((opcao) => opcao.ativo !== false || opcao.id === titulo?.contaBancariaId);

  function aoAbrirOuFechar(abrir: boolean) {
    // Cada abertura parte da classificação gravada (edição) ou de FISCAL (criação).
    if (abrir) setClassificacao(titulo?.classificacaoFiscal ?? "FISCAL");
    setAberto(abrir);
  }

  /** Na criação, o padrão do fornecedor/cliente pré-seleciona a classificação. Na edição, não reclassifica sozinho. */
  function aoEscolherContraparte(contraparteId: string | null) {
    if (titulo) return;
    const padrao = contrapartes.find((opcao) => opcao.id === contraparteId)?.classificacaoFiscalPadrao;
    if (padrao) setClassificacao(padrao);
  }

  function adicionarParcela() {
    setParcelas((atual) => [...atual, { numero: atual.length + 1, dataVencimento: "", valorOriginal: "" }]);
  }

  function removerParcela(indice: number) {
    setParcelas((atual) => atual.filter((_, i) => i !== indice).map((parcela, i) => ({ ...parcela, numero: i + 1 })));
  }

  return (
    <Dialog open={aberto} onOpenChange={aoAbrirOuFechar}>
      <DialogTrigger render={<Button variant={titulo ? "outline" : "default"} size={titulo ? "sm" : "default"} />}>
        {titulo ? "Editar" : `Novo título ${tipo === "PAGAR" ? "a pagar" : "a receber"}`}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo ? "Editar título" : "Novo título"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={formAction} className="space-y-4">
          {titulo ? <input type="hidden" name="id" value={titulo.id} /> : null}
          <input type="hidden" name="parcelas" value={JSON.stringify(parcelas)} />

          <div className="space-y-2">
            <Label htmlFor="contraparteId">{tipo === "PAGAR" ? "Fornecedor" : "Cliente"}</Label>
            <Select name="contraparteId" defaultValue={titulo?.contraparteId} onValueChange={aoEscolherContraparte}>
              <SelectTrigger id="contraparteId" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {opcoesContraparte.map((opcao) => (
                  <SelectItem key={opcao.id} value={opcao.id}>
                    {opcao.ativo === false ? `${opcao.nome} (inativo)` : opcao.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="documento">Documento</Label>
            <Input id="documento" name="documento" defaultValue={titulo?.documento} required />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="dataEmissao">Emissão</Label>
              <Input
                id="dataEmissao"
                name="dataEmissao"
                type="date"
                defaultValue={titulo?.dataEmissao}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dataCompetencia">Competência</Label>
              <Input
                id="dataCompetencia"
                name="dataCompetencia"
                type="date"
                defaultValue={titulo?.dataCompetencia}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="categoriaFinanceiraId">Categoria financeira</Label>
            <Select name="categoriaFinanceiraId" defaultValue={titulo?.categoriaFinanceiraId}>
              <SelectTrigger id="categoriaFinanceiraId" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {opcoesEmUso(categorias, titulo?.categoriaFinanceiraId).map((opcao) => (
                  <SelectItem key={opcao.id} value={opcao.id}>
                    {nomeDaOpcao(opcao, "inativa")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {[
              {
                nome: "rateioCentroCusto",
                label: "Centro de custo",
                opcoes: centrosCusto,
                atual: titulo?.rateioCentroCusto,
                inativo: "inativo" as const,
              },
              {
                nome: "rateioCentroLucro",
                label: "Centro de lucro",
                opcoes: centrosLucro,
                atual: titulo?.rateioCentroLucro,
                inativo: "inativo" as const,
              },
              { nome: "rateioSafra", label: "Safra", opcoes: safras, atual: titulo?.rateioSafra, inativo: "inativa" as const },
              {
                nome: "rateioProjeto",
                label: "Projeto",
                opcoes: projetos,
                atual: titulo?.rateioProjeto,
                inativo: "inativo" as const,
              },
            ].map((campo) => (
              <div key={campo.nome} className="space-y-2">
                <Label htmlFor={campo.nome}>{campo.label}</Label>
                <Select name={campo.nome} defaultValue={opcional(campo.atual)}>
                  <SelectTrigger id={campo.nome} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SEM_VALOR}>Nenhum</SelectItem>
                    {opcoesEmUso(campo.opcoes, campo.atual).map((opcao) => (
                      <SelectItem key={opcao.id} value={opcao.id}>
                        {nomeDaOpcao(opcao, campo.inativo)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="contaBancariaId">Conta bancária prevista</Label>
            <Select name="contaBancariaId" defaultValue={opcional(titulo?.contaBancariaId)}>
              <SelectTrigger id="contaBancariaId" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_VALOR}>Nenhuma</SelectItem>
                {opcoesConta.map((opcao) => (
                  <SelectItem key={opcao.id} value={opcao.id}>
                    {opcao.ativo === false ? `${opcao.nome} (inativa)` : opcao.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="formaPagamento">Forma de pagamento</Label>
            <Input
              id="formaPagamento"
              name="formaPagamento"
              defaultValue={titulo?.formaPagamento ?? ""}
              placeholder="Opcional (ex.: Boleto, PIX)"
            />
          </div>

          <SecaoDocumentoFiscal
            classificacao={classificacao}
            aoMudarClassificacao={setClassificacao}
            inicial={titulo}
            classificacaoOriginal={titulo?.classificacaoFiscal}
          />

          {!titulo && (
            <div className="space-y-2">
              <Label>Parcelas</Label>
              {parcelas.map((parcela, indice) => (
                <div key={indice} className="flex gap-2 items-end">
                  <Input
                    type="date"
                    value={parcela.dataVencimento}
                    onChange={(e) =>
                      setParcelas((atual) =>
                        atual.map((p, i) => (i === indice ? { ...p, dataVencimento: e.target.value } : p)),
                      )
                    }
                    required
                  />
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Valor"
                    value={parcela.valorOriginal}
                    onChange={(e) =>
                      setParcelas((atual) =>
                        atual.map((p, i) => (i === indice ? { ...p, valorOriginal: e.target.value } : p)),
                      )
                    }
                    required
                  />
                  {parcelas.length > 1 && (
                    <Button type="button" variant="outline" size="sm" onClick={() => removerParcela(indice)}>
                      Remover
                    </Button>
                  )}
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={adicionarParcela}>
                Adicionar parcela
              </Button>
            </div>
          )}

          {state.erro ? <p className="text-sm text-destructive">{state.erro}</p> : null}
          <Button type="submit" className="w-full" disabled={pendente}>
            {pendente ? "Salvando..." : "Salvar"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
