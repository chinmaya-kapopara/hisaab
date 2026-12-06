'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { acceptInvite } from '@/lib/supabase/workspace';

export default function JoinHouseholdPage() {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'working' | 'success' | 'error' | 'signed_out'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;

    const run = async () => {
      const params = new URLSearchParams(window.location.search);
      const inviteCode = params.get('code') || '';
      setCode(inviteCode);

      if (!inviteCode) {
        setStatus('error');
        setMessage('This invite link is missing its code.');
        return;
      }

      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      if (!active) return;

      if (!data.session) {
        setStatus('signed_out');
        return;
      }

      setStatus('working');
      try {
        await acceptInvite(supabase, inviteCode);
        if (!active) return;
        setStatus('success');
        setMessage('You joined the household. Its shared accounts now appear in your ledger.');
      } catch (error) {
        if (!active) return;
        setStatus('error');
        setMessage(error instanceof Error ? error.message : 'Could not accept the invitation.');
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="app-shell min-h-screen flex items-center justify-center p-6">
      <div className="glass-elevated rounded-3xl w-full max-w-md p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-500/10 text-[var(--accent-indigo)] border border-indigo-500/15">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="heading-md text-[var(--text-primary)]">Household Invitation</h1>
            <p className="text-[11px] text-[var(--text-muted)]">Join a shared ledger in Hisaab.</p>
          </div>
        </div>

        {status === 'working' && (
          <p className="text-[12px] text-[var(--text-muted)]">Accepting your invitation…</p>
        )}

        {status === 'success' && (
          <>
            <div className="p-4 rounded-xl border bg-[var(--credit-bg)] border-[var(--credit-border)] text-emerald-300 flex items-start gap-2.5 text-xs">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{message}</span>
            </div>
            <Link href="/" className="btn-primary w-full justify-center">
              <span>Open Ledger</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        )}

        {status === 'error' && (
          <div className="p-4 rounded-xl border bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300 flex items-start gap-2.5 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>
        )}

        {status === 'signed_out' && (
          <>
            <div className="p-4 rounded-xl border bg-indigo-500/[0.08] border-indigo-500/25 text-indigo-300 flex items-start gap-2.5 text-xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>Sign in (or create an account) with the invited email address, then reopen this invite link.</span>
            </div>
            <Link href="/" className="btn-secondary w-full justify-center">
              <span>Go to Sign In</span>
            </Link>
          </>
        )}

        {code && <p className="text-[10px] text-[var(--text-muted)] mono-num">Invite code: {code}</p>}
      </div>
    </div>
  );
}
