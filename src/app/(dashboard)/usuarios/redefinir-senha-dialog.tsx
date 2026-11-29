"use client";

import { useState, useTransition } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { redefinirSenhaAction } from "./actions";

/**
 * Redefinir a senha de outra pessoa: confirma, gera a senha temporária e a mostra uma única vez. Quando a regra não
 * deixa (a pessoa também acessa empresa que você não administra), o diálogo explica o motivo em vez de confirmar.
 */
export function RedefinirSenhaDialog({
  usuarioId,
  nome,
  motivoBloqueio,
}: {
  usuarioId: string;
  nome: string;
  motivoBloqueio: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [pendente, iniciar] = useTransition();

  function aoAlternarAberto(novoAberto: boolean) {
    setAberto(novoAberto);
    // Fechou: a senha some da memória da tela. Reabrir nunca mostra uma senha antiga.
    if (!novoAberto) {
      setSenha(null);
      setErro(null);
      setCopiada(false);
    }
  }

  function redefinir() {
    iniciar(async () => {
      const resultado = await redefinirSenhaAction(usuarioId);
      if (resultado.senhaTemporaria) setSenha(resultado.senhaTemporaria);
      else setErro(resultado.erro ?? "Ocorreu um erro inesperado");
    });
  }

  async function copiar() {
    if (!senha) return;
    try {
      await navigator.clipboard.writeText(senha);
      setCopiada(true);
    } catch {
      // Sem permissão para copiar: o campo seleciona o texto ao focar e a pessoa copia à mão.
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={aoAlternarAberto}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Redefinir senha</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Redefinir a senha de {nome}</DialogTitle>
        </DialogHeader>
        {motivoBloqueio ? (
          <p className="text-sm">{motivoBloqueio}</p>
        ) : senha ? (
          <div className="space-y-3 text-sm">
            <div className="space-y-2 rounded-md border border-amber-500 bg-amber-50 p-3 dark:bg-amber-950/30">
              <p className="font-medium">Senha temporária — copie agora, ela não aparece de novo:</p>
              <div className="flex gap-2">
                <Input readOnly value={senha} onFocus={(e) => e.target.select()} className="font-mono" />
                <Button type="button" variant="outline" onClick={copiar}>
                  {copiada ? "Copiada" : "Copiar"}
                </Button>
              </div>
            </div>
            <p className="text-muted-foreground">
              Passe a senha para {nome} por um canal seguro. No próximo acesso, o sistema pede uma senha nova.
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p>
              A senha atual de {nome} deixa de valer e as sessões abertas são encerradas. O sistema gera uma senha
              temporária, que {nome} troca no próximo acesso.
            </p>
            {erro ? <p className="text-destructive">{erro}</p> : null}
            <div className="flex justify-end">
              <Button type="button" onClick={redefinir} disabled={pendente}>
                {pendente ? "Redefinindo..." : "Redefinir senha"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
