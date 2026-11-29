import { prisma } from "@/server/db/client";
import { requirePermission } from "@/server/auth/permissions";
import { registrarAuditoria } from "@/server/audit/registrar";
import { hashSenha, verificarSenha } from "@/server/auth/senha";
import { gerarSenhaTemporaria } from "@/server/auth/senhaTemporaria";
import type { SessaoAtiva } from "@/server/auth/sessao";

export const MSG_PROPRIA_CONTA = "Para trocar a sua senha, use Minha conta.";
export const MSG_OUTRA_EMPRESA =
  "Este usuário também acessa empresas que você não administra. Ele mesmo deve trocar a senha em Minha conta.";

/**
 * Quem redefine precisa administrar todas as empresas com que a pessoa tem vínculo (inclusive vínculo ou empresa
 * inativos). Sem isto, o Administrador de um
 * cliente vincularia o email de alguém de outro cliente (vincular não pede senha), redefiniria a senha e entraria
 * na outra empresa como essa pessoa. `null` = pode redefinir.
 */
export function motivoSemRedefinicao(p: {
  eVoce: boolean;
  empresasDaPessoa: readonly string[];
  empresasAdministradas: readonly string[];
}): string | null {
  if (p.eVoce) return MSG_PROPRIA_CONTA;
  const administradas = new Set(p.empresasAdministradas);
  return p.empresasDaPessoa.every((id) => administradas.has(id)) ? null : MSG_OUTRA_EMPRESA;
}

/**
 * Todos os vínculos da pessoa, ativos ou não, em empresa ativa ou não. Contam para a regra acima porque reativar o
 * vínculo ou a empresa devolveria o acesso a quem tomou a conta.
 */
async function todosOsVinculos(usuarioIds: readonly string[]) {
  return prisma.usuarioEmpresa.findMany({
    where: { usuarioId: { in: [...usuarioIds] } },
    select: { usuarioId: true, empresaId: true, perfil: true },
  });
}

/** Vínculos que dão acesso agora: ativos, em empresa ativa (administração e auditoria). */
async function vinculosAtivos(usuarioIds: readonly string[]) {
  return prisma.usuarioEmpresa.findMany({
    where: { usuarioId: { in: [...usuarioIds] }, ativo: true, empresa: { ativo: true } },
    select: { usuarioId: true, empresaId: true, perfil: true },
  });
}

export async function motivosParaNaoRedefinir(
  sessao: SessaoAtiva,
  usuarioIds: readonly string[],
): Promise<Record<string, string | null>> {
  requirePermission(sessao.perfil, "usuario:gerenciar");
  const vinculos = await todosOsVinculos(usuarioIds);
  const empresasAdministradas = (await vinculosAtivos([sessao.usuarioId]))
    .filter((v) => v.perfil === "ADMINISTRADOR")
    .map((v) => v.empresaId);
  return Object.fromEntries(
    usuarioIds.map((id) => [
      id,
      motivoSemRedefinicao({
        eVoce: id === sessao.usuarioId,
        empresasDaPessoa: vinculos.filter((v) => v.usuarioId === id).map((v) => v.empresaId),
        empresasAdministradas,
      }),
    ]),
  );
}

/** Gera uma senha temporária para a pessoa, que é obrigada a trocá-la no próximo login. Devolve a senha uma vez. */
export async function redefinirSenha(sessao: SessaoAtiva, usuarioId: string): Promise<{ senhaTemporaria: string }> {
  requirePermission(sessao.perfil, "usuario:gerenciar");

  const vinculoAqui = await prisma.usuarioEmpresa.findUnique({
    where: { usuarioId_empresaId: { usuarioId, empresaId: sessao.empresaId } },
    include: { usuario: { select: { email: true } } },
  });
  if (!vinculoAqui) throw new Error("Usuário não encontrado");

  const motivo = (await motivosParaNaoRedefinir(sessao, [usuarioId]))[usuarioId];
  if (motivo) throw new Error(motivo);

  const senhaTemporaria = gerarSenhaTemporaria();
  // O bcrypt fica fora da transação para não segurá-la.
  const senhaHash = await hashSenha(senhaTemporaria);
  const empresas = (await vinculosAtivos([usuarioId])).map((v) => v.empresaId);
  const empresasDaAuditoria = [...new Set([...empresas, sessao.empresaId])];

  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({
      where: { id: usuarioId },
      data: { senhaHash, trocarSenha: true, senhaAlteradaEm: new Date() },
    });
    for (const empresaId of empresasDaAuditoria) {
      await registrarAuditoria(
        {
          empresaId,
          filialId: null,
          usuarioId: sessao.usuarioId,
          entidade: "Usuario",
          entidadeId: usuarioId,
          acao: "REDEFINIR_SENHA",
          anterior: null,
          novo: { email: vinculoAqui.usuario.email, trocarSenha: true },
        },
        tx,
      );
    }
  });

  return { senhaTemporaria };
}

/** A pessoa troca a própria senha. As outras sessões dela caem (ver `tokenAnteriorASenha`). */
export async function trocarPropriaSenha(
  usuarioId: string,
  dados: { atual: string; nova: string },
): Promise<{ email: string; eraObrigatoria: boolean }> {
  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId } });
  if (!(await verificarSenha(dados.atual, usuario.senhaHash))) throw new Error("Senha atual incorreta");
  // O schema da tela já confere; repetido aqui para quem chamar o serviço por outro caminho.
  if (dados.nova.length < 8) throw new Error("A nova senha deve ter ao menos 8 caracteres");
  if (dados.nova === dados.atual) throw new Error("A nova senha deve ser diferente da atual");

  const senhaHash = await hashSenha(dados.nova);
  const empresas = (await vinculosAtivos([usuarioId])).map((v) => v.empresaId);

  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({
      where: { id: usuarioId },
      data: { senhaHash, trocarSenha: false, senhaAlteradaEm: new Date() },
    });
    for (const empresaId of empresas.length > 0 ? empresas : [null]) {
      await registrarAuditoria(
        {
          empresaId,
          filialId: null,
          usuarioId,
          entidade: "Usuario",
          entidadeId: usuarioId,
          acao: "TROCAR_SENHA",
          anterior: null,
          novo: { email: usuario.email, trocarSenha: false },
        },
        tx,
      );
    }
  });

  return { email: usuario.email, eraObrigatoria: usuario.trocarSenha };
}
