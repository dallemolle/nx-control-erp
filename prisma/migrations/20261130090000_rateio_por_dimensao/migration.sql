-- CreateEnum
CREATE TYPE "DimensaoRateio" AS ENUM ('CENTRO_CUSTO', 'CENTRO_LUCRO', 'SAFRA', 'PROJETO');

-- CreateTable
CREATE TABLE "rateios_titulo" (
    "id" TEXT NOT NULL,
    "tituloId" TEXT NOT NULL,
    "dimensao" "DimensaoRateio" NOT NULL,
    "centroCustoId" TEXT,
    "centroLucroId" TEXT,
    "safraId" TEXT,
    "projetoId" TEXT,
    "percentual" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "rateios_titulo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rateios_lancamento" (
    "id" TEXT NOT NULL,
    "lancamentoId" TEXT NOT NULL,
    "dimensao" "DimensaoRateio" NOT NULL,
    "centroCustoId" TEXT,
    "centroLucroId" TEXT,
    "safraId" TEXT,
    "projetoId" TEXT,
    "percentual" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "rateios_lancamento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rateios_titulo_tituloId_idx" ON "rateios_titulo"("tituloId");

-- CreateIndex
CREATE INDEX "rateios_titulo_safraId_idx" ON "rateios_titulo"("safraId");

-- CreateIndex
CREATE INDEX "rateios_lancamento_lancamentoId_idx" ON "rateios_lancamento"("lancamentoId");

-- CreateIndex
CREATE INDEX "rateios_lancamento_safraId_idx" ON "rateios_lancamento"("safraId");

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_tituloId_fkey" FOREIGN KEY ("tituloId") REFERENCES "titulos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "centros_custo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_centroLucroId_fkey" FOREIGN KEY ("centroLucroId") REFERENCES "centros_lucro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "safras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "projetos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_lancamentoId_fkey" FOREIGN KEY ("lancamentoId") REFERENCES "lancamentos_bancarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "centros_custo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_centroLucroId_fkey" FOREIGN KEY ("centroLucroId") REFERENCES "centros_lucro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "safras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "projetos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Checks (rateios_titulo)
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_dimensao_check" CHECK (
  ("dimensao" = 'CENTRO_CUSTO' AND "centroCustoId" IS NOT NULL AND "centroLucroId" IS NULL AND "safraId" IS NULL AND "projetoId" IS NULL)
  OR ("dimensao" = 'CENTRO_LUCRO' AND "centroCustoId" IS NULL AND "centroLucroId" IS NOT NULL AND "safraId" IS NULL AND "projetoId" IS NULL)
  OR ("dimensao" = 'SAFRA' AND "centroCustoId" IS NULL AND "centroLucroId" IS NULL AND "safraId" IS NOT NULL AND "projetoId" IS NULL)
  OR ("dimensao" = 'PROJETO' AND "centroCustoId" IS NULL AND "centroLucroId" IS NULL AND "safraId" IS NULL AND "projetoId" IS NOT NULL)
);
ALTER TABLE "rateios_titulo" ADD CONSTRAINT "rateios_titulo_percentual_check" CHECK ("percentual" > 0 AND "percentual" <= 100);

-- Índices únicos parciais (rateios_titulo)
CREATE UNIQUE INDEX "rateios_titulo_tituloId_centroCustoId_key" ON "rateios_titulo"("tituloId", "centroCustoId") WHERE "centroCustoId" IS NOT NULL;
CREATE UNIQUE INDEX "rateios_titulo_tituloId_centroLucroId_key" ON "rateios_titulo"("tituloId", "centroLucroId") WHERE "centroLucroId" IS NOT NULL;
CREATE UNIQUE INDEX "rateios_titulo_tituloId_safraId_key" ON "rateios_titulo"("tituloId", "safraId") WHERE "safraId" IS NOT NULL;
CREATE UNIQUE INDEX "rateios_titulo_tituloId_projetoId_key" ON "rateios_titulo"("tituloId", "projetoId") WHERE "projetoId" IS NOT NULL;

-- Cópia dos dados (titulos)
INSERT INTO "rateios_titulo" ("id", "tituloId", "dimensao", "centroCustoId", "percentual")
SELECT gen_random_uuid(), "id", 'CENTRO_CUSTO', "centroCustoId", 100 FROM "titulos" WHERE "centroCustoId" IS NOT NULL;
INSERT INTO "rateios_titulo" ("id", "tituloId", "dimensao", "centroLucroId", "percentual")
SELECT gen_random_uuid(), "id", 'CENTRO_LUCRO', "centroLucroId", 100 FROM "titulos" WHERE "centroLucroId" IS NOT NULL;
INSERT INTO "rateios_titulo" ("id", "tituloId", "dimensao", "safraId", "percentual")
SELECT gen_random_uuid(), "id", 'SAFRA', "safraId", 100 FROM "titulos" WHERE "safraId" IS NOT NULL;
INSERT INTO "rateios_titulo" ("id", "tituloId", "dimensao", "projetoId", "percentual")
SELECT gen_random_uuid(), "id", 'PROJETO', "projetoId", 100 FROM "titulos" WHERE "projetoId" IS NOT NULL;

-- Checks (rateios_lancamento)
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_dimensao_check" CHECK (
  ("dimensao" = 'CENTRO_CUSTO' AND "centroCustoId" IS NOT NULL AND "centroLucroId" IS NULL AND "safraId" IS NULL AND "projetoId" IS NULL)
  OR ("dimensao" = 'CENTRO_LUCRO' AND "centroCustoId" IS NULL AND "centroLucroId" IS NOT NULL AND "safraId" IS NULL AND "projetoId" IS NULL)
  OR ("dimensao" = 'SAFRA' AND "centroCustoId" IS NULL AND "centroLucroId" IS NULL AND "safraId" IS NOT NULL AND "projetoId" IS NULL)
  OR ("dimensao" = 'PROJETO' AND "centroCustoId" IS NULL AND "centroLucroId" IS NULL AND "safraId" IS NULL AND "projetoId" IS NOT NULL)
);
ALTER TABLE "rateios_lancamento" ADD CONSTRAINT "rateios_lancamento_percentual_check" CHECK ("percentual" > 0 AND "percentual" <= 100);

-- Índices únicos parciais (rateios_lancamento)
CREATE UNIQUE INDEX "rateios_lancamento_lancamentoId_centroCustoId_key" ON "rateios_lancamento"("lancamentoId", "centroCustoId") WHERE "centroCustoId" IS NOT NULL;
CREATE UNIQUE INDEX "rateios_lancamento_lancamentoId_centroLucroId_key" ON "rateios_lancamento"("lancamentoId", "centroLucroId") WHERE "centroLucroId" IS NOT NULL;
CREATE UNIQUE INDEX "rateios_lancamento_lancamentoId_safraId_key" ON "rateios_lancamento"("lancamentoId", "safraId") WHERE "safraId" IS NOT NULL;
CREATE UNIQUE INDEX "rateios_lancamento_lancamentoId_projetoId_key" ON "rateios_lancamento"("lancamentoId", "projetoId") WHERE "projetoId" IS NOT NULL;

-- Cópia dos dados (lancamentos_bancarios)
INSERT INTO "rateios_lancamento" ("id", "lancamentoId", "dimensao", "centroCustoId", "percentual")
SELECT gen_random_uuid(), "id", 'CENTRO_CUSTO', "centroCustoId", 100 FROM "lancamentos_bancarios" WHERE "centroCustoId" IS NOT NULL AND "origem" = 'MANUAL';
INSERT INTO "rateios_lancamento" ("id", "lancamentoId", "dimensao", "centroLucroId", "percentual")
SELECT gen_random_uuid(), "id", 'CENTRO_LUCRO', "centroLucroId", 100 FROM "lancamentos_bancarios" WHERE "centroLucroId" IS NOT NULL AND "origem" = 'MANUAL';
INSERT INTO "rateios_lancamento" ("id", "lancamentoId", "dimensao", "safraId", "percentual")
SELECT gen_random_uuid(), "id", 'SAFRA', "safraId", 100 FROM "lancamentos_bancarios" WHERE "safraId" IS NOT NULL AND "origem" = 'MANUAL';
INSERT INTO "rateios_lancamento" ("id", "lancamentoId", "dimensao", "projetoId", "percentual")
SELECT gen_random_uuid(), "id", 'PROJETO', "projetoId", 100 FROM "lancamentos_bancarios" WHERE "projetoId" IS NOT NULL AND "origem" = 'MANUAL';
