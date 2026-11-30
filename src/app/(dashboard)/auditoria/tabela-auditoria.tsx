"use client";

import { useState } from "react";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Mudanca, RegistroDaAuditoria } from "@/lib/auditoria/mudancas";

export type LinhaDaAuditoria = {
  id: string;
  dataHora: string;
  usuario: string;
  filial: string;
  /** Entidade e ação já com rótulo. */
  entidade: string;
  acao: string;
  /** Id gravado no log: aparece no painel quando o registro foi excluído. */
  entidadeId: string;
  registro: RegistroDaAuditoria;
  resumo: string;
  mudancas: Mudanca[];
  criacao: boolean;
};

const VAZIO = "—";

export function TabelaAuditoria({ linhas, filtroAtivo }: { linhas: LinhaDaAuditoria[]; filtroAtivo: boolean }) {
  // O id da última linha fica guardado enquanto o painel anima a saída: se saísse junto com o aberto, o conteúdo sumiria.
  const [selecao, setSelecao] = useState<{ id: string; aberto: boolean } | null>(null);
  const aberta = linhas.find((l) => l.id === selecao?.id) ?? null;
  const abrir = (id: string) => setSelecao({ id, aberto: true });

  return (
    <>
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
          {linhas.map((linha) => (
            <TableRow key={linha.id} className="cursor-pointer hover:bg-muted/50" onClick={() => abrir(linha.id)}>
              <TableCell className="whitespace-nowrap text-xs">{linha.dataHora}</TableCell>
              <TableCell className="text-xs">{linha.usuario}</TableCell>
              <TableCell className="text-xs">{linha.filial}</TableCell>
              <TableCell className="text-xs">{linha.entidade}</TableCell>
              <TableCell className="text-xs">{linha.acao}</TableCell>
              <TableCell className="max-w-56 text-xs">
                <button
                  type="button"
                  aria-label={`Ver detalhes: ${linha.entidade} ${linha.registro.nome}`}
                  onClick={() => abrir(linha.id)}
                  className={`block max-w-full truncate text-left hover:underline ${
                    linha.registro.excluido ? "text-muted-foreground" : ""
                  }`}
                >
                  {linha.registro.nome}
                </button>
              </TableCell>
              <TableCell className="max-w-72 text-xs text-muted-foreground">
                <span className="line-clamp-1" title={linha.resumo}>
                  {linha.resumo}
                </span>
              </TableCell>
            </TableRow>
          ))}
          {linhas.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="text-center text-muted-foreground">
                {filtroAtivo
                  ? "Nenhum registro encontrado para os filtros selecionados"
                  : "Nenhum registro de auditoria ainda"}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <Dialog
        open={selecao?.aberto === true && aberta !== null}
        onOpenChange={(aberto) => !aberto && setSelecao((atual) => (atual ? { ...atual, aberto: false } : null))}
      >
        <DialogContent className="top-0 right-0 left-auto h-full max-w-full translate-x-0 translate-y-0 content-start overflow-y-auto rounded-none sm:max-w-lg data-open:slide-in-from-right data-open:zoom-in-100 data-closed:slide-out-to-right data-closed:zoom-out-100">
          {aberta && <PainelDoRegistro linha={aberta} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PainelDoRegistro({ linha }: { linha: LinhaDaAuditoria }) {
  const { registro } = linha;
  return (
    <>
      <DialogHeader className="pr-8">
        <DialogTitle className="text-base leading-snug">
          {linha.entidade} · {registro.nome}
        </DialogTitle>
        {registro.link && (
          <Link href={registro.link} className="w-fit text-sm text-primary underline underline-offset-3">
            Abrir
          </Link>
        )}
        {registro.excluido && <p className="break-all text-xs text-muted-foreground">ID: {linha.entidadeId}</p>}
        <DialogDescription>{[linha.acao, linha.usuario, linha.dataHora, linha.filial].join(" · ")}</DialogDescription>
      </DialogHeader>

      {linha.mudancas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum campo registrado para esta ação.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Campo</TableHead>
              {!linha.criacao && <TableHead>Antes</TableHead>}
              <TableHead>Depois</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linha.mudancas.map((m, i) => (
              <TableRow key={`${m.rotulo}-${i}`}>
                <TableCell className="align-top text-xs font-medium whitespace-normal">{m.rotulo}</TableCell>
                {!linha.criacao && (
                  <TableCell className="align-top text-xs whitespace-normal text-muted-foreground">
                    <Valor texto={m.antes} itens={m.itens?.antes} />
                  </TableCell>
                )}
                <TableCell className="align-top text-xs whitespace-normal">
                  <Valor texto={m.depois} itens={m.itens?.depois} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}

function Valor({ texto, itens }: { texto: string | null; itens?: { id: string; nome: string }[] }) {
  return (
    <>
      <span className="break-words">{texto ?? VAZIO}</span>
      {itens && itens.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {itens.map((item, i) => (
            <li key={`${item.id}-${i}`}>{item.nome}</li>
          ))}
        </ul>
      )}
    </>
  );
}
