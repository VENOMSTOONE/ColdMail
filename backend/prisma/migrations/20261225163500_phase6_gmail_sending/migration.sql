-- AlterTable
ALTER TABLE "EmailMessage" ADD COLUMN "clientRequestId" TEXT;
ALTER TABLE "EmailMessage" ADD COLUMN "errorMessage" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "EmailMessage_clientRequestId_key" ON "EmailMessage"("clientRequestId");

