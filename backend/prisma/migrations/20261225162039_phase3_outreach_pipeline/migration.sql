-- AlterTable
ALTER TABLE "Outreach" ADD COLUMN "emailBody" TEXT;
ALTER TABLE "Outreach" ADD COLUMN "emailSubject" TEXT;
ALTER TABLE "Outreach" ADD COLUMN "outreachDate" DATETIME;

-- CreateTable
CREATE TABLE "OutreachActivity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "outreachId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "externalRef" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OutreachActivity_outreachId_fkey" FOREIGN KEY ("outreachId") REFERENCES "Outreach" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OutreachActivity_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "OutreachActivity_outreachId_createdAt_idx" ON "OutreachActivity"("outreachId", "createdAt");

-- CreateIndex
CREATE INDEX "OutreachActivity_contactId_idx" ON "OutreachActivity"("contactId");

-- CreateIndex
CREATE INDEX "OutreachActivity_type_idx" ON "OutreachActivity"("type");
