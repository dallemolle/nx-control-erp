import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Perfil } from "@prisma/client";
import { auth } from "./config";
import { requireVinculoAtivo, AcessoNegadoError } from "@/server/services/usuarioEmpresa";
import {
  requireVinculoFilialAtivo,
  AcessoFilialNegadoError,
} from "@/server/services/usuarioEmpresaFilial";

export const EMPRESA_ATIVA_COOKIE = "empresaAtivaId";
export const FILIAL_ATIVA_COOKIE = "filialAtivaId";

export type SessaoAtiva = {
  usuarioId: string;
  nome: string;
  empresaId: string;
  perfil: Perfil;
  filialId: string;
  podeAlterarFilial: boolean;
};

/**
 * Exige login. Com a troca de senha pendente (usuário novo ou senha redefinida), manda para Minha conta: como as
 * páginas e as actions passam por aqui (ou por `requireSessaoAtiva`), nada mais abre até a troca.
 * `permitirTrocaPendente` é só para a própria Minha conta.
 */
export async function requireUsuarioAutenticado(opcoes: { permitirTrocaPendente?: boolean } = {}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }
  if (session.user.trocarSenha && !opcoes.permitirTrocaPendente) {
    redirect("/minha-conta");
  }
  return {
    id: session.user.id,
    nome: session.user.name ?? session.user.email ?? "",
    email: session.user.email ?? "",
    trocarSenha: session.user.trocarSenha,
  };
}

export async function requireSessaoAtiva(): Promise<SessaoAtiva> {
  const usuario = await requireUsuarioAutenticado();

  const cookieStore = await cookies();
  const empresaId = cookieStore.get(EMPRESA_ATIVA_COOKIE)?.value;
  if (!empresaId) {
    redirect("/selecionar-empresa");
  }

  let perfil: Perfil;
  try {
    perfil = await requireVinculoAtivo(usuario.id, empresaId);
  } catch (erro) {
    if (erro instanceof AcessoNegadoError) {
      redirect("/selecionar-empresa");
    }
    throw erro;
  }

  const filialId = cookieStore.get(FILIAL_ATIVA_COOKIE)?.value;
  if (!filialId) {
    redirect("/selecionar-filial");
  }

  try {
    const { podeAlterar } = await requireVinculoFilialAtivo(usuario.id, empresaId, filialId);
    return {
      usuarioId: usuario.id,
      nome: usuario.nome,
      empresaId,
      perfil,
      filialId,
      podeAlterarFilial: podeAlterar,
    };
  } catch (erro) {
    if (erro instanceof AcessoFilialNegadoError) {
      redirect("/selecionar-filial");
    }
    throw erro;
  }
}
