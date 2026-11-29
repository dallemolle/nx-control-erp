import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUsuarioAutenticado } from "@/server/auth/sessao";
import { sair } from "../(dashboard)/actions";
import { TrocarSenhaForm } from "./trocar-senha-form";

export default async function MinhaContaPage({ searchParams }: { searchParams: Promise<{ senha?: string }> }) {
  const usuario = await requireUsuarioAutenticado({ permitirTrocaPendente: true });
  const { senha } = await searchParams;

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Minha conta</CardTitle>
          <CardDescription>
            {usuario.nome} · {usuario.email}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {usuario.trocarSenha ? (
            <p className="rounded-md border border-amber-500 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
              Defina uma senha nova para continuar. A senha que você recebeu só serve para este primeiro acesso.
            </p>
          ) : null}
          {senha === "alterada" && !usuario.trocarSenha ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">
              Senha alterada. As outras sessões abertas com a senha antiga foram encerradas.
            </p>
          ) : null}
          <TrocarSenhaForm />
          <div className="flex justify-between border-t pt-4">
            {usuario.trocarSenha ? (
              <span />
            ) : (
              <Button render={<Link href="/" />} nativeButton={false} variant="ghost" size="sm">
                Voltar
              </Button>
            )}
            <form action={sair}>
              <Button type="submit" variant="outline" size="sm">
                Sair
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
