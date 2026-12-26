import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

export interface StoredGmailTokens {
  access_token?: string | null;
  refresh_token?: string | null;
  scope?: string | null;
  token_type?: string | null;
  expiry_date?: number | null;
  email?: string | null;
  updatedAt: string;
}

const TOKEN_FILE = path.join(config.dataDir, 'gmail-tokens.enc');
const KEY_FILE = path.join(config.dataDir, '.keystore');

function ensureDataDir(): void {
  fs.mkdirSync(config.dataDir, { recursive: true });
}

function getEncryptionKey(): Buffer {
  if (config.google.tokenEncryptionKey && /^[0-9a-f]{64}$/i.test(config.google.tokenEncryptionKey)) {
    return Buffer.from(config.google.tokenEncryptionKey, 'hex');
  }
  ensureDataDir();
  if (fs.existsSync(KEY_FILE)) {
    const raw = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

/**
 * Persists OAuth tokens encrypted locally with AES-256-GCM.
 * Designed as a swappable adapter so OS-level keychain storage (e.g. keytar /
 * Windows Credential Manager) can be plugged in without changing callers.
 */
export function saveTokens(tokens: StoredGmailTokens): void {
  ensureDataDir();
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const payload = JSON.stringify({
    ...tokens,
    updatedAt: new Date().toISOString(),
  });
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const envelope = JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: authTag.toString('base64'),
    data: encrypted.toString('base64'),
  });
  fs.writeFileSync(TOKEN_FILE, envelope, { mode: 0o600 });
}

export function loadTokens(): StoredGmailTokens | null {
  if (!fs.existsSync(TOKEN_FILE)) return null;
  try {
    const raw = fs.readFileSync(TOKEN_FILE, 'utf8');
    const envelope = JSON.parse(raw) as { v: number; iv: string; tag: string; data: string };
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(envelope.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(envelope.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(decrypted) as StoredGmailTokens;
  } catch {
    return null;
  }
}

export function clearTokens(): void {
  if (fs.existsSync(TOKEN_FILE)) {
    fs.unlinkSync(TOKEN_FILE);
  }
}
