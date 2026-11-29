-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "senhaAlteradaEm" TIMESTAMP(3),
ADD COLUMN     "trocarSenha" BOOLEAN NOT NULL DEFAULT false;
