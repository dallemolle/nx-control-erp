import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { prisma } from "@/server/db/client";
import type { SessaoAtiva } from "@/server/auth/sessao";
import { PermissionError } from "@/server/auth/permissions";
import { hashSenha, verificarSenha } from "@/server/auth/senha";
import {
  MSG_OUTRA_EMPRESA,
  MSG_PROPRIA_CONTA,
  motivoSemRedefinicao,
  redefinirSenha,
  trocarPropriaSenha,
} from "./senha";

describe("motivoSemRedefinicao", () => {
  test("a própria conta vai por Minha conta", () => {
    expect(motivoSemRedefinicao({ eVoce: true, empresasDaPessoa: ["a"], empresasAdministradas: ["a"] })).toBe(
      MSG_PROPRIA_CONTA,
    );
  });

  test("só redefine quem está apenas em empresas que você administra", () => {
    expect(motivoSemRedefinicao({ eVoce: false, empresasDaPessoa: ["a"], empresasAdministradas: ["a", "b"] })).toBeNull();
    expect(motivoSemRedefinicao({ eVoce: false, empresasDaPessoa: [], empresasAdministradas: ["a"] })).toBeNull();
    expect(motivoSemRedefinicao({ eVoce: false, empresasDaPessoa: ["a", "c"], empresasAdministradas: ["a"] })).toBe(
      MSG_OUTRA_EMPRESA,
    );
  });
});

describe("serviço de senha", () => {
  const sufixo = Math.random().toString(36).slice(2, 10);
  const SENHA_ANTIGA = "SenhaAntiga123";
  const empresasIds: string[] = [];
  const usuariosIds: string[] = [];
  let empresaA: string;
  let empresaB: string;
  let sessaoAdminA: SessaoAtiva;
  let soA: string;
  let emAeB: string;
  let emAeBInativo: string;
  let soB: string;
  let emAeC: string;
  let inativoEmA: string;

  async function novoUsuario(nome: string, vinculos: { empresaId: string; ativo?: boolean }[]) {
    const u = await prisma.usuario.create({
      data: { nome, email: `${nome.toLowerCase()}-${sufixo}@teste.local`, senhaHash: await hashSenha(SENHA_ANTIGA) },
    });
    usuariosIds.push(u.id);
    for (const v of vinculos) {
      await prisma.usuarioEmpresa.create({
        data: { usuarioId: u.id, empresaId: v.empresaId, perfil: "CONSULTA", ativo: v.ativo ?? true },
      });
    }
    return u.id;
  }

  beforeAll(async () => {
    for (const letra of ["A", "B"]) {
      const e = await prisma.empresa.create({
        data: { razaoSocial: `Senha ${letra} Ltda`, nomeFantasia: `Senha ${letra}`, cnpjCpf: `${sufixo}/000${letra}` },
      });
      empresasIds.push(e.id);
    }
    [empresaA, empresaB] = empresasIds;
    const filial = await prisma.filial.create({ data: { nome: "Matriz", cnpjCpf: `${sufixo}/0009-09`, empresaId: empresaA } });

    const admin = await prisma.usuario.create({
      data: { nome: "Admin A", email: `admin-a-${sufixo}@teste.local`, senhaHash: await hashSenha(SENHA_ANTIGA) },
    });
    usuariosIds.push(admin.id);
    await prisma.usuarioEmpresa.create({ data: { usuarioId: admin.id, empresaId: empresaA, perfil: "ADMINISTRADOR" } });
    sessaoAdminA = {
      usuarioId: admin.id,
      nome: admin.nome,
      empresaId: empresaA,
      perfil: "ADMINISTRADOR",
      filialId: filial.id,
      podeAlterarFilial: true,
    };

    soA = await novoUsuario("SoA", [{ empresaId: empresaA }]);
    emAeB = await novoUsuario("EmAeB", [{ empresaId: empresaA }, { empresaId: empresaB }]);
    emAeBInativo = await novoUsuario("EmAeBInativo", [{ empresaId: empresaA }, { empresaId: empresaB, ativo: false }]);
    soB = await novoUsuario("SoB", [{ empresaId: empresaB }]);

    const empresaC = await prisma.empresa.create({
      data: { razaoSocial: "Senha C Ltda", nomeFantasia: "Senha C", cnpjCpf: `${sufixo}/000C`, ativo: false },
    });
    empresasIds.push(empresaC.id);
    emAeC = await novoUsuario("EmAeC", [{ empresaId: empresaA }, { empresaId: empresaC.id }]);
    inativoEmA = await novoUsuario("InativoEmA", [{ empresaId: empresaA, ativo: false }]);
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { OR: [{ empresaId: { in: empresasIds } }, { entidadeId: { in: usuariosIds } }] } });
    await prisma.usuarioEmpresa.deleteMany({ where: { empresaId: { in: empresasIds } } });
    await prisma.filial.deleteMany({ where: { empresaId: { in: empresasIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuariosIds } } });
    await prisma.empresa.deleteMany({ where: { id: { in: empresasIds } } });
    await prisma.$disconnect();
  });

  describe("redefinirSenha", () => {
    test("exige a permissão usuario:gerenciar", async () => {
      await expect(redefinirSenha({ ...sessaoAdminA, perfil: "FINANCEIRO" }, soA)).rejects.toThrow(PermissionError);
    });

    test("recusa a própria conta", async () => {
      await expect(redefinirSenha(sessaoAdminA, sessaoAdminA.usuarioId)).rejects.toThrow(MSG_PROPRIA_CONTA);
    });

    test("recusa quem não tem vínculo com a empresa", async () => {
      await expect(redefinirSenha(sessaoAdminA, soB)).rejects.toThrow("Usuário não encontrado");
    });

    test("recusa quem também acessa empresa que você não administra, sem mexer na senha", async () => {
      await expect(redefinirSenha(sessaoAdminA, emAeB)).rejects.toThrow(MSG_OUTRA_EMPRESA);
      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: emAeB } });
      expect(await verificarSenha(SENHA_ANTIGA, u.senhaHash)).toBe(true);
      expect(u.trocarSenha).toBe(false);
    });

    test("vínculo inativo em outra empresa também impede", async () => {
      await expect(redefinirSenha(sessaoAdminA, emAeBInativo)).rejects.toThrow(MSG_OUTRA_EMPRESA);
      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: emAeBInativo } });
      expect(await verificarSenha(SENHA_ANTIGA, u.senhaHash)).toBe(true);
      expect(u.trocarSenha).toBe(false);
    });

    test("vínculo ativo em empresa inativa também impede", async () => {
      await expect(redefinirSenha(sessaoAdminA, emAeC)).rejects.toThrow(MSG_OUTRA_EMPRESA);
      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: emAeC } });
      expect(await verificarSenha(SENHA_ANTIGA, u.senhaHash)).toBe(true);
    });

    test("vínculo inativo na própria empresa, sem outras, pode redefinir e audita em A", async () => {
      const { senhaTemporaria } = await redefinirSenha(sessaoAdminA, inativoEmA);
      expect(senhaTemporaria).toHaveLength(12);
      const logs = await prisma.auditLog.findMany({ where: { entidadeId: inativoEmA, acao: "REDEFINIR_SENHA" } });
      expect(logs.map((l) => l.empresaId)).toEqual([empresaA]);
    });

    test("grava a senha temporária, marca a troca e audita sem a senha", async () => {
      const antes = new Date();
      const { senhaTemporaria } = await redefinirSenha(sessaoAdminA, soA);
      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: soA } });
      expect(await verificarSenha(senhaTemporaria, u.senhaHash)).toBe(true);
      expect(u.trocarSenha).toBe(true);
      expect(u.senhaAlteradaEm!.getTime()).toBeGreaterThanOrEqual(antes.getTime() - 1000);

      const logs = await prisma.auditLog.findMany({ where: { entidadeId: soA, acao: "REDEFINIR_SENHA" } });
      expect(logs.map((l) => l.empresaId)).toEqual([empresaA]);
      expect(logs[0].usuarioId).toBe(sessaoAdminA.usuarioId);
      const gravado = JSON.stringify(logs);
      expect(gravado).not.toContain(senhaTemporaria);
      expect(gravado).not.toContain(u.senhaHash);
    });
  });

  describe("trocarPropriaSenha", () => {
    test("senha atual errada recusa e não grava", async () => {
      await expect(trocarPropriaSenha(emAeB, { atual: "errada123", nova: "NovaSenha456" })).rejects.toThrow(
        "Senha atual incorreta",
      );
      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: emAeB } });
      expect(await verificarSenha(SENHA_ANTIGA, u.senhaHash)).toBe(true);
    });

    test("recusa senha curta e senha igual à atual", async () => {
      await expect(trocarPropriaSenha(emAeB, { atual: SENHA_ANTIGA, nova: "curta" })).rejects.toThrow("8 caracteres");
      await expect(trocarPropriaSenha(emAeB, { atual: SENHA_ANTIGA, nova: SENHA_ANTIGA })).rejects.toThrow(
        "diferente da atual",
      );
    });

    test("grava a nova, tira a troca obrigatória e audita em cada empresa ativa", async () => {
      await prisma.usuario.update({ where: { id: emAeB }, data: { trocarSenha: true } });
      const resultado = await trocarPropriaSenha(emAeB, { atual: SENHA_ANTIGA, nova: "NovaSenha456" });
      expect(resultado).toEqual({ email: `emaeb-${sufixo}@teste.local`, eraObrigatoria: true });

      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: emAeB } });
      expect(await verificarSenha("NovaSenha456", u.senhaHash)).toBe(true);
      expect(u.trocarSenha).toBe(false);
      expect(u.senhaAlteradaEm).not.toBeNull();

      const logs = await prisma.auditLog.findMany({ where: { entidadeId: emAeB, acao: "TROCAR_SENHA" } });
      expect(logs.map((l) => l.empresaId).sort()).toEqual([empresaA, empresaB].sort());
      expect(logs.every((l) => l.usuarioId === emAeB)).toBe(true);
      expect(JSON.stringify(logs)).not.toContain("NovaSenha456");
    });
  });
});
