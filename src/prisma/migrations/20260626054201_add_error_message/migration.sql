-- AlterTable
ALTER TABLE "EmailQueue" ADD COLUMN "errorMessage" TEXT;
ALTER TABLE "EmailQueue" ADD COLUMN "processedAt" DATETIME;
