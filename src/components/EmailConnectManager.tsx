'use client';

import React, { useState } from 'react';
import { 
  Mail, 
  Plus, 
  RefreshCw, 
  Trash2, 
  ExternalLink, 
  Inbox, 
  Star,
  Lock
} from 'lucide-react';
import { GmailConnection } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { GoogleConnectPanel } from '@/components/GoogleConnectPanel';

interface EmailConnectManagerProps {
  connections: GmailConnection[];
  onAddConnection: (conn: Partial<GmailConnection> & { appPassword?: string }) => void;
  onDeleteConnection: (id: string) => void;
  onSyncConnection: (id: string) => void;
  isSyncing: boolean;
}

export function EmailConnectManager({
  connections,
  onAddConnection,
  onDeleteConnection,
  onSyncConnection,
  isSyncing,
}: EmailConnectManagerProps) {
  const [activeMode, setActiveMode] = useState<'app_password' | 'google_oauth'>('app_password');
  const [emailInput, setEmailInput] = useState('');
  const [appPasswordInput, setAppPasswordInput] = useState('');

  const handleAddAppPasswordConnection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;

    onAddConnection({
      emailAddress: emailInput.trim().toLowerCase(),
      provider: 'gmail_app_password',
      appPassword: appPasswordInput.trim(),
    });

    setEmailInput('');
    setAppPasswordInput('');
  };

  return (
    <div className="flex flex-col gap-7 animate-fade-in-up">
      {/* Header */}
      <div>
        <h2 className="heading-lg text-[var(--text-primary)] flex items-center gap-2.5">
          <div className="tab-icon-box">
            <Mail />
          </div>
          <span>Connected Inboxes & Sync Hub</span>
          <span className="badge badge-neutral ml-1">{connections.length} inboxes</span>
        </h2>
        <p className="text-[12px] text-[var(--text-muted)] mt-1.5 ml-[44px]">
          Connect your personal and family email accounts to automatically discover monthly bank statements.
        </p>
      </div>

      {/* Connection Mode Selection Card */}
      <div className="email-connect-card p-6 rounded-2xl glass-card border border-[var(--border-primary)] flex flex-col gap-5">
        {/* Method Toggle */}
        <div className="email-method-tabs flex items-center gap-2 border-b border-[var(--border-primary)] pb-4">
          <button
            onClick={() => setActiveMode('app_password')}
            className={`px-4 py-2 rounded-xl text-[11px] font-bold transition-all duration-200 cursor-pointer ${
              activeMode === 'app_password'
                ? 'btn-primary shadow-none'
                : 'btn-ghost'
            }`}
          >
            <Star className="h-3.5 w-3.5" />
            <span>Google App Passwords / IMAP</span>
          </button>
          <button
            onClick={() => setActiveMode('google_oauth')}
            className={`px-4 py-2 rounded-xl text-[11px] font-bold transition-all duration-200 cursor-pointer ${
              activeMode === 'google_oauth'
                ? 'btn-primary shadow-none'
                : 'btn-ghost'
            }`}
          >
            Google (Gmail + Drive)
          </button>
        </div>

        {/* Mode A: App Password Form */}
        {activeMode === 'app_password' && (
          <form onSubmit={handleAddAppPasswordConnection} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-medium mb-1.5">Gmail / Email Address *</label>
                <input
                  type="email"
                  placeholder="e.g. user@gmail.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  required
                  className="input-field text-xs"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-medium mb-1.5 flex items-center justify-between">
                  <span>16-Character App Password *</span>
                  <a 
                    href="https://myaccount.google.com/apppasswords" 
                    target="_blank" 
                    rel="noreferrer"
                    className="text-[var(--accent-indigo)] hover:underline flex items-center gap-1 text-[11px]"
                  >
                    <span>Generate</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </label>
                <input
                  type="password"
                  placeholder="e.g. abcd efgh ijkl mnop"
                  value={appPasswordInput}
                  onChange={(e) => setAppPasswordInput(e.target.value)}
                  required
                  className="input-field mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-3 border-t border-[var(--border-primary)]">
              <p className="text-[11px] text-[var(--text-muted)] max-w-lg leading-relaxed flex items-start gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[var(--accent-indigo)] shrink-0 mt-[1px]" />
                <span>Zero Google Cloud console configuration required. Connects via standard TLS encrypted IMAP.</span>
              </p>
              <button
                type="submit"
                className="btn-primary"
              >
                <Plus className="h-4 w-4" />
                <span>Connect Inbox</span>
              </button>
            </div>
          </form>
        )}

        {/* Mode B: real Google OAuth for Gmail + Drive */}
        {activeMode === 'google_oauth' && <GoogleConnectPanel />}
      </div>

      {/* Connected Accounts List */}
      <div className="flex flex-col gap-4">
        <h3 className="heading-md text-[var(--text-primary)] flex items-center gap-2">
          <Inbox className="h-4 w-4 text-[var(--accent-indigo)]" />
          <span>Active Inboxes ({connections.length})</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {connections.map((conn) => (
            <div
              key={conn.id}
              className="email-connection-card group p-5 rounded-2xl glass-card border border-[var(--border-primary)] flex flex-col justify-between gap-4 hover:border-[var(--border-accent)] transition-all duration-300"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-indigo-500/10 text-[var(--accent-indigo)] border border-indigo-500/15 flex items-center justify-center">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-[12.5px] font-bold text-[var(--text-primary)] tracking-tight">{conn.emailAddress}</h4>
                    <span className="badge badge-indigo text-[9.5px] mt-1">
                      {conn.provider === 'google_oauth'
                        ? 'Google OAuth'
                        : conn.provider === 'gmail_app_password'
                        ? 'App Password · IMAP'
                        : 'IMAP'}
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => onDeleteConnection(conn.id)}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--debit)] hover:bg-[var(--debit-bg)] transition-all duration-200 opacity-0 group-hover:opacity-100"
                  title="Disconnect inbox"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between text-xs pt-3 border-t border-[var(--border-primary)]">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-40" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                  </span>
                  <span className="text-[var(--text-muted)] text-[10.5px]">
                    Synced: <strong className="text-[var(--text-primary)] font-semibold">{formatDate(conn.lastSyncedAt?.split('T')[0] || '')}</strong>
                  </span>
                </div>

                <button
                  onClick={() => onSyncConnection(conn.id)}
                  disabled={isSyncing}
                  className="btn-ghost is-accent"
                >
                  <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>Scan Now</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
