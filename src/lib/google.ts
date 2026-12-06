import { google } from 'googleapis';

/**
 * Read-only scopes used for the Gmail + Drive connection. Sign-in is handled
 * separately by Supabase, so these never widen the login consent screen.
 */
export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
];

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const GOOGLE_STATE_COOKIE = 'hisaab_google_oauth_state';
export const GOOGLE_REDIRECT_COOKIE = 'hisaab_google_oauth_redirect';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

export type GoogleOAuthClient = InstanceType<typeof google.auth.OAuth2>;

export function isGoogleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

/**
 * Google requires the redirect URI to match the OAuth client exactly, so an
 * explicit env var wins. Otherwise use the host the browser actually opened:
 * Next's request.url is normalized to localhost under `next dev`.
 */
export function resolveGoogleRedirectUri(request: Request): string {
  const configured = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim();
  if (configured) return configured;

  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
  const protocol = request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
  return `${protocol}://${host}/api/google/callback`;
}

export function createGoogleOAuthClient(redirectUri?: string): GoogleOAuthClient {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('Google OAuth is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local.');
  }
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function buildGoogleConsentUrl(state: string, redirectUri: string): string {
  const client = createGoogleOAuthClient(redirectUri);
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: true,
    scope: GOOGLE_SCOPES,
    state,
  });
}

export function clientForRefreshToken(refreshToken: string): GoogleOAuthClient {
  const client = createGoogleOAuthClient();
  client.setCredentials({ refresh_token: refreshToken });
  return client;
}

export async function fetchGoogleAccountEmail(client: GoogleOAuthClient): Promise<string | null> {
  const oauth2 = google.oauth2({ version: 'v2', auth: client });
  const { data } = await oauth2.userinfo.get();
  return data.email ?? null;
}

export function hasGoogleScope(scopes: string[], scope: string): boolean {
  return scopes.some((value) => value === scope || value.endsWith(scope.replace('https://www.googleapis.com/auth/', '')));
}

export interface GooglePdfItem {
  id: string;
  name: string;
  source: 'gmail' | 'drive';
  modifiedTime: string | null;
  size: number | null;
  link: string;
}

type GmailPart = {
  filename?: string | null;
  mimeType?: string | null;
  body?: { attachmentId?: string | null; size?: number | null } | null;
  parts?: GmailPart[] | null;
};

function collectAttachmentParts(part: GmailPart | null | undefined, found: GmailPart[] = []): GmailPart[] {
  if (!part) return found;
  if (part.body?.attachmentId && part.filename) found.push(part);
  for (const child of part.parts ?? []) collectAttachmentParts(child, found);
  return found;
}

/** Recent PDF attachments in Gmail, newest first. */
export async function listGmailStatementPdfs(client: GoogleOAuthClient, limit = 8): Promise<GooglePdfItem[]> {
  const gmail = google.gmail({ version: 'v1', auth: client });
  const listing = await gmail.users.messages.list({
    userId: 'me',
    q: 'has:attachment filename:pdf newer_than:365d',
    maxResults: Math.min(limit, 20),
  });

  const messages = listing.data.messages ?? [];
  const batches = await Promise.all(
    messages.map(async (message) => {
      if (!message.id) return [];
      const detail = await gmail.users.messages.get({ userId: 'me', id: message.id, format: 'full' });
      const parts = collectAttachmentParts(detail.data.payload as GmailPart | undefined);
      const receivedAt = detail.data.internalDate
        ? new Date(Number(detail.data.internalDate)).toISOString()
        : null;

      return parts
        .filter((part) => part.filename?.toLowerCase().endsWith('.pdf') && part.body?.attachmentId)
        .map<GooglePdfItem>((part) => ({
          id: `${message.id}:${part.body?.attachmentId}`,
          name: part.filename || 'statement.pdf',
          source: 'gmail',
          modifiedTime: receivedAt,
          size: part.body?.size ?? null,
          link: `https://mail.google.com/mail/u/0/#all/${message.id}`,
        }));
    })
  );

  return batches.flat().slice(0, limit);
}

/** Recent PDFs visible to the connected Google account in Drive. */
export async function listDriveStatementPdfs(client: GoogleOAuthClient, limit = 8): Promise<GooglePdfItem[]> {
  const drive = google.drive({ version: 'v3', auth: client });
  const { data } = await drive.files.list({
    pageSize: limit,
    q: "mimeType = 'application/pdf' and trashed = false",
    fields: 'files(id,name,size,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
  });

  return (data.files ?? [])
    .filter((file) => Boolean(file.id))
    .map<GooglePdfItem>((file) => ({
      id: file.id as string,
      name: file.name || 'statement.pdf',
      source: 'drive',
      modifiedTime: file.modifiedTime ?? null,
      size: file.size ? Number(file.size) : null,
      link: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
    }));
}

export function describeGoogleError(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message: unknown }).message);
    if (message.includes('invalid_grant')) {
      return 'Google access expired or was revoked. Disconnect and connect Google again.';
    }
    return message;
  }
  return 'Google rejected the request.';
}
