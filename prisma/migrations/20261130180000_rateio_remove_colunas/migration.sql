-- Recopia dos dados (idempotente): cobre linhas gravadas pelo código antigo entre as duas migrations durante o deploy.
INSERT INTO "rateios_titulo" ("id", "tituloId", "dimensao", "centroCustoId", "percentual")
SELECT gen_random_uuid(), t."id", 'CENTRO_CUSTO', t."centroCustoId", 100 FROM "titulos" t WHERE t."centroCustoId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "rateios_titulo" r WHERE r."tituloId" = t."id" AND r."dimensao" = 'CENTRO_CUSTO');
INSERT INTO "rateios_titulo" ("id", "tituloId", "dimensao", "centroLucroId", "percentual")
SELECT gen_random_uuid(), t."id", 'CENTRO_LUCRO', t."centroLucroId", 100 FROM "titulos" t WHERE t."centroLucroId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "rateios_titulo" r WHERE r."tituloId" = t."id" AND r."dimensao" = 'CENTRO_LUCRO');
INSERT INTO "rateios_titulo" ("id", "tituloId", "dimensao", "safraId", "percentual")
SELECT gen_random_uuid(), t."id", 'SAFRA', t."safraId", 100 FROM "titulos" t WHERE t."safraId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "rateios_titulo" r WHERE r."tituloId" = t."id" AND r."dimensao" = 'SAFRA');
INSERT INTO "rateios_titulo" ("id", "tituloId", "dimensao", "projetoId", "percentual")
SELECT gen_random_uuid(), t."id", 'PROJETO', t."projetoId", 100 FROM "titulos" t WHERE t."projetoId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "rateios_titulo" r WHERE r."tituloId" = t."id" AND r."dimensao" = 'PROJETO');
INSERT INTO "rateios_lancamento" ("id", "lancamentoId", "dimensao", "centroCustoId", "percentual")
SELECT gen_random_uuid(), t."id", 'CENTRO_CUSTO', t."centroCustoId", 100 FROM "lancamentos_bancarios" t WHERE t."centroCustoId" IS NOT NULL AND t."origem" = 'MANUAL' AND NOT EXISTS (SELECT 1 FROM "rateios_lancamento" r WHERE r."lancamentoId" = t."id" AND r."dimensao" = 'CENTRO_CUSTO');
INSERT INTO "rateios_lancamento" ("id", "lancamentoId", "dimensao", "centroLucroId", "percentual")
SELECT gen_random_uuid(), t."id", 'CENTRO_LUCRO', t."centroLucroId", 100 FROM "lancamentos_bancarios" t WHERE t."centroLucroId" IS NOT NULL AND t."origem" = 'MANUAL' AND NOT EXISTS (SELECT 1 FROM "rateios_lancamento" r WHERE r."lancamentoId" = t."id" AND r."dimensao" = 'CENTRO_LUCRO');
INSERT INTO "rateios_lancamento" ("id", "lancamentoId", "dimensao", "safraId", "percentual")
SELECT gen_random_uuid(), t."id", 'SAFRA', t."safraId", 100 FROM "lancamentos_bancarios" t WHERE t."safraId" IS NOT NULL AND t."origem" = 'MANUAL' AND NOT EXISTS (SELECT 1 FROM "rateios_lancamento" r WHERE r."lancamentoId" = t."id" AND r."dimensao" = 'SAFRA');
INSERT INTO "rateios_lancamento" ("id", "lancamentoId", "dimensao", "projetoId", "percentual")
SELECT gen_random_uuid(), t."id", 'PROJETO', t."projetoId", 100 FROM "lancamentos_bancarios" t WHERE t."projetoId" IS NOT NULL AND t."origem" = 'MANUAL' AND NOT EXISTS (SELECT 1 FROM "rateios_lancamento" r WHERE r."lancamentoId" = t."id" AND r."dimensao" = 'PROJETO');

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
