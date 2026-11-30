import { prisma } from "@/server/db/client";
import type { ClientePrisma } from "@/server/audit/registrar";
import type { RateioPorDimensao } from "@/lib/financeiro/rateio";
import { validarRateio } from "./rateio";

export type ReferenciasDoLancamento = {
  categoriaFinanceiraId: string | null;
  rateio: RateioPorDimensao;
};

/**
 * Garante que a categoria e o rateio de um título ou lançamento pertencem à
 * filial ativa e estão ativos. A FK só prova que a linha existe em *alguma*
 * filial — sem esta checagem um id colado à mão (formulário ou API) classificaria
 * o lançamento com o cadastro de outro tenant. Inativo não entra em lançamento
 * novo; na edição, o que o registro já tem (`atual`) pode ficar. Usada pelo
 * título, pelo lançamento manual e pelos lançamentos criados na conciliação.
 */
export async function validarReferenciasDoLancamento(
  filialId: string,
  referencias: ReferenciasDoLancamento,
  opcoes: {
    db?: ClientePrisma;
    atual?: { categoriaFinanceiraId?: string | null; rateio?: Partial<RateioPorDimensao> };
  } = {},
): Promise<void> {
  const db = opcoes.db ?? prisma;
  const atual = opcoes.atual ?? {};
  const categoriaId = referencias.categoriaFinanceiraId;
  if (categoriaId !== null) {
    const categoria = await db.categoriaFinanceira.findFirst({
      where: { id: categoriaId, filialId },
      select: { ativo: true },
    });
    if (!categoria) throw new Error("Categoria financeira não pertence à filial ativa");
    if (!categoria.ativo && categoriaId !== atual.categoriaFinanceiraId) {
      throw new Error("Categoria financeira inativa: escolha outra ou reative o cadastro");
    }
  }
  await validarRateio(filialId, referencias.rateio, { db, atual: atual.rateio });
}
