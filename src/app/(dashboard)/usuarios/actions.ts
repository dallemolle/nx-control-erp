"use server";

import { revalidatePath } from "next/cache";
import { requireSessaoAtiva } from "@/server/auth/sessao";
import { criarUsuarioSchema, verificarEmailSchema, atualizarPerfilSchema } from "@/lib/schemas/usuario";
import * as usuarioService from "@/server/services/usuario";
import * as usuarioEmpresaFilialService from "@/server/services/usuarioEmpresaFilial";
import * as apiKeyService from "@/server/services/apiKey";
import * as senhaService from "@/server/services/senha";
import { lerValidadeChave } from "@/lib/validadeChaveApi";
import type { EstadoAlternarAtivo } from "../_shared/botao-alternar-ativo";

export type FormState = { erro?: string; sucesso?: boolean };

export type VerificarEmailResultado = { existe: true; nome: string } | { existe: false };

function mensagemErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : "Ocorreu um erro inesperado";
}

export async function verificarEmailAction(email: string): Promise<VerificarEmailResultado> {
  const sessao = await requireSessaoAtiva();
  const parsed = verificarEmailSchema.safeParse({ email });
  if (!parsed.success) {
    return { existe: false };
  }

  const usuario = await usuarioService.buscarUsuarioPorEmail(sessao, parsed.data.email);
  return usuario ? { existe: true, nome: usuario.nome } : { existe: false };
}

export async function criarUsuarioAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const sessao = await requireSessaoAtiva();
  const parsed = criarUsuarioSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { erro: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  const concederAcessoFilialAtiva = formData.get("concederAcessoFilialAtiva") === "true";
  const podeAlterarFilialAtiva = formData.get("podeAlterarFilialAtiva") === "true";

  try {
    await usuarioService.criarUsuarioEVincular(sessao, {
      ...parsed.data,
      nome: parsed.data.nome || undefined,
      senha: parsed.data.senha || undefined,
      concederAcessoFilialAtiva,
      podeAlterarFilialAtiva,
    });
  } catch (erro) {
    return { erro: mensagemErro(erro) };
  }

  revalidatePath("/usuarios");
  return { sucesso: true };
}

export async function atualizarPerfilAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const sessao = await requireSessaoAtiva();
  const parsed = atualizarPerfilSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { erro: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  try {
    await usuarioService.atualizarPerfilVinculo(sessao, parsed.data.usuarioId, parsed.data.perfil);
  } catch (erro) {
    return { erro: mensagemErro(erro) };
  }

  revalidatePath("/usuarios");
  return { sucesso: true };
}

export async function alternarAtivoUsuarioAction(
  _anterior: EstadoAlternarAtivo,
  formData: FormData,
): Promise<EstadoAlternarAtivo> {
  const sessao = await requireSessaoAtiva();
  const usuarioId = String(formData.get("id") ?? "");
  const ativo = formData.get("ativo") === "true";

  try {
    await usuarioService.definirAtivoVinculo(sessao, usuarioId, ativo);
  } catch (erro) {
    // Ex.: "Você não pode desativar seu próprio acesso"; a mensagem vai para o lado do botão.
    return { erro: mensagemErro(erro) };
  }
  revalidatePath("/usuarios");
  return {};
}

export async function atualizarAcessoFilialAction(formData: FormData): Promise<void> {
  const sessao = await requireSessaoAtiva();
  const usuarioId = String(formData.get("usuarioId") ?? "");
  const filialId = String(formData.get("filialId") ?? "");
  const temAcesso = formData.get("temAcesso") === "true";
  const podeAlterar = formData.get("podeAlterar") === "true";

  await usuarioEmpresaFilialService.definirAcessoFilial(sessao, usuarioId, filialId, {
    temAcesso,
    podeAlterar,
  });
  revalidatePath("/usuarios");
}

export type GerarChaveState = FormState & { chaveCompleta?: string };

export async function listarChavesAction(usuarioId: string) {
  const sessao = await requireSessaoAtiva();
  return apiKeyService.listarChaves(sessao, usuarioId);
}

export async function gerarChaveAction(_prev: GerarChaveState, formData: FormData): Promise<GerarChaveState> {
  const sessao = await requireSessaoAtiva();
  const usuarioId = String(formData.get("usuarioId") ?? "");
  const nome = String(formData.get("nome") ?? "").trim();

  if (!nome) {
    return { erro: "Informe um nome para a chave" };
  }

  const validadeDias = lerValidadeChave(String(formData.get("validade") ?? ""));
  if (validadeDias === undefined) {
    return { erro: "Validade inválida" };
  }

  try {
    const resultado = await apiKeyService.gerarChave(sessao, usuarioId, nome, validadeDias);
    return { sucesso: true, chaveCompleta: resultado.chaveCompleta };
  } catch (erro) {
    return { erro: mensagemErro(erro) };
  }
}

export async function revogarChaveAction(formData: FormData): Promise<void> {
  const sessao = await requireSessaoAtiva();
  const chaveId = String(formData.get("chaveId") ?? "");
  await apiKeyService.revogarChave(sessao, chaveId);
}

export type RedefinirSenhaResultado = { erro?: string; senhaTemporaria?: string };

export async function redefinirSenhaAction(usuarioId: string): Promise<RedefinirSenhaResultado> {
  const sessao = await requireSessaoAtiva();
  try {
    return await senhaService.redefinirSenha(sessao, usuarioId);
  } catch (erro) {
    return { erro: mensagemErro(erro) };
  }
}
