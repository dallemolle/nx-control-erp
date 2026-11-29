"use client";

import { useFormularioDaAcao } from "@/components/use-formulario-da-acao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trocarSenhaAction, type TrocarSenhaState } from "./actions";

const ESTADO_INICIAL: TrocarSenhaState = {};

export function TrocarSenhaForm() {
  const [state, formAction, pendente] = useFormularioDaAcao(trocarSenhaAction, ESTADO_INICIAL);
  return (
    <form onSubmit={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="atual">Senha atual</Label>
        <Input id="atual" name="atual" type="password" autoComplete="current-password" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="nova">Nova senha</Label>
        <Input id="nova" name="nova" type="password" autoComplete="new-password" minLength={8} required />
        <p className="text-xs text-muted-foreground">Pelo menos 8 caracteres.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmacao">Confirme a nova senha</Label>
        <Input id="confirmacao" name="confirmacao" type="password" autoComplete="new-password" required />
      </div>
      {state.erro ? <p className="text-sm text-destructive">{state.erro}</p> : null}
      {state.sucesso ? (
        <p className="text-sm text-emerald-700 dark:text-emerald-400">
          Senha alterada. As outras sessões abertas com a senha antiga foram encerradas.
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={pendente}>
        {pendente ? "Salvando..." : "Trocar senha"}
      </Button>
    </form>
  );
}
