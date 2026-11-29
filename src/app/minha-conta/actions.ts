"use server";

import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn } from "@/server/auth/config";
import { requireUsuarioAutenticado } from "@/server/auth/sessao";
import { trocarSenhaSchema } from "@/lib/schemas/usuario";
import { trocarPropriaSenha } from "@/server/services/senha";

export type TrocarSenhaState = { erro?: string };

export async function trocarSenhaAction(_anterior: TrocarSenhaState, formData: FormData): Promise<TrocarSenhaState> {
  const usuario = await requireUsuarioAutenticado({ permitirTrocaPendente: true });
  const parsed = trocarSenhaSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { erro: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  let resultado: Awaited<ReturnType<typeof trocarPropriaSenha>>;
  try {
    resultado = await trocarPropriaSenha(usuario.id, { atual: parsed.data.atual, nova: parsed.data.nova });
  } catch (erro) {
    return { erro: erro instanceof Error ? erro.message : "Ocorreu um erro inesperado" };
  }

  // A troca derrubou todas as sessões, inclusive esta: um login novo emite o token de quem continua aqui.
  // A senha já foi trocada; se o login falhar, a pessoa entra de novo com a senha nova.
  let loginFalhou = false;
  try {
    await signIn("credentials", { email: resultado.email, senha: parsed.data.nova, redirect: false });
  } catch (erro) {
    if (!(erro instanceof AuthError)) throw erro;
    loginFalhou = true;
  }
  if (loginFalhou) redirect("/login");

  if (resultado.eraObrigatoria) {
    redirect("/selecionar-empresa");
  }
  // redirect (e não devolver sucesso): a página redesenhada na mesma requisição ainda vê o cookie antigo,
  // cujo token é anterior à troca, e cairia no login. A nova requisição já usa o cookie novo.
  redirect("/minha-conta?senha=alterada");
}
