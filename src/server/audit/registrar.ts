import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { buildAuditDiff } from "./diff";

export type ClientePrisma = Prisma.TransactionClient | typeof prisma;

export type RegistrarAuditoriaParams = {
  empresaId: string | null;
  filialId: string | null;
  usuarioId: string | null;
  entidade: string;
  entidadeId: string;
  acao: string;
  anterior: Record<string, unknown> | null;
  novo: Record<string, unknown> | null;
};

// Campo novo em anterior/novo? Ponha rótulo e tipo em src/lib/auditoria/campos.ts (o teste lista os conhecidos).
export async function registrarAuditoria(
  params: RegistrarAuditoriaParams,
  db: ClientePrisma = prisma,
): Promise<void> {
  const { valorAnterior, valorNovo } = buildAuditDiff(params.anterior, params.novo);

  await db.auditLog.create({
    data: {
      empresaId: params.empresaId,
      filialId: params.filialId,
      usuarioId: params.usuarioId,
      entidade: params.entidade,
      entidadeId: params.entidadeId,
      acao: params.acao,
      valorAnterior: (valorAnterior ?? undefined) as Prisma.InputJsonValue | undefined,
      valorNovo: (valorNovo ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
}
