'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  FileUp,
  X,
  Sparkles,
  Lock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileText,
  Eye,
  EyeOff,
  RotateCcw,
} from 'lucide-react';
import { BankAccount, StatementProcessResult } from '@/lib/types';
import { Dropdown } from '@/components/Dropdown';
import confetti from 'canvas-confetti';

interface StatementUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: BankAccount[];
  onProcessed: (result: StatementProcessResult) => void;
}

export function StatementUploadModal({
  isOpen,
  onClose,
  accounts,
  onProcessed,
}: StatementUploadModalProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [currentStep, setCurrentStep] = useState<'idle' | 'unlocking' | 'ai_parsing' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetState = () => {
    setFile(null);
    setPasswordInput('');
    setIsProcessing(false);
    setCurrentStep('idle');
    setStatusMessage('');
    setShowPassword(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (!isOpen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    resetState();
    setSelectedAccountId(accounts[0]?.id || '');

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isProcessing]);

  if (!isOpen) return null;

  const targetAccount = accounts.find((a) => a.id === selectedAccountId) || accounts[0];

  const acceptFile = (selected: File) => {
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) {
      setCurrentStep('error');
      setStatusMessage('Please choose a valid PDF statement file.');
      return;
    }
    setFile(selected);
    setCurrentStep('idle');
    setStatusMessage('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) acceptFile(e.target.files[0]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files?.[0]) acceptFile(e.dataTransfer.files[0]);
  };

  const handleStartParsing = async () => {
    if (!file || !targetAccount) return;

    setIsProcessing(true);
    setCurrentStep('unlocking');
    setStatusMessage('Uploading and unlocking the statement in memory…');

    const stageTimer = window.setTimeout(() => {
      setCurrentStep('ai_parsing');
      setStatusMessage('Analyzing the statement with AI…');
    }, 2500);

    try {
      const form = new FormData();
      form.append('file', file);
      form.append('accountId', targetAccount.id);
      form.append('password', passwordInput.trim());

      const response = await fetch('/api/ai/parse-statement', { method: 'POST', body: form });
      const data = (await response.json().catch(() => ({}))) as Partial<StatementProcessResult> & { error?: string };

      if (!response.ok || !data.success) {
        setCurrentStep('error');
        setStatusMessage(data.error || 'The statement could not be processed.');
        return;
      }

      setCurrentStep('success');
      setStatusMessage(data.message || 'Statement processed.');

      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#6366F1', '#818CF8', '#34D399', '#38BDF8', '#A78BFA'],
        });
      } catch {}

      onProcessed(data as StatementProcessResult);
    } catch (err) {
      setCurrentStep('error');
      setStatusMessage(err instanceof Error ? err.message : 'An unexpected error occurred during statement processing.');
    } finally {
      window.clearTimeout(stageTimer);
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!isProcessing) onClose();
      }}
    >
      <div
        className="modal-card modal-card-wide statement-modal w-full max-w-lg glass-elevated rounded-3xl overflow-hidden shadow-2xl flex flex-col animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header p-6 border-b border-[var(--border-primary)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-[var(--accent-indigo)] border border-indigo-500/15">
              <FileUp className="h-5 w-5" />
            </div>
            <div>
              <h3 className="heading-md text-[var(--text-primary)]">Parse PDF Statement</h3>
              <p className="text-[11px] text-[var(--text-muted)]">Server-side unlock, AI parsing &amp; secure archive</p>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={isProcessing}
            aria-label="Close dialog"
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-all duration-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="modal-body p-6 flex flex-col gap-4 text-xs">
          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">Target Bank Account</label>
            <Dropdown
              ariaLabel="Target bank account"
              value={selectedAccountId}
              onChange={setSelectedAccountId}
              options={accounts.map((acc) => ({
                value: acc.id,
                label: acc.bankName,
                hint: `${acc.accountNumberMask}${acc.autoSweepEnabled ? ' · Auto-Sweep' : ''}`,
              }))}
            />
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`dropzone ${file ? 'active' : ''}`}
          >
            <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="application/pdf" className="hidden" />
            <div className="p-3 rounded-2xl bg-[var(--bg-surface-0)] text-[var(--accent-indigo)] border border-[var(--border-primary)] w-fit mx-auto mb-3">
              <FileText className="h-7 w-7" />
            </div>

            {file ? (
              <div className="flex flex-col items-center">
                <p className="text-[13px] font-bold text-[var(--text-primary)] line-clamp-1">{file.name}</p>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  {(file.size / 1024 / 1024).toFixed(2)} MB • Ready to unlock
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                <p className="text-[12px] font-bold text-[var(--text-primary)]">Click or drag &amp; drop PDF statement here</p>
                <p className="text-[11px] text-[var(--text-muted)]">HDFC, ICICI, SBI, Axis, Kotak, Chase, etc.</p>
              </div>
            )}
          </div>

          <div className="upload-password-block">
            <label className="block text-[var(--text-secondary)] font-semibold mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[var(--accent-indigo)]" />
                <span>PDF Statement Password (If Encrypted)</span>
              </span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder={
                  targetAccount?.hasPdfPassword ? 'Leave blank to use the saved password' : 'Enter password (DOB+PAN, account number)…'
                }
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="input-field text-xs pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {targetAccount?.hasPdfPassword && (
              <p className="text-[10.5px] text-[var(--text-muted)] mt-1.5">
                A statement password is stored encrypted on the server for this account.
              </p>
            )}
          </div>

          {statusMessage && (
            <div
              className={`p-4 rounded-xl border flex items-start gap-3 transition-all duration-300 ${
                currentStep === 'error'
                  ? 'bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300'
                  : currentStep === 'success'
                  ? 'bg-[var(--credit-bg)] border-[var(--credit-border)] text-emerald-300'
                  : 'bg-indigo-500/[0.06] border-indigo-500/20 text-indigo-300'
              }`}
            >
              {isProcessing && <RefreshCw className="h-4 w-4 animate-spin shrink-0 mt-0.5" />}
              {currentStep === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />}
              {currentStep === 'error' && <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />}
              <span className="leading-relaxed text-[12px] flex-1">{statusMessage}</span>
              {currentStep === 'error' && (
                <button
                  type="button"
                  onClick={resetState}
                  className="btn-ghost text-rose-300 shrink-0"
                  title="Clear and try another file"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer p-5 border-t border-[var(--border-primary)] bg-[var(--bg-surface-0)]/60 flex items-center justify-between">
          <button onClick={onClose} disabled={isProcessing} className="btn-secondary">
            {currentStep === 'success' ? 'Close' : 'Cancel'}
          </button>

          <button onClick={handleStartParsing} disabled={!file || isProcessing} className="btn-primary">
            {isProcessing ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Processing…</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Unlock &amp; Parse</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
