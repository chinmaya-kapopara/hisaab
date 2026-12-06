'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { KeyRound, Lock, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();

    supabase.auth.getSession().then(({ data }) => setHasSession(Boolean(data.session)));

    // Supabase exchanges the recovery link and emits PASSWORD_RECOVERY.
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) setHasSession(true);
      if (event === 'PASSWORD_RECOVERY') setHasSession(true);
    });

    return () => subscription.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);

    if (password.length < 8) {
      setMessage('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setMessage('The two passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await createClient().auth.updateUser({ password });
      if (error) throw error;
      setDone(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update your password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="app-shell min-h-screen flex items-center justify-center p-6">
      <div className="glass-elevated rounded-3xl w-full max-w-md p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-500/10 text-[var(--accent-indigo)] border border-indigo-500/15">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="heading-md text-[var(--text-primary)]">Set a New Password</h1>
            <p className="text-[11px] text-[var(--text-muted)]">Choose a new password for your Hisaab account.</p>
          </div>
        </div>

        {done ? (
          <div className="flex flex-col gap-4 text-xs">
            <div className="p-4 rounded-xl border bg-[var(--credit-bg)] border-[var(--credit-border)] text-emerald-300 flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4" />
              <span>Password updated. You can continue to your ledger.</span>
            </div>
            <Link href="/" className="btn-primary w-full">
              <span>Open Ledger</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : !hasSession ? (
          <div className="flex flex-col gap-4 text-xs">
            <div className="p-4 rounded-xl border bg-indigo-500/[0.08] border-indigo-500/25 text-indigo-300 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>Open the reset link from your email in this browser to continue.</span>
            </div>
            <Link href="/" className="btn-secondary w-full justify-center">
              <span>Back to Sign In</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4 text-xs">
            {message && (
              <div className="p-4 rounded-xl border bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300 flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{message}</span>
              </div>
            )}

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">New Password</label>
              <div className="relative">
                <Lock className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                  className="input-field with-icon"
                  placeholder="At least 8 characters"
                />
              </div>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">Confirm Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8}
                required
                className="input-field"
                placeholder="Repeat the new password"
              />
            </div>

            <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
              <span>{isSubmitting ? 'Updating…' : 'Update Password'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
