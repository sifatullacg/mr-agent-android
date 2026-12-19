// Live Google Docs, Drive, and Gmail API helpers using in-memory OAuth Bearer tokens.
// Never uses fake/mocked data.

export interface DriveDocSummary {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink?: string;
}

export interface DocDetail {
  documentId: string;
  title: string;
  textContent: string;
  endIndex: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  bodyText: string;
  unread: boolean;
}

export class WorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

async function workspaceFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 || res.status === 403) {
    let detail = 'Google Workspace authorization expired or insufficient permissions.';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) detail = json.error.message;
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new WorkspaceAuthError(detail, res.status);
  }
  if (!res.ok) {
    let detail = `Google API error (${res.status})`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) detail = json.error.message;
    } catch {
      // Ignore non-JSON
    }
    throw new Error(detail);
  }
  return res;
}

// --- Google Drive + Docs API ---

export async function listGoogleDocs(token: string, pageSize = 15): Promise<DriveDocSummary[]> {
  const q = encodeURIComponent("mimeType='application/vnd.google-apps.document' and trashed=false");
  const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=${pageSize}&orderBy=modifiedTime%20desc&fields=${fields}`;
  const res = await workspaceFetch(url, token);
  const data = (await res.json()) as { files?: DriveDocSummary[] };
  return Array.isArray(data.files) ? data.files : [];
}

function extractDocsText(body: unknown): { text: string; endIndex: number } {
  const content = (body as { content?: Array<Record<string, unknown>> })?.content;
  if (!Array.isArray(content)) return { text: '', endIndex: 1 };

  const chunks: string[] = [];
  let maxIndex = 1;
  for (const el of content) {
    const endIdx = typeof el.endIndex === 'number' ? el.endIndex : 1;
    if (endIdx > maxIndex) maxIndex = endIdx;
    const paragraph = el.paragraph as { elements?: Array<{ textRun?: { content?: string } }> } | undefined;
    if (paragraph && Array.isArray(paragraph.elements)) {
      for (const pe of paragraph.elements) {
        if (typeof pe.textRun?.content === 'string') {
          chunks.push(pe.textRun.content);
        }
      }
    }
  }
  return { text: chunks.join(''), endIndex: Math.max(1, maxIndex - 1) };
}

export async function getGoogleDoc(token: string, documentId: string): Promise<DocDetail> {
  const url = `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`;
  const res = await workspaceFetch(url, token);
  const data = (await res.json()) as { documentId: string; title?: string; body?: unknown };
  const parsed = extractDocsText(data.body);
  return {
    documentId: data.documentId,
    title: data.title || 'Untitled Document',
    textContent: parsed.text,
    endIndex: parsed.endIndex,
  };
}

export async function createGoogleDoc(
  token: string,
  title: string,
  initialBody?: string
): Promise<DocDetail> {
  const res = await workspaceFetch('https://docs.googleapis.com/v1/documents', token, {
    method: 'POST',
    body: JSON.stringify({ title: title.trim() || 'Mr AGENT Report' }),
  });
  const created = (await res.json()) as { documentId: string; title?: string };
  if (initialBody && initialBody.trim()) {
    await appendTextToGoogleDoc(token, created.documentId, initialBody.trim(), 1);
  }
  return getGoogleDoc(token, created.documentId);
}

export async function appendTextToGoogleDoc(
  token: string,
  documentId: string,
  textToAppend: string,
  insertIndex: number
): Promise<void> {
  const url = `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`;
  const payloadText = textToAppend.endsWith('\n') ? textToAppend : `${textToAppend}\n`;
  await workspaceFetch(url, token, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          insertText: {
            location: { index: Math.max(1, insertIndex) },
            text: insertIndex > 1 ? `\n${payloadText}` : payloadText,
          },
        },
      ],
    }),
  });
}

export async function trashGoogleDoc(token: string, documentId: string): Promise<void> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(documentId)}`;
  await workspaceFetch(url, token, {
    method: 'PATCH',
    body: JSON.stringify({ trashed: true }),
  });
}

// --- Gmail API ---

function decodeBase64Url(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPayloadPart[];
}

function extractPlainBody(payload?: GmailPayloadPart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const found = extractPlainBody(part);
      if (found) return found;
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function getHeader(headers: Array<{ name?: string; value?: string }> | undefined, name: string): string {
  if (!Array.isArray(headers)) return '';
  const match = headers.find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return match?.value || '';
}

export async function listGmailMessages(token: string, maxResults = 12): Promise<GmailMessageSummary[]> {
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&labelIds=INBOX`;
  const listRes = await workspaceFetch(listUrl, token);
  const listData = (await listRes.json()) as { messages?: Array<{ id: string; threadId: string }> };
  const refs = Array.isArray(listData.messages) ? listData.messages : [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.slice(0, maxResults).map(async (ref) => {
      const msgUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`;
      const res = await workspaceFetch(msgUrl, token);
      const msg = (await res.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        labelIds?: string[];
        payload?: GmailPayloadPart & { headers?: Array<{ name?: string; value?: string }> };
      };
      return {
        id: msg.id,
        threadId: msg.threadId,
        from: getHeader(msg.payload?.headers, 'From') || 'Unknown sender',
        subject: getHeader(msg.payload?.headers, 'Subject') || '(No subject)',
        date: getHeader(msg.payload?.headers, 'Date') || '',
        snippet: msg.snippet || '',
        bodyText: extractPlainBody(msg.payload) || msg.snippet || '',
        unread: Array.isArray(msg.labelIds) && msg.labelIds.includes('UNREAD'),
      } satisfies GmailMessageSummary;
    })
  );

  return details;
}

export async function sendGmailMessage(
  token: string,
  to: string,
  subject: string,
  bodyText: string
): Promise<{ id: string }> {
  // Encode subject safely as UTF-8 RFC 2047 so Bangla/Hindi/Urdu/Arabic subjects send cleanly
  const encodedSubject = `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(subject.trim())))}?=`;
  const rawMessage = [
    `To: ${to.trim()}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    bodyText,
  ].join('\r\n');

  const res = await workspaceFetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', token, {
    method: 'POST',
    body: JSON.stringify({ raw: encodeBase64Url(rawMessage) }),
  });
  return (await res.json()) as { id: string };
}

export async function trashGmailMessage(token: string, messageId: string): Promise<void> {
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`;
  await workspaceFetch(url, token, { method: 'POST' });
}
