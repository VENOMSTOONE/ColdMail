-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN "defaultResumeId" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN "defaultSignature" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN "senderEmail" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN "senderFullName" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_EmailTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'JOB_INQUIRY',
    "description" TEXT,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "variables" TEXT,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_EmailTemplate" ("body", "category", "createdAt", "id", "isDefault", "name", "subject", "updatedAt", "usageCount", "variables") SELECT "body", "category", "createdAt", "id", "isDefault", "name", "subject", "updatedAt", "usageCount", "variables" FROM "EmailTemplate";
DROP TABLE "EmailTemplate";
ALTER TABLE "new_EmailTemplate" RENAME TO "EmailTemplate";
CREATE UNIQUE INDEX "EmailTemplate_name_key" ON "EmailTemplate"("name");
CREATE INDEX "EmailTemplate_category_idx" ON "EmailTemplate"("category");
CREATE INDEX "EmailTemplate_isFavorite_idx" ON "EmailTemplate"("isFavorite");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
