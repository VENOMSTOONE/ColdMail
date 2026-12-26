-- CreateTable
CREATE TABLE "AppSettings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "followUpFirstDays" INTEGER NOT NULL DEFAULT 4,
    "followUpSecondDays" INTEGER NOT NULL DEFAULT 5,
    "followUpThirdDays" INTEGER NOT NULL DEFAULT 7,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_FollowUp" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contactId" TEXT NOT NULL,
    "outreachId" TEXT,
    "sequenceNumber" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "dueAt" DATETIME NOT NULL,
    "isManuallyEdited" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "type" TEXT NOT NULL DEFAULT 'EMAIL',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FollowUp_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FollowUp_outreachId_fkey" FOREIGN KEY ("outreachId") REFERENCES "Outreach" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_FollowUp" ("completedAt", "contactId", "createdAt", "dueAt", "id", "note", "outreachId", "priority", "status", "title", "type", "updatedAt") SELECT "completedAt", "contactId", "createdAt", "dueAt", "id", "note", "outreachId", "priority", "status", "title", "type", "updatedAt" FROM "FollowUp";
DROP TABLE "FollowUp";
ALTER TABLE "new_FollowUp" RENAME TO "FollowUp";
CREATE INDEX "FollowUp_contactId_idx" ON "FollowUp"("contactId");
CREATE INDEX "FollowUp_outreachId_idx" ON "FollowUp"("outreachId");
CREATE INDEX "FollowUp_outreachId_sequenceNumber_idx" ON "FollowUp"("outreachId", "sequenceNumber");
CREATE INDEX "FollowUp_status_dueAt_idx" ON "FollowUp"("status", "dueAt");
CREATE INDEX "FollowUp_dueAt_idx" ON "FollowUp"("dueAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
