'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  HardDrive,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from 'lucide-react';

interface GoogleConnection {
  google_email: string;
  scopes: string[];
  status: 'connected' | 'error' | 'revoked';
  error_msg: string | null;
  connected_at: string;
  last_checked_at: string | null;
}

interface GoogleStatus {
  configured: boolean;
  redirectUri: string;
  connected: boolean;
  connection: GoogleConnection | null;
  requiredScopes: string[];
}

interface GoogleItem {
  id: string;
  name: string;
  source: 'gmail' | 'drive';
  modifiedTime: string | null;
  size: number | null;
  link: string;
}

type Source = 'gmail' | 'drive';

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

function GoogleGlyph({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303C33.64 32.657 29.223 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  );
}

async function fetchGoogleStatus(): Promise<GoogleStatus> {
  const response = await fetch('/api/google/status', { cache: 'no-store' });
  const data = (await response.json().catch(() => ({}))) as GoogleStatus & { error?: string };
  if (!response.ok || data.error) {
    throw new Error(data.error || 'Could not read the Google connection.');
  }
  return data;
}

function formatSize(bytes: number | null): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function GoogleConnectPanel() {
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [copied, setCopied] = useState(false);

  const [source, setSource] = useState<Source>('gmail');
  const [items, setItems] = useState<GoogleItem[]>([]);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setStatusError(null);
    try {
      setStatus(await fetchGoogleStatus());
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Could not read the Google connection.');
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetchGoogleStatus()
      .then((data) => {
        if (!active) return;
        setStatus(data);
        setStatusError(null);
      })
      .catch((error: unknown) => {
        if (active) {
          setStatusError(error instanceof Error ? error.message : 'Could not read the Google connection.');
        }
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const checkAccess = async (nextSource: Source) => {
    setSource(nextSource);
    setLoadingItems(true);
    setItemsError(null);
    setItems([]);
    try {
      const response = await fetch(`/api/google/items?source=${nextSource}`, { cache: 'no-store' });
      const data = (await response.json().catch(() => ({}))) as { items?: GoogleItem[]; error?: string };
      if (!response.ok || data.error) throw new Error(data.error || 'Google did not return any files.');
      setItems(data.items ?? []);
      await loadStatus();
    } catch (error) {
      setItemsError(error instanceof Error ? error.message : 'Google did not return any files.');
    } finally {
      setLoadingItems(false);
    }
  };

  const copyRedirectUri = async () => {
    if (!status) return;
    try {
      await navigator.clipboard.writeText(status.redirectUri);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const disconnect = async () => {
    setDisconnecting(true);
    try {
      const response = await fetch('/api/google/disconnect', { method: 'POST' });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok || data.error) throw new Error(data.error || 'Could not disconnect Google.');
      setConfirmingDisconnect(false);
      setItems([]);
      await loadStatus();
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Could not disconnect Google.');
    } finally {
      setDisconnecting(false);
    }
  };

  const scopes = status?.connection?.scopes ?? [];
  const hasGmail = scopes.includes(GMAIL_SCOPE);
  const hasDrive = scopes.includes(DRIVE_SCOPE);
  const connected = Boolean(status?.connected && status.connection);

  return (
    <div className="flex flex-col gap-5 p-5 rounded-xl bg-[var(--bg-surface-0)] border border-[var(--border-primary)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-white border border-[var(--border-primary)] flex items-center justify-center shadow-sm">
            <GoogleGlyph />
          </div>
          <div>
            <h4 className="text-[13px] font-bold text-[var(--text-primary)]">Gmail &amp; Google Drive</h4>
            <p className="text-[11px] text-[var(--text-muted)]">
              Read-only access, encrypted refresh token, revoke anytime.
            </p>
          </div>
        </div>
        {connected && (
          <span className={`badge text-[9.5px] ${status?.connection?.status === 'error' ? 'badge-rose' : 'badge-emerald'}`}>
            {status?.connection?.status === 'error' ? 'Needs attention' : 'Connected'}
          </span>
        )}
      </div>

      {loadingStatus && (
        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Checking the Google connection…</span>
        </div>
      )}

      {statusError && !loadingStatus && (
        <div className="p-3 rounded-xl border bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300 flex items-start gap-2.5 text-[11.5px]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="flex flex-col gap-2">
            <span>{statusError}</span>
            <button type="button" onClick={() => void loadStatus()} className="btn-ghost self-start text-rose-300">
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      )}

      {!loadingStatus && status && !status.configured && (
        <div className="flex flex-col gap-4">
          <div className="p-3 rounded-xl border bg-[var(--credit-bg)] border-[var(--credit-border)] text-[11.5px] leading-relaxed">
            <strong className="block text-[12px] mb-1">One-time Google setup needed</strong>
            Add an OAuth client so Hisaab can read Gmail attachments and Drive PDFs.
          </div>

          <ol className="flex flex-col gap-3 text-[11.5px] text-[var(--text-secondary)] leading-relaxed list-none">
            <li className="flex gap-2.5">
              <span className="setup-step">1</span>
              <span>
                In the{' '}
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--accent-indigo)] hover:underline inline-flex items-center gap-1"
                >
                  Google Cloud Console <ExternalLink className="h-3 w-3" />
                </a>
                , enable the <strong>Gmail API</strong> and <strong>Google Drive API</strong>.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="setup-step">2</span>
              <span>
                Configure the OAuth consent screen (External) with scopes{' '}
                <code className="mono text-[10.5px]">gmail.readonly</code> and{' '}
                <code className="mono text-[10.5px]">drive.readonly</code>. While the app is in Testing, add your
                Google address as a test user.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="setup-step">3</span>
              <span>
                Create an <strong>OAuth client ID → Web application</strong> and add this exact redirect URI:
                <span className="mt-2 flex items-center gap-2">
                  <code className="mono text-[10.5px] px-2 py-1.5 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-primary)] break-all">
                    {status.redirectUri}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyRedirectUri()}
                    className="btn-ghost shrink-0"
                    aria-label="Copy redirect URI"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </span>
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="setup-step">4</span>
              <span>
                Put the client credentials in <code className="mono text-[10.5px]">.env.local</code> and restart the
                dev server:
                <pre className="mt-2 p-3 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-primary)] mono text-[10.5px] overflow-x-auto">
{`GOOGLE_CLIENT_ID=…
GOOGLE_CLIENT_SECRET=…
GOOGLE_OAUTH_REDIRECT_URI=${status.redirectUri}`}
                </pre>
              </span>
            </li>
          </ol>

          <button type="button" onClick={() => void loadStatus()} className="btn-secondary self-start">
            <RefreshCw className="h-3.5 w-3.5" />
            <span>I&apos;ve added the credentials</span>
          </button>
        </div>
      )}

      {!loadingStatus && status?.configured && !connected && (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2 text-[11.5px] text-[var(--text-secondary)]">
            <li className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 text-[var(--accent-indigo)]" />
              Read PDF statement attachments from Gmail
            </li>
            <li className="flex items-center gap-2">
              <HardDrive className="h-3.5 w-3.5 text-[var(--accent-indigo)]" />
              Browse and open PDF statements stored in Google Drive
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Read-only scopes; the refresh token is sealed with AES-256-GCM
            </li>
          </ul>

          <a href="/api/google/connect" className="btn-primary self-start">
            <GoogleGlyph className="h-4 w-4" />
            <span>Connect Google</span>
          </a>
        </div>
      )}

      {!loadingStatus && connected && status?.connection && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            <span className="font-semibold text-[var(--text-primary)]">{status.connection.google_email}</span>
            <span className="text-[var(--border-secondary)]">·</span>
            <span className="text-[var(--text-muted)]">
              Connected {new Date(status.connection.connected_at).toLocaleDateString()}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className={`badge text-[9.5px] ${hasGmail ? 'badge-emerald' : 'badge-amber'}`}>
              <Mail className="h-3 w-3" />
              {hasGmail ? 'Gmail access' : 'Gmail missing'}
            </span>
            <span className={`badge text-[9.5px] ${hasDrive ? 'badge-emerald' : 'badge-amber'}`}>
              <HardDrive className="h-3 w-3" />
              {hasDrive ? 'Drive access' : 'Drive missing'}
            </span>
          </div>

          {status.connection.error_msg && (
            <div className="p-3 rounded-xl border bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300 text-[11.5px]">
              {status.connection.error_msg}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void checkAccess('gmail')}
              disabled={loadingItems || !hasGmail}
              className="btn-secondary"
            >
              {loadingItems && source === 'gmail' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Mail className="h-3.5 w-3.5" />
              )}
              <span>Check Gmail</span>
            </button>
            <button
              type="button"
              onClick={() => void checkAccess('drive')}
              disabled={loadingItems || !hasDrive}
              className="btn-secondary"
            >
              {loadingItems && source === 'drive' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HardDrive className="h-3.5 w-3.5" />
              )}
              <span>Check Drive</span>
            </button>

            {!confirmingDisconnect ? (
              <button type="button" onClick={() => setConfirmingDisconnect(true)} className="btn-ghost ml-auto text-[var(--text-muted)]">
                <Unplug className="h-3.5 w-3.5" />
                <span>Disconnect</span>
              </button>
            ) : (
              <span className="ml-auto flex items-center gap-2">
                <span className="text-[11px] text-[var(--text-muted)]">Revoke Google access?</span>
                <button type="button" onClick={() => void disconnect()} disabled={disconnecting} className="btn-ghost text-[var(--debit)]">
                  {disconnecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  <span>Yes, disconnect</span>
                </button>
                <button type="button" onClick={() => setConfirmingDisconnect(false)} className="btn-ghost">
                  Cancel
                </button>
              </span>
            )}
          </div>

          {itemsError && (
            <div className="p-3 rounded-xl border bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300 text-[11.5px] flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{itemsError}</span>
            </div>
          )}

          {!itemsError && !loadingItems && (items.length > 0 || status.connection.last_checked_at) && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Recent PDFs · {source === 'gmail' ? 'Gmail' : 'Google Drive'}
                </p>
                <span className="text-[10.5px] text-[var(--text-muted)]">{items.length} found</span>
              </div>

              {items.length === 0 ? (
                <p className="text-[11.5px] text-[var(--text-muted)] p-3 rounded-lg bg-[var(--bg-surface-2)]">
                  No PDF files found in {source === 'gmail' ? 'recent Gmail attachments' : 'Google Drive'}.
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-[var(--border-primary)] rounded-lg border border-[var(--border-primary)] overflow-hidden">
                  {items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 p-3 bg-[var(--bg-surface-2)] text-[11.5px]">
                      <FileText className="h-4 w-4 text-[var(--accent-indigo)] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[var(--text-primary)] truncate">{item.name}</p>
                        <p className="text-[10.5px] text-[var(--text-muted)]">
                          {item.modifiedTime ? new Date(item.modifiedTime).toLocaleDateString() : 'Unknown date'}
                          {item.size ? ` · ${formatSize(item.size)}` : ''}
                        </p>
                      </div>
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--accent-indigo)] hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <p className="text-[10.5px] text-[var(--text-muted)] leading-relaxed">
            Read-only access. Statement importing from Gmail/Drive into the ledger is not enabled yet — this
            connection verifies access and lists the PDFs Hisaab can read.
          </p>
        </div>
      )}
    </div>
  );
}
