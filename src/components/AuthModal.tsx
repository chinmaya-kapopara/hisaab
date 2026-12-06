'use client';

import React, { useState, useEffect } from 'react';
import {
  Lock,
  Mail,
  X,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  User,
  LogOut,
  ShieldCheck,
  Fingerprint,
  Plus,
  Trash2,
  Loader2,
} from 'lucide-react';
import { UserProfile } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { readablePasskeyError } from '@/lib/passkeys';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onSignedOut?: () => void;
  dismissible?: boolean;
}

type AuthMode = 'login' | 'signup' | 'forgot_password' | 'account';

interface PasskeyItem {
  id: string;
  friendly_name?: string;
  created_at: string;
  last_used_at?: string;
}

export function AuthModal({ isOpen, onClose, user, onSignedOut, dismissible = true }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(user ? 'account' : 'login');
  const [email, setEmail] = useState(user?.email || '');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState(user?.name || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [passkeyNotice, setPasskeyNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPasskeyBusy, setIsPasskeyBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMode(user ? 'account' : 'login');
    setEmail(user?.email || '');
    setFullName(user?.name || '');
    setPassword('');
    setMessage(null);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, user?.id]);

  // Load the signed-in user's passkeys when the account panel opens.
  useEffect(() => {
    if (!isOpen || !user) return;
    let active = true;

    createClient()
      .auth.passkey.list()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setPasskeyNotice({ type: 'error', text: readablePasskeyError(error) });
          return;
        }
        setPasskeys(data ?? []);
      })
      .catch((error: unknown) => {
        if (active) setPasskeyNotice({ type: 'error', text: readablePasskeyError(error) });
      });

    return () => {
      active = false;
    };
  }, [isOpen, user]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setMessage(null);
    setPassword('');
  };

  if (!isOpen) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setIsSubmitting(true);

    try {
      const supabase = createClient();

      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        setMessage({ type: 'success', text: 'Signed in. Loading your ledger…' });
        setTimeout(onClose, 600);
      } else if (mode === 'signup') {
        if (password.length < 8) {
          setMessage({ type: 'error', text: 'Use a password with at least 8 characters.' });
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim() || email.split('@')[0] } },
        });
        if (error) throw error;

        if (data.session) {
          setMessage({ type: 'success', text: 'Account created. Setting up your household…' });
          setTimeout(onClose, 800);
        } else {
          setMessage({
            type: 'info',
            text: 'Check your inbox to confirm your email address, then sign in.',
          });
        }
      } else if (mode === 'forgot_password') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/reset`,
        });
        if (error) throw error;
        setMessage({
          type: 'success',
          text: 'If that address has an account, a password reset link is on its way.',
        });
      }
    } catch (error) {
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Authentication failed. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterPasskey = async () => {
    setIsPasskeyBusy(true);
    setPasskeyNotice(null);
    try {
      const { data, error } = await createClient().auth.registerPasskey();
      if (error) throw error;
      if (data) setPasskeys((current) => [data, ...current]);
      setPasskeyNotice({
        type: 'success',
        text: data?.friendly_name
          ? `${data.friendly_name} added. You can now sign in with it.`
          : 'Passkey added. You can now sign in with it.',
      });
    } catch (error) {
      setPasskeyNotice({ type: 'error', text: readablePasskeyError(error) });
    } finally {
      setIsPasskeyBusy(false);
    }
  };

  const handleDeletePasskey = async (passkeyId: string) => {
    setIsPasskeyBusy(true);
    setPasskeyNotice(null);
    try {
      const { error } = await createClient().auth.passkey.delete({ passkeyId });
      if (error) throw error;
      setPasskeys((current) => current.filter((passkey) => passkey.id !== passkeyId));
      setPasskeyNotice({ type: 'success', text: 'Passkey removed from this account.' });
    } catch (error) {
      setPasskeyNotice({ type: 'error', text: readablePasskeyError(error) });
    } finally {
      setIsPasskeyBusy(false);
    }
  };

  const handleSignOut = async () => {
    setIsSubmitting(true);
    try {
      await createClient().auth.signOut();
      onSignedOut?.();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && dismissible) onClose();
      }}
    >
      <div className="modal-card auth-modal w-full max-w-md glass-elevated rounded-3xl overflow-hidden shadow-2xl flex flex-col animate-scale-in">
        <div className="modal-header p-6 border-b border-[var(--border-primary)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-[var(--accent-indigo)] border border-indigo-500/15">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="heading-md text-[var(--text-primary)]">
                {mode === 'login' && 'Sign In to Hisaab'}
                {mode === 'signup' && 'Create Your Account'}
                {mode === 'forgot_password' && 'Password Recovery'}
                {mode === 'account' && 'Your Account'}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">Secured by Supabase Auth</p>
            </div>
          </div>

          {dismissible && (
            <button
              onClick={onClose}
              aria-label="Close dialog"
              className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-all duration-200"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {mode === 'account' ? (
          <div className="modal-body p-6 flex flex-col gap-4 text-xs">
            <div className="flex items-center gap-3 p-4 rounded-xl bg-[var(--bg-surface-0)] border border-[var(--border-primary)]">
              <div className="h-11 w-11 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center font-bold text-sm text-white">
                {user?.name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-[var(--text-primary)] truncate">{user?.name}</p>
                <p className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</p>
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] flex items-start gap-2 leading-relaxed">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-[1px]" />
              <span>
                Your data lives in your Supabase project and is protected per-user with Row Level Security. Only you
                and the households you share with can read it.
              </span>
            </p>

            <div className="pt-4 border-t border-[var(--border-primary)] flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Fingerprint className="h-3.5 w-3.5 text-[var(--accent-indigo)]" />
                    <span>Passkeys &amp; biometrics</span>
                  </p>
                  <p className="text-[10.5px] text-[var(--text-muted)] mt-1 leading-relaxed">
                    Sign in with Face ID, Touch ID, Windows Hello, or a security key.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRegisterPasskey()}
                  disabled={isPasskeyBusy}
                  className="btn-secondary shrink-0"
                >
                  {isPasskeyBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>Add passkey</span>
                </button>
              </div>

              {passkeyNotice && (
                <div
                  className={`p-3 rounded-xl border text-[11px] flex items-start gap-2 ${
                    passkeyNotice.type === 'success'
                      ? 'bg-[var(--credit-bg)] border-[var(--credit-border)] text-emerald-300'
                      : 'bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300'
                  }`}
                >
                  {passkeyNotice.type === 'success' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  )}
                  <span>{passkeyNotice.text}</span>
                </div>
              )}

              {passkeys.length > 0 ? (
                <ul className="flex flex-col divide-y divide-[var(--border-primary)] rounded-xl border border-[var(--border-primary)] overflow-hidden">
                  {passkeys.map((passkey) => (
                    <li key={passkey.id} className="flex items-center gap-3 p-3 bg-[var(--bg-surface-0)] text-[11px]">
                      <KeyRound className="h-3.5 w-3.5 text-[var(--accent-indigo)] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[var(--text-primary)] truncate">
                          {passkey.friendly_name || 'Passkey'}
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)]">
                          Added {new Date(passkey.created_at).toLocaleDateString()}
                          {passkey.last_used_at
                            ? ` · Last used ${new Date(passkey.last_used_at).toLocaleDateString()}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeletePasskey(passkey.id)}
                        disabled={isPasskeyBusy}
                        aria-label={`Remove ${passkey.friendly_name || 'passkey'}`}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--debit)] hover:bg-[var(--debit-bg)] transition-colors shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                !passkeyNotice && (
                  <p className="text-[10.5px] text-[var(--text-muted)]">No passkeys yet. Add one to sign in without a password.</p>
                )
              )}
            </div>

            <button onClick={handleSignOut} disabled={isSubmitting} className="btn-secondary w-full mt-1">
              <LogOut className="h-4 w-4" />
              <span>{isSubmitting ? 'Signing out…' : 'Sign Out'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} className="modal-body p-6 flex flex-col gap-4 text-xs">
            {message && (
              <div
                className={`p-4 rounded-xl border flex items-center gap-2.5 ${
                  message.type === 'success'
                    ? 'bg-[var(--credit-bg)] border-[var(--credit-border)] text-emerald-300'
                    : message.type === 'info'
                    ? 'bg-indigo-500/[0.08] border-indigo-500/25 text-indigo-300'
                    : 'bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300'
                }`}
              >
                {message.type === 'error' ? (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span>{message.text}</span>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">Full Name</label>
                <div className="relative">
                  <User className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    placeholder="e.g. Chinmaya Kapopara"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    className="input-field with-icon"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="email"
                  placeholder="user@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="input-field with-icon"
                />
              </div>
            </div>

            {(mode === 'login' || mode === 'signup') && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[var(--text-secondary)] font-semibold">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot_password')}
                      className="text-[var(--accent-indigo)] hover:underline text-[11px] cursor-pointer"
                    >
                      Forgot?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="password"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={mode === 'signup' ? 8 : undefined}
                    className="input-field with-icon"
                  />
                </div>
              </div>
            )}

            <button type="submit" disabled={isSubmitting} className="btn-primary w-full mt-1">
              <span>
                {isSubmitting
                  ? 'Please wait…'
                  : mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Reset Link'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="text-center pt-3 border-t border-[var(--border-primary)] text-[var(--text-muted)] text-[11px]">
              {mode === 'login' && (
                <p>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="text-[var(--accent-indigo)] font-bold hover:underline cursor-pointer"
                  >
                    Sign Up Free
                  </button>
                </p>
              )}
              {mode === 'signup' && (
                <p>
                  Already registered?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-[var(--accent-indigo)] font-bold hover:underline cursor-pointer"
                  >
                    Sign In
                  </button>
                </p>
              )}
              {mode === 'forgot_password' && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-[var(--accent-indigo)] font-bold hover:underline cursor-pointer"
                >
                  Back to Sign In
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
