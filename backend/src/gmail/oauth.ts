import crypto from 'node:crypto';
import { google } from 'googleapis';
import { config } from '../config.js';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/errorHandler.js';
import { clearTokens, loadTokens, saveTokens } from './tokenStore.js';

export const GMAIL_READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  GMAIL_READ_SCOPE,
  'https://www.googleapis.com/auth/userinfo.email',
];

export function hasReadScope(scopeString?: string | null): boolean {
  if (!scopeString) return false;
  return scopeString.split(/\s+/).includes(GMAIL_READ_SCOPE);
}

const STATE_TTL_MS = 10 * 60 * 1000;
const pendingStates = new Map<string, number>();

export function isGmailConfigured(): boolean {
  return Boolean(config.google.clientId && config.google.clientSecret);
}

export function createOAuth2Client() {
  if (!isGmailConfigured()) {
    throw new HttpError(
      503,
      'Gmail OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.'
    );
  }
  return new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri
  );
}

export function generateOAuthState(): string {
  const now = Date.now();
  for (const [k, exp] of pendingStates.entries()) {
    if (exp < now) pendingStates.delete(k);
  }
  const state = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, now + STATE_TTL_MS);
  return state;
}

export function validateAndConsumeOAuthState(state: string): boolean {
  if (!state || typeof state !== 'string') return false;
  const expiresAt = pendingStates.get(state);
  if (!expiresAt) return false;
  pendingStates.delete(state);
  return expiresAt >= Date.now();
}

export function getAuthUrl(): { url: string; state: string } {
  const client = createOAuth2Client();
  const state = generateOAuthState();
  const url = client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: true,
    scope: GMAIL_SCOPES,
    state,
  });
  return { url, state };
}

export async function handleOAuthCallback(code: string, state: string): Promise<{ email: string }> {
  if (!validateAndConsumeOAuthState(state)) {
    throw new HttpError(400, 'Invalid or expired OAuth state parameter.');
  }
  if (!code) {
    throw new HttpError(400, 'Missing authorization code from Google.');
  }

  const client = createOAuth2Client();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: 'v2', auth: client });
  const profile = await oauth2.userinfo.get();
  const email = profile.data.email;
  if (!email) {
    throw new HttpError(502, 'Could not retrieve Gmail account email from Google.');
  }

  const existing = loadTokens();
  saveTokens({
    access_token: tokens.access_token ?? existing?.access_token ?? null,
    refresh_token: tokens.refresh_token ?? existing?.refresh_token ?? null,
    scope: tokens.scope ?? existing?.scope ?? null,
    token_type: tokens.token_type ?? existing?.token_type ?? null,
    expiry_date: tokens.expiry_date ?? existing?.expiry_date ?? null,
    email,
    updatedAt: new Date().toISOString(),
  });

  await prisma.gmailSync.upsert({
    where: { accountEmail: email },
    create: {
      accountEmail: email,
      syncStatus: 'IDLE',
      isEnabled: true,
      lastAttemptAt: new Date(),
      lastError: null,
    },
    update: {
      syncStatus: 'IDLE',
      isEnabled: true,
      lastAttemptAt: new Date(),
      lastError: null,
    },
  });

  return { email };
}

export async function getAuthenticatedClient() {
  const stored = loadTokens();
  if (!stored || (!stored.refresh_token && !stored.access_token)) {
    throw new HttpError(401, 'Gmail account is not connected. Connect Gmail in Settings first.');
  }

  const client = createOAuth2Client();
  client.setCredentials({
    access_token: stored.access_token ?? undefined,
    refresh_token: stored.refresh_token ?? undefined,
    scope: stored.scope ?? undefined,
    token_type: stored.token_type ?? undefined,
    expiry_date: stored.expiry_date ?? undefined,
  });

  client.on('tokens', (refreshed) => {
    const current = loadTokens();
    saveTokens({
      access_token: refreshed.access_token ?? current?.access_token ?? null,
      refresh_token: refreshed.refresh_token ?? current?.refresh_token ?? null,
      scope: refreshed.scope ?? current?.scope ?? null,
      token_type: refreshed.token_type ?? current?.token_type ?? null,
      expiry_date: refreshed.expiry_date ?? current?.expiry_date ?? null,
      email: current?.email ?? null,
      updatedAt: new Date().toISOString(),
    });
  });

  return { client, email: stored.email ?? null };
}

export async function disconnectGmail(): Promise<void> {
  const stored = loadTokens();
  if (stored?.access_token && isGmailConfigured()) {
    try {
      const client = createOAuth2Client();
      await client.revokeToken(stored.access_token);
    } catch {
      // Best-effort revocation; always wipe local tokens
    }
  }
  clearTokens();

  await prisma.gmailSync.updateMany({
    data: {
      syncStatus: 'DISCONNECTED',
      isEnabled: false,
      lastError: null,
    },
  });
}

export async function getGmailConnectionStatus() {
  const stored = loadTokens();
  const records = await prisma.gmailSync.findMany({
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      accountEmail: true,
      syncStatus: true,
      lastAttemptAt: true,
      lastSyncAt: true,
      lastError: true,
      isEnabled: true,
    },
  });

  const active = records.find((r) => r.isEnabled) ?? records[0] ?? null;
  const connected = Boolean(stored && (stored.refresh_token || stored.access_token) && active?.isEnabled);
  const readGranted = connected ? hasReadScope(stored?.scope) : false;

  return {
    configured: isGmailConfigured(),
    connected,
    hasReadPermission: readGranted,
    needsScopeUpgrade: connected && !readGranted,
    accountEmail: connected ? (stored?.email ?? active?.accountEmail ?? null) : null,
    syncStatus: connected ? (active?.syncStatus ?? 'IDLE') : 'DISCONNECTED',
    lastCheckedAt: active?.lastAttemptAt ?? null,
    lastSyncAt: active?.lastSyncAt ?? null,
    lastError: active?.lastError ?? null,
    redirectUri: config.google.redirectUri,
  };
}
