import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { prisma } from './prisma.js';
import { HttpError } from '../middleware/errorHandler.js';

export const BACKUP_DIR = path.join(config.dataDir, 'backups');
const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'utf8');

export interface BackupEntry {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  sha256: string | null;
  verified: boolean;
}

export function getSqliteDbPath(): string {
  const url = config.databaseUrl;
  if (!url.startsWith('file:')) {
    throw new HttpError(400, 'Backup is only supported for local SQLite file databases.');
  }
  const rawPath = url.slice('file:'.length);
  const prismaDir = path.resolve(config.dataDir, '..', 'prisma');
  return path.isAbsolute(rawPath) ? rawPath : path.resolve(prismaDir, rawPath);
}

function sha256OfFile(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function assertSafeBackupFileName(fileName: string): string {
  const trimmed = fileName.trim();
  if (
    !trimmed ||
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    !trimmed.endsWith('.db')
  ) {
    throw new HttpError(400, 'Invalid backup file name.');
  }
  const resolved = path.resolve(BACKUP_DIR, trimmed);
  const relative = path.relative(BACKUP_DIR, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new HttpError(400, 'Backup path is outside the allowed backup directory.');
  }
  return resolved;
}

function hasValidSqliteHeader(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    return bytesRead === 16 && buf.equals(SQLITE_HEADER);
  } finally {
    fs.closeSync(fd);
  }
}

export function listBackups(): BackupEntry[] {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db'));

  return files
    .map((fileName) => {
      const fullPath = path.join(BACKUP_DIR, fileName);
      const stat = fs.statSync(fullPath);
      const metaPath = `${fullPath}.meta.json`;
      let sha256: string | null = null;
      let verified = false;
      if (fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { sha256?: string };
          sha256 = meta.sha256 ?? null;
          verified = Boolean(sha256 && sha256OfFile(fullPath) === sha256);
        } catch {
          verified = false;
        }
      } else {
        verified = hasValidSqliteHeader(fullPath);
      }
      return {
        fileName,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        sha256,
        verified,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Creates a consistent snapshot of the SQLite database using VACUUM INTO.
 * Never includes Gmail tokens, .keystore, or .env files.
 */
export async function createBackup(prefix = 'coldmail-backup'): Promise<BackupEntry> {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `${prefix}-${stamp}.db`;
  const targetPath = path.join(BACKUP_DIR, fileName);
  const escapedTarget = targetPath.replace(/'/g, "''");

  await prisma.$executeRawUnsafe(`VACUUM INTO '${escapedTarget}'`);

  const stat = fs.statSync(targetPath);
  const sha256 = sha256OfFile(targetPath);
  const counts = {
    companies: await prisma.company.count(),
    contacts: await prisma.contact.count(),
    outreaches: await prisma.outreach.count(),
    emailMessages: await prisma.emailMessage.count(),
    followUps: await prisma.followUp.count(),
    emailTemplates: await prisma.emailTemplate.count(),
  };

  fs.writeFileSync(
    `${targetPath}.meta.json`,
    JSON.stringify({ fileName, sha256, createdAt: new Date().toISOString(), counts }, null, 2),
    { mode: 0o600 }
  );

  return {
    fileName,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
    sha256,
    verified: true,
  };
}

export function validateBackup(fileName: string): { fullPath: string; valid: boolean } {
  const fullPath = assertSafeBackupFileName(fileName);
  if (!fs.existsSync(fullPath)) {
    throw new HttpError(404, 'Backup file not found.');
  }
  if (!hasValidSqliteHeader(fullPath)) {
    throw new HttpError(400, 'Selected file is not a valid SQLite database.');
  }
  const metaPath = `${fullPath}.meta.json`;
  if (fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { sha256?: string };
    if (meta.sha256 && sha256OfFile(fullPath) !== meta.sha256) {
      throw new HttpError(400, 'Backup checksum verification failed. File may be corrupted.');
    }
  }
  return { fullPath, valid: true };
}

/**
 * Safely restores a validated backup: creates a pre-restore safety snapshot,
 * swaps the active database, verifies connectivity, and rolls back on failure.
 */
export async function restoreBackup(fileName: string): Promise<{
  restoredFrom: string;
  safetyBackup: string;
}> {
  const { fullPath: backupPath } = validateBackup(fileName);
  const activeDbPath = getSqliteDbPath();

  const safety = await createBackup('pre-restore');
  const safetyPath = path.join(BACKUP_DIR, safety.fileName);

  await prisma.$disconnect();
  try {
    fs.copyFileSync(backupPath, activeDbPath);
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    await prisma.contact.count();
  } catch (err) {
    // Roll back to pre-restore safety snapshot
    await prisma.$disconnect().catch(() => null);
    if (fs.existsSync(safetyPath)) {
      fs.copyFileSync(safetyPath, activeDbPath);
    }
    await prisma.$connect().catch(() => null);
    throw new HttpError(
      500,
      `Restore failed and rolled back safely: ${err instanceof Error ? err.message : 'unknown error'}`
    );
  }

  return {
    restoredFrom: fileName,
    safetyBackup: safety.fileName,
  };
}
