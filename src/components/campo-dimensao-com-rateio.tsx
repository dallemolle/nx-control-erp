"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SEM_VALOR } from "@/lib/schemas/enums";
import { formatarMoeda } from "@/lib/formatacao";
import { CAMPO_RATEIO, ROTULO_DIMENSAO, type DimensaoRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import {
  estadoDoRodape,
  linhasIniciais,
  previaDasLinhas,
  serializarRateio,
  type LinhaEditavel,
} from "./campo-dimensao-com-rateio-logica";

type Opcao = { id: string; nome: string };

/**
 * Dimensão (centro de custo, safra…) de um lançamento, com a opção de dividir em percentuais.
 * Sem divisão é o select de sempre; "Dividir" abre linhas com valor, percentual e prévia em R$.
 * Manda um campo escondido `nome` com JSON `[{ id, percentual }]`; salvar nunca é bloqueado aqui,
 * o servidor recusa e o formulário mantém o digitado.
 */
export function CampoDimensaoComRateio({
  dimensao,
  nome,
  opcoes,
  atual,
  valorTotal,
  rotuloVazio,
}: {
  dimensao: DimensaoRateio;
  nome: (typeof CAMPO_RATEIO)[DimensaoRateio];
  /** Com a marcação "(inativo)" já resolvida pelo chamador (`opcoesParaRateio`). */
  opcoes: Opcao[];
  /** Valor gravado; vazio = sem valor. */
  atual: LinhaRateio[];
  /** Em reais, para a prévia; ausente = só percentuais. */
  valorTotal?: number;
  /** "Nenhum" / "Nenhuma". */
  rotuloVazio: string;
}) {
  const [linhas, setLinhas] = useState<LinhaEditavel[]>(() => linhasIniciais(atual));
  const [dividindo, setDividindo] = useState(atual.length > 1);
  const rotulo = ROTULO_DIMENSAO[dimensao];
  const emDivisao = dividindo && linhas.length > 1;

  function mudarLinha(indice: number, mudanca: Partial<LinhaEditavel>) {
    setLinhas((anterior) => anterior.map((l, i) => (i === indice ? { ...l, ...mudanca } : l)));
  }

  function dividir() {
    setLinhas((anterior) => [{ ...anterior[0], percentual: "100" }, { id: "", percentual: "" }]);
    setDividindo(true);
  }

  function adicionar() {
    setLinhas((anterior) => [...anterior, { id: "", percentual: "" }]);
  }

  function remover(indice: number) {
    const restantes = linhas.filter((_, i) => i !== indice);
    // Uma linha só volta ao select simples, a 100%.
    if (restantes.length === 1) {
      setLinhas([{ ...restantes[0], percentual: "100" }]);
      setDividindo(false);
    } else {
      setLinhas(restantes);
    }
  }

  const escolhidos = new Set(linhas.map((l) => l.id).filter((id) => id !== ""));
  const valorDoSelect = (id: string) => (id === "" ? SEM_VALOR : id);

  if (!emDivisao) {
    return (
      <div className="space-y-2">
        <input type="hidden" name={nome} value={serializarRateio(linhas)} />
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={nome}>{rotulo}</Label>
          <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={dividir}>
            Dividir
          </Button>
        </div>
        <Select value={valorDoSelect(linhas[0].id)} onValueChange={(v) => mudarLinha(0, { id: v === SEM_VALOR ? "" : (v ?? "") })}>
          <SelectTrigger id={nome} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEM_VALOR}>{rotuloVazio}</SelectItem>
            {opcoes.map((opcao) => (
              <SelectItem key={opcao.id} value={opcao.id}>
                {opcao.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }

  const rodape = estadoDoRodape(linhas);
  const previa = previaDasLinhas(linhas, valorTotal);

  return (
    <div className="col-span-2 space-y-2 rounded-md border p-3">
      <input type="hidden" name={nome} value={serializarRateio(linhas)} />
      <Label id={`${nome}-rotulo`}>{rotulo}</Label>
      {linhas.map((linha, indice) => (
        <div key={indice} className="flex items-center gap-2">
          <Select value={valorDoSelect(linha.id)} onValueChange={(v) => mudarLinha(indice, { id: v === SEM_VALOR ? "" : (v ?? "") })}>
            <SelectTrigger className="min-w-0 flex-1" aria-label={`${rotulo} da linha ${indice + 1}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_VALOR}>Escolha</SelectItem>
              {opcoes
                .filter((opcao) => opcao.id === linha.id || !escolhidos.has(opcao.id))
                .map((opcao) => (
                  <SelectItem key={opcao.id} value={opcao.id}>
                    {opcao.nome}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1">
            <Input
              inputMode="decimal"
              className="w-20 text-right"
              aria-label={`Percentual de ${rotulo} da linha ${indice + 1}`}
              value={linha.percentual}
              onChange={(e) => mudarLinha(indice, { percentual: e.target.value })}
            />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
          {previa ? (
            <span className="w-28 text-right text-sm text-muted-foreground">{formatarMoeda(previa[indice])}</span>
          ) : null}
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover linha ${indice + 1} de ${rotulo}`} onClick={() => remover(indice)}>
            <X />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={adicionar}>
          + Adicionar
        </Button>
        <span
          className={rodape.tipo === "ok" ? "text-sm text-muted-foreground" : "text-sm text-amber-700 dark:text-amber-500"}
          role="status"
        >
          {rodape.texto}
        </span>
      </div>
    </div>
  );
}
