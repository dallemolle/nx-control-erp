-- DropForeignKey
ALTER TABLE "lancamentos_bancarios" DROP CONSTRAINT "lancamentos_bancarios_centroCustoId_fkey";

-- DropForeignKey
ALTER TABLE "lancamentos_bancarios" DROP CONSTRAINT "lancamentos_bancarios_centroLucroId_fkey";

-- DropForeignKey
ALTER TABLE "lancamentos_bancarios" DROP CONSTRAINT "lancamentos_bancarios_projetoId_fkey";

-- DropForeignKey
ALTER TABLE "lancamentos_bancarios" DROP CONSTRAINT "lancamentos_bancarios_safraId_fkey";

-- DropForeignKey
ALTER TABLE "rateios_lancamento" DROP CONSTRAINT "rateios_lancamento_centroCustoId_fkey";

-- DropForeignKey
ALTER TABLE "rateios_lancamento" DROP CONSTRAINT "rateios_lancamento_centroLucroId_fkey";

-- DropForeignKey
ALTER TABLE "rateios_lancamento" DROP CONSTRAINT "rateios_lancamento_projetoId_fkey";

-- DropForeignKey
ALTER TABLE "rateios_lancamento" DROP CONSTRAINT "rateios_lancamento_safraId_fkey";

-- DropForeignKey
ALTER TABLE "rateios_titulo" DROP CONSTRAINT "rateios_titulo_centroCustoId_fkey";

-- DropForeignKey
ALTER TABLE "rateios_titulo" DROP CONSTRAINT "rateios_titulo_centroLucroId_fkey";

-- DropForeignKey
ALTER TABLE "rateios_titulo" DROP CONSTRAINT "rateios_titulo_projetoId_fkey";

-- DropForeignKey
ALTER TABLE "rateios_titulo" DROP CONSTRAINT "rateios_titulo_safraId_fkey";

-- DropForeignKey
ALTER TABLE "titulos" DROP CONSTRAINT "titulos_centroCustoId_fkey";

-- DropForeignKey
ALTER TABLE "titulos" DROP CONSTRAINT "titulos_centroLucroId_fkey";

-- DropForeignKey
ALTER TABLE "titulos" DROP CONSTRAINT "titulos_projetoId_fkey";

-- DropForeignKey
ALTER TABLE "titulos" DROP CONSTRAINT "titulos_safraId_fkey";

-- AlterTable
ALTER TABLE "lancamentos_bancarios" DROP COLUMN "centroCustoId",
DROP COLUMN "centroLucroId",
DROP COLUMN "projetoId",
DROP COLUMN "safraId";

-- AlterTable
ALTER TABLE "titulos" DROP COLUMN "centroCustoId",
DROP COLUMN "centroLucroId",
DROP COLUMN "projetoId",
DROP COLUMN "safraId";

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "centros_custo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_centroLucroId_fkey" FOREIGN KEY ("centroLucroId") REFERENCES "centros_lucro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "safras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "projetos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "centros_custo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_centroLucroId_fkey" FOREIGN KEY ("centroLucroId") REFERENCES "centros_lucro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "safras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "projetos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
