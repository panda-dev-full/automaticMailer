-- AlterTable
ALTER TABLE "EmailQueue" ADD COLUMN "attachmentsJson" TEXT;

-- AlterTable
ALTER TABLE "EmailTemplate" ADD COLUMN "attachmentsJson" TEXT;
