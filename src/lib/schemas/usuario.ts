import { z } from "zod";

export const PERFIS = [
  "ADMINISTRADOR",
  "FINANCEIRO",
  "TESOURARIA",
  "GESTOR",
  "AUDITOR",
  "CONSULTA",
  "PRODUCAO",
  "VENDAS",
] as const;

export const ROTULOS_PERFIL: Record<(typeof PERFIS)[number], string> = {
  ADMINISTRADOR: "Administrador",
  FINANCEIRO: "Financeiro",
  TESOURARIA: "Tesouraria",
  GESTOR: "Gestor",
  AUDITOR: "Auditor",
  CONSULTA: "Consulta",
  PRODUCAO: "Produção",
  VENDAS: "Vendas",
};

export const verificarEmailSchema = z.object({
  email: z.string().trim().email("Email inválido"),
});

export const criarUsuarioSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome").optional().or(z.literal("")),
  email: z.string().trim().email("Email inválido"),
  senha: z.string().min(8, "A senha deve ter ao menos 8 caracteres").optional().or(z.literal("")),
  perfil: z.enum(PERFIS),
});

export const atualizarPerfilSchema = z.object({
  usuarioId: z.string().min(1),
  perfil: z.enum(PERFIS),
});

export const trocarSenhaSchema = z
  .object({
    atual: z.string().min(1, "Informe a senha atual"),
    nova: z.string().min(8, "A nova senha deve ter ao menos 8 caracteres"),
    confirmacao: z.string(),
  })
  .refine((d) => d.nova === d.confirmacao, { message: "A confirmação não confere com a nova senha", path: ["confirmacao"] })
  .refine((d) => d.nova !== d.atual, { message: "A nova senha deve ser diferente da atual", path: ["nova"] });
