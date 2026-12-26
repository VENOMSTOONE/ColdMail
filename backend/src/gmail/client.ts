import { google, type gmail_v1 } from 'googleapis';
import { getAuthenticatedClient } from './oauth.js';

export interface GmailSendResponse {
  id: string;
  threadId: string;
}

export interface GmailHistoryPage {
  messageIds: string[];
  historyId: string | null;
  nextPageToken: string | null;
}

export interface GmailListPage {
  messageIds: string[];
  nextPageToken: string | null;
}

export interface GmailTransport {
  sendRaw(raw: string): Promise<{ data: GmailSendResponse; fromEmail: string }>;
  getProfile?(): Promise<{ emailAddress: string; historyId: string | null }>;
  listHistory?(params: { startHistoryId: string; pageToken?: string }): Promise<GmailHistoryPage>;
  listMessages?(params: { q?: string; pageToken?: string; maxResults?: number }): Promise<GmailListPage>;
  getMessage?(id: string): Promise<gmail_v1.Schema$Message>;
}

let testTransport: GmailTransport | null = null;

/**
 * Allows automated tests to inject a mocked Gmail transport without ever
 * sending real emails or hitting live Google APIs.
 */
export function setGmailTransportForTests(transport: GmailTransport | null): void {
  testTransport = transport;
}

export function hasTestTransport(): boolean {
  return Boolean(testTransport);
}

export async function sendRawViaGmail(raw: string): Promise<{
  id: string;
  threadId: string;
  fromEmail: string;
}> {
  if (testTransport) {
    const res = await testTransport.sendRaw(raw);
    return {
      id: res.data.id,
      threadId: res.data.threadId,
      fromEmail: res.fromEmail,
    };
  }

  const { client, email } = await getAuthenticatedClient();
  const gmail = google.gmail({ version: 'v1', auth: client });

  const response = await gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw },
  });

  const id = response.data.id;
  const threadId = response.data.threadId;
  if (!id || !threadId) {
    throw new Error('Gmail API response missing message or thread identifier.');
  }

  return {
    id,
    threadId,
    fromEmail: email ?? 'me',
  };
}

export async function getGmailProfile(): Promise<{
  emailAddress: string;
  historyId: string | null;
}> {
  if (testTransport?.getProfile) {
    return testTransport.getProfile();
  }
  const { client, email } = await getAuthenticatedClient();
  const gmail = google.gmail({ version: 'v1', auth: client });
  const res = await gmail.users.getProfile({ userId: 'me' });
  return {
    emailAddress: (res.data.emailAddress ?? email ?? '').toLowerCase(),
    historyId: res.data.historyId ?? null,
  };
}

export async function listGmailHistory(params: {
  startHistoryId: string;
  pageToken?: string;
}): Promise<GmailHistoryPage> {
  if (testTransport?.listHistory) {
    return testTransport.listHistory(params);
  }
  const { client } = await getAuthenticatedClient();
  const gmail = google.gmail({ version: 'v1', auth: client });
  const res = await gmail.users.history.list({
    userId: 'me',
    startHistoryId: params.startHistoryId,
    historyTypes: ['messageAdded'],
    pageToken: params.pageToken,
  });

  const ids = new Set<string>();
  for (const record of res.data.history ?? []) {
    for (const added of record.messagesAdded ?? []) {
      if (added.message?.id) ids.add(added.message.id);
    }
  }

  return {
    messageIds: Array.from(ids),
    historyId: res.data.historyId ?? null,
    nextPageToken: res.data.nextPageToken ?? null,
  };
}

export async function listGmailMessages(params: {
  q?: string;
  pageToken?: string;
  maxResults?: number;
}): Promise<GmailListPage> {
  if (testTransport?.listMessages) {
    return testTransport.listMessages(params);
  }
  const { client } = await getAuthenticatedClient();
  const gmail = google.gmail({ version: 'v1', auth: client });
  const res = await gmail.users.messages.list({
    userId: 'me',
    q: params.q ?? 'in:inbox -in:spam -in:trash',
    pageToken: params.pageToken,
    maxResults: params.maxResults ?? 50,
  });

  return {
    messageIds: (res.data.messages ?? []).map((m) => m.id).filter((id): id is string => Boolean(id)),
    nextPageToken: res.data.nextPageToken ?? null,
  };
}

export async function getGmailMessage(id: string): Promise<gmail_v1.Schema$Message> {
  if (testTransport?.getMessage) {
    return testTransport.getMessage(id);
  }
  const { client } = await getAuthenticatedClient();
  const gmail = google.gmail({ version: 'v1', auth: client });
  const res = await gmail.users.messages.get({
    userId: 'me',
    id,
    format: 'full',
  });
  return res.data;
}
