'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Fingerprint,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  ShieldCheck,
  Sparkles,
  User,
  Users,
  Zap,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { readablePasskeyError } from '@/lib/passkeys';

type AuthMode = 'login' | 'signup' | 'forgot';

const PREVIEW_ROWS = [
  { title: 'TechCorp Global Salary', category: 'Salary', amount: '+₹2,15,000.00', tone: 'in' as const },
  { title: 'Grocery Express', category: 'Groceries', amount: '−₹3,420.00', tone: 'out' as const },
  { title: 'Nippon India SIP', category: 'Investment', amount: '−₹25,000.00', tone: 'out' as const },
];

function passwordScore(password: string): number {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

const STRENGTH_LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];

function readableAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  if (/invalid login credentials/i.test(message)) return 'That email and password do not match an account.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email address before signing in.';
  if (/user already registered/i.test(message)) return 'An account with this email already exists. Try signing in.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Please wait a moment and try again.';
  return message;
}

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [isPasskeyBusy, setIsPasskeyBusy] = useState(false);

  const score = passwordScore(password);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfo(null);
    setPassword('');
    setShowPassword(false);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting || signedIn) return;

    setError(null);
    setInfo(null);

    if (mode === 'signup' && password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }

    setIsSubmitting(true);

    try {
      const supabase = createClient();

      if (mode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        setSignedIn(true);
      } else if (mode === 'signup') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() || email.split('@')[0] },
            emailRedirectTo: `${window.location.origin}/`,
          },
        });
        if (signUpError) throw signUpError;

        if (data.session) {
          setSignedIn(true);
        } else {
          setVerificationEmail(email.trim());
        }
      } else {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/reset`,
        });
        if (resetError) throw resetError;
        setInfo('If that address belongs to an account, a secure reset link is on its way.');
      }
    } catch (authError) {
      setError(readableAuthError(authError));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasskeySignIn = async () => {
    if (isSubmitting || isPasskeyBusy || signedIn) return;

    setError(null);
    setInfo(null);
    setIsPasskeyBusy(true);

    try {
      const { error: passkeyError } = await createClient().auth.signInWithPasskey();
      if (passkeyError) throw passkeyError;
      setSignedIn(true);
    } catch (passkeyFailure) {
      setError(readablePasskeyError(passkeyFailure));
    } finally {
      setIsPasskeyBusy(false);
    }
  };

  const handleResend = async () => {
    if (!verificationEmail || isResending) return;
    setIsResending(true);
    setInfo(null);
    setError(null);

    try {
      const { error: resendError } = await createClient().auth.resend({
        type: 'signup',
        email: verificationEmail,
        options: { emailRedirectTo: `${window.location.origin}/` },
      });
      if (resendError) throw resendError;
      setInfo('A fresh confirmation link has been sent.');
    } catch (resendFailure) {
      setError(readableAuthError(resendFailure));
    } finally {
      setIsResending(false);
    }
  };

  const heading =
    mode === 'login'
      ? { title: 'Welcome back', sub: 'Sign in to pick up your ledger exactly where you left it.' }
      : mode === 'signup'
      ? { title: 'Create your ledger', sub: 'A private household, ready in under a minute.' }
      : { title: 'Reset your password', sub: 'We will email you a secure link to choose a new one.' };

  return (
    <div className="auth-page">
      <div className="auth-page-inner">
        {/* ── Brand story ── */}
        <section className="auth-story" aria-label="About Hisaab">
          <span className="auth-orb auth-orb--a" aria-hidden="true" />
          <span className="auth-orb auth-orb--b" aria-hidden="true" />
          <span className="auth-orb auth-orb--c" aria-hidden="true" />

          <div className="auth-logo">
            <span className="auth-logo-mark">
              <Building2 strokeWidth={2.4} />
            </span>
            <span>
              <span className="auth-logo-name">Hisaab</span>
              <span className="auth-logo-sub">Financial Ledger</span>
            </span>
          </div>

          <div className="auth-story-copy">
            <span className="auth-eyebrow">
              <Sparkles />
              AI-native family ledger
            </span>

            <h1 className="auth-title">
              Every statement.
              <br />
              <span className="auth-title-gradient">One calm, shared ledger.</span>
            </h1>

            <p className="auth-lead">
              Hisaab reads your password-protected bank PDFs, extracts every transaction with visual AI, and keeps
              your household&apos;s money picture in sync — private by default.
            </p>

            <ul className="auth-feature-list">
              <li className="auth-feature">
                <span className="auth-feature-icon">
                  <ShieldCheck />
                </span>
                <div>
                  <strong>Encrypted statement vault</strong>
                  <span>PDF passwords, inbox credentials and AI keys sealed with AES-256.</span>
                </div>
              </li>
              <li className="auth-feature">
                <span className="auth-feature-icon">
                  <Zap />
                </span>
                <div>
                  <strong>Multimodal statement parsing</strong>
                  <span>Full layouts read visually — no lossy text extraction, no manual entry.</span>
                </div>
              </li>
              <li className="auth-feature">
                <span className="auth-feature-icon">
                  <Users />
                </span>
                <div>
                  <strong>Households with real roles</strong>
                  <span>Owner, admin, editor or read-only viewer — account by account.</span>
                </div>
              </li>
            </ul>
          </div>

          <div className="auth-preview-wrap">
            <span className="auth-float auth-float--a">
              <ShieldCheck />
              AES-256 vault
            </span>
            <span className="auth-float auth-float--b">
              <Users />
              Household shared
            </span>

            <div className="auth-preview" aria-hidden="true">
              <div className="auth-preview-head">
                <div className="auth-preview-bank">
                  <span className="auth-preview-bank-mark">HD</span>
                  <div>
                    <strong>HDFC Bank</strong>
                    <span>XXXX-XXXX-8921</span>
                  </div>
                </div>
                <span className="auth-preview-badge">
                  <Zap />
                  Auto-Sweep
                </span>
              </div>

              <div className="auth-preview-rows">
                {PREVIEW_ROWS.map((row) => (
                  <div key={row.title} className="auth-preview-row">
                    <div className="auth-preview-row-main">
                      <strong>{row.title}</strong>
                      <span>{row.category}</span>
                    </div>
                    <span className={`auth-preview-amount auth-preview-amount--${row.tone}`}>{row.amount}</span>
                  </div>
                ))}
              </div>

              <div className="auth-preview-foot">
                <span>
                  <FileText />
                  statement-aug.pdf · parsed in 2s
                </span>
                <span className="auth-verified">
                  <CheckCircle2 />
                  Verified
                </span>
              </div>
            </div>
          </div>

          <div className="auth-trust">
            <span>
              <ShieldCheck />
              Row Level Security
            </span>
            <span>
              <Lock />
              Encrypted at rest
            </span>
            <span>
              <FileText />
              No spreadsheets
            </span>
          </div>
        </section>

        {/* ── Form panel ── */}
        <section className="auth-form-panel">
          <div className="auth-form-wrap">
            <div className="auth-mobile-brand">
              <span className="auth-logo-mark">
                <Building2 strokeWidth={2.4} />
              </span>
              <span>
                <span className="auth-logo-name">Hisaab</span>
                <span className="auth-logo-sub">Financial Ledger</span>
              </span>
            </div>

            {verificationEmail ? (
              <div className="auth-verify">
                <div className="auth-verify-icon">
                  <MailCheck />
                </div>
                <h2>Check your inbox</h2>
                <p>
                  We sent a confirmation link to <strong>{verificationEmail}</strong>. Open it to finish setting up
                  your household, then come back and sign in.
                </p>

                {info && (
                  <div className="auth-alert auth-alert--success" style={{ marginTop: 18, width: '100%' }}>
                    <CheckCircle2 />
                    <span>{info}</span>
                  </div>
                )}
                {error && (
                  <div className="auth-alert auth-alert--error" style={{ marginTop: 18, width: '100%' }}>
                    <AlertCircle />
                    <span>{error}</span>
                  </div>
                )}

                <div className="auth-verify-actions">
                  <button type="button" className="auth-verify-secondary" onClick={handleResend} disabled={isResending}>
                    {isResending ? 'Sending…' : 'Resend confirmation email'}
                  </button>
                  <button
                    type="button"
                    className="auth-link"
                    onClick={() => {
                      setVerificationEmail(null);
                      setInfo(null);
                      setError(null);
                      switchMode('login');
                    }}
                  >
                    Back to sign in
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="auth-heading">
                  <h2>{heading.title}</h2>
                  <p>{heading.sub}</p>
                </div>

                {mode === 'forgot' && (
                  <button type="button" className="auth-back" onClick={() => switchMode('login')}>
                    <ArrowLeft />
                    Back to sign in
                  </button>
                )}

                {mode !== 'forgot' && (
                  <div className="auth-tabs" data-mode={mode} role="tablist" aria-label="Authentication mode">
                    <span className="auth-tab-glider" aria-hidden="true" />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'login'}
                      className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
                      onClick={() => switchMode('login')}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signup'}
                      className={`auth-tab ${mode === 'signup' ? 'is-active' : ''}`}
                      onClick={() => switchMode('signup')}
                    >
                      Create account
                    </button>
                  </div>
                )}

                <form className="auth-form" onSubmit={handleSubmit} noValidate>
                  {error && (
                    <div className="auth-alert auth-alert--error" role="alert">
                      <AlertCircle />
                      <span>{error}</span>
                    </div>
                  )}
                  {info && (
                    <div className="auth-alert auth-alert--success">
                      <CheckCircle2 />
                      <span>{info}</span>
                    </div>
                  )}

                  {mode === 'signup' && (
                    <div>
                      <div className="auth-field-label">
                        <label htmlFor="auth-name">Full name</label>
                      </div>
                      <div className="auth-field">
                        <User className="auth-field-icon" />
                        <input
                          id="auth-name"
                          type="text"
                          className="auth-input"
                          placeholder="Chinmaya Kapopara"
                          autoComplete="name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="auth-field-label">
                      <label htmlFor="auth-email">Email address</label>
                    </div>
                    <div className="auth-field">
                      <Mail className="auth-field-icon" />
                      <input
                        id="auth-email"
                        type="email"
                        className="auth-input"
                        placeholder="you@example.com"
                        autoComplete="email"
                        inputMode="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  {mode !== 'forgot' && (
                    <div>
                      <div className="auth-field-label">
                        <label htmlFor="auth-password">Password</label>
                        {mode === 'login' && (
                          <button type="button" className="auth-link" onClick={() => switchMode('forgot')}>
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="auth-field">
                        <Lock className="auth-field-icon" />
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          className="auth-input"
                          placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                          minLength={mode === 'signup' ? 8 : undefined}
                        />
                        <button
                          type="button"
                          className="auth-eye"
                          onClick={() => setShowPassword((visible) => !visible)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          aria-pressed={showPassword}
                        >
                          {showPassword ? <EyeOff /> : <Eye />}
                        </button>
                      </div>

                      {mode === 'signup' && password.length > 0 && (
                        <div className="auth-strength">
                          <div className="auth-strength-bars" aria-hidden="true">
                            {[1, 2, 3, 4].map((step) => (
                              <span
                                key={step}
                                className={`auth-strength-bar ${score >= step ? `is-on-${score}` : ''}`}
                              />
                            ))}
                          </div>
                          <span className="auth-strength-label">{STRENGTH_LABELS[score]}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <button type="submit" className="auth-submit" disabled={isSubmitting || signedIn}>
                    {isSubmitting || signedIn ? (
                      <>
                        <Loader2 className="animate-spin" />
                        <span>
                          {signedIn
                            ? 'Opening your ledger…'
                            : mode === 'login'
                            ? 'Signing you in…'
                            : mode === 'signup'
                            ? 'Creating your account…'
                            : 'Sending reset link…'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          {mode === 'login'
                            ? 'Sign in to Hisaab'
                            : mode === 'signup'
                            ? 'Create my account'
                            : 'Send reset link'}
                        </span>
                        <ArrowRight />
                      </>
                    )}
                  </button>
                </form>

                {mode === 'login' && (
                  <div className="auth-passkey-block">
                    <div className="auth-divider">
                      <span>or</span>
                    </div>
                    <button
                      type="button"
                      className="auth-passkey"
                      onClick={() => void handlePasskeySignIn()}
                      disabled={isPasskeyBusy || isSubmitting || signedIn}
                    >
                      {isPasskeyBusy ? <Loader2 className="animate-spin" /> : <Fingerprint />}
                      <span>{isPasskeyBusy ? 'Waiting for your device…' : 'Sign in with a passkey'}</span>
                    </button>
                    <p className="auth-passkey-hint">Face ID, Touch ID, Windows Hello, or a security key.</p>
                  </div>
                )}

                <p className="auth-switch">
                  {mode === 'login' && (
                    <>
                      New to Hisaab?
                      <button type="button" className="auth-link" onClick={() => switchMode('signup')}>
                        Create an account
                      </button>
                    </>
                  )}
                  {mode === 'signup' && (
                    <>
                      Already have an account?
                      <button type="button" className="auth-link" onClick={() => switchMode('login')}>
                        Sign in
                      </button>
                    </>
                  )}
                  {mode === 'forgot' && (
                    <>
                      Remembered it?
                      <button type="button" className="auth-link" onClick={() => switchMode('login')}>
                        Back to sign in
                      </button>
                    </>
                  )}
                </p>

                <p className="auth-legal">
                  <ShieldCheck />
                  <span>
                    Protected by Supabase Auth. Statements, balances and household data are isolated per user with
                    Row Level Security — visible only to you and the households you share with.
                  </span>
                </p>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
