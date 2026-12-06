'use client';

import React, { useState } from 'react';
import {
  Building2,
  Plus,
  CreditCard,
  Landmark,
  Lock,
  Trash2,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Zap,
  Users,
  Pencil,
} from 'lucide-react';
import { BankAccount, AccountType, UserProfile } from '@/lib/types';
import { formatCurrency, maskAccountNumber } from '@/lib/utils';
import { Dropdown } from '@/components/Dropdown';

interface BankAccountsManagerProps {
  user: UserProfile;
  accounts: BankAccount[];
  onAddAccount: (account: Partial<BankAccount>) => void;
  onUpdateAccount: (account: BankAccount) => void;
  onDeleteAccount: (accountId: string) => void;
}

type FormMode = { mode: 'add' } | { mode: 'edit'; id: string } | null;

const emptyForm = {
  bankName: '',
  accountNumber: '',
  accountType: 'savings' as AccountType,
  ifscCode: '',
  isCreditCard: false,
  autoSweepEnabled: false,
  pdfPassword: '',
  isShared: true,
  initialBalance: '',
  sweepBalance: '',
};

export function BankAccountsManager({
  user,
  accounts,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
}: BankAccountsManagerProps) {
  const [formMode, setFormMode] = useState<FormMode>(null);
  const [form, setForm] = useState(emptyForm);

  const openAddForm = () => {
    setForm(emptyForm);
    setFormMode({ mode: 'add' });
  };

  const openEditForm = (acc: BankAccount) => {
    setForm({
      bankName: acc.bankName,
      accountNumber: acc.accountNumberMask,
      accountType: acc.accountType,
      ifscCode: acc.ifscCode || '',
      isCreditCard: acc.isCreditCard,
      autoSweepEnabled: acc.autoSweepEnabled,
      pdfPassword: '',
      isShared: acc.isShared,
      initialBalance: String(acc.currentBalance ?? ''),
      sweepBalance: acc.sweepBalance !== undefined && acc.sweepBalance !== null ? String(acc.sweepBalance) : '',
    });
    setFormMode({ mode: 'edit', id: acc.id });
  };

  const closeForm = () => {
    setForm(emptyForm);
    setFormMode(null);
  };

  const update = <K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.bankName.trim() || !form.accountNumber.trim()) return;

    // In edit mode the field shows the masked number; keep it unless the user typed a fresh number.
    const isMasked = form.accountNumber.includes('X');
    const accountNumberMask = isMasked ? form.accountNumber.trim() : maskAccountNumber(form.accountNumber.trim());

    if (formMode?.mode === 'edit') {
      const existing = accounts.find((a) => a.id === formMode.id);
      if (!existing) return;
      onUpdateAccount({
        ...existing,
        bankName: form.bankName.trim(),
        accountNumberMask,
        accountType: form.isCreditCard ? 'credit_card' : form.accountType,
        ifscCode: form.ifscCode.trim().toUpperCase(),
        isCreditCard: form.isCreditCard,
        autoSweepEnabled: form.autoSweepEnabled,
        pdfPassword: form.pdfPassword.trim(),
        isShared: form.isShared,
        currentBalance: Number(form.initialBalance) || 0,
        sweepBalance: form.autoSweepEnabled ? Number(form.sweepBalance) || 0 : 0,
        updatedAt: new Date().toISOString(),
      });
    } else {
      onAddAccount({
        bankName: form.bankName.trim(),
        accountNumberMask,
        accountType: form.isCreditCard ? 'credit_card' : form.accountType,
        ifscCode: form.ifscCode.trim().toUpperCase(),
        isCreditCard: form.isCreditCard,
        autoSweepEnabled: form.autoSweepEnabled,
        pdfPassword: form.pdfPassword.trim(),
        isShared: form.isShared,
        currentBalance: Number(form.initialBalance) || 0,
        sweepBalance: form.autoSweepEnabled ? Number(form.sweepBalance) || 0 : 0,
        color: getRandomBankColor(form.bankName),
      });
    }

    closeForm();
  };

  const getRandomBankColor = (name: string) => {
    const colors = ['#4F46E5', '#0284C7', '#059669', '#D97706', '#DC2626', '#7C3AED', '#0891B2', '#C026D3'];
    const idx = Math.abs(name.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)) % colors.length;
    return colors[idx];
  };

  const isEditing = formMode?.mode === 'edit';

  return (
    <div className="flex flex-col gap-6 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="heading-lg text-[var(--text-primary)] flex items-center gap-2.5">
            <div className="tab-icon-box">
              <Landmark />
            </div>
            <span>Bank &amp; Card Accounts</span>
            <span className="badge badge-neutral ml-1">{accounts.length} configured</span>
          </h2>
          <p className="text-[12px] text-[var(--text-muted)] mt-1.5 ml-[44px]">
            Manage your financial institutions, Auto-Sweep flags, and statement unlock passwords.
          </p>
        </div>

        <button onClick={openAddForm} disabled={formMode !== null} className="btn-primary">
          <Plus className="h-4 w-4" />
          <span>Add Bank Account</span>
        </button>
      </div>

      {/* Add / Edit Account Form */}
      {formMode !== null && (
        <form
          onSubmit={handleSaveForm}
          className="inline-action-panel account-form-panel p-6 rounded-2xl glass-card border border-[var(--border-accent)] flex flex-col gap-5 animate-scale-in shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-4">
            <h3 className="heading-md text-[var(--text-primary)] flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[var(--accent-indigo)]" />
              <span>{isEditing ? 'Edit Bank Account' : 'Configure New Bank Account'}</span>
            </h3>
            <span className="badge badge-indigo">
              <Sparkles className="h-3 w-3" /> Auto-Discovery
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-[var(--text-secondary)] font-medium mb-1.5">Bank / Entity Name *</label>
              <input
                type="text"
                placeholder="e.g. HDFC Bank, SBI, ICICI, Chase"
                value={form.bankName}
                onChange={(e) => update('bankName', e.target.value)}
                required
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-medium mb-1.5">
                Account / Card Number {isEditing ? '(masked — type to replace)' : '*'}
              </label>
              <input
                type="text"
                placeholder="e.g. 501002384918 or Last 4 Digits"
                value={form.accountNumber}
                onChange={(e) => update('accountNumber', e.target.value)}
                required
                className="input-field mono text-xs"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-medium mb-1.5">Account Classification</label>
              <Dropdown
                ariaLabel="Account classification"
                value={form.accountType}
                onChange={(v) => update('accountType', v as AccountType)}
                options={[
                  { value: 'savings', label: 'Savings Account' },
                  { value: 'current', label: 'Current Account' },
                  { value: 'credit_card', label: 'Credit Card' },
                  { value: 'fd', label: 'Fixed Deposit / MOD' },
                  { value: 'loan', label: 'Loan Account' },
                ]}
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-medium mb-1.5">IFSC / Branch Code (Optional)</label>
              <input
                type="text"
                placeholder="e.g. HDFC0000128"
                maxLength={11}
                value={form.ifscCode}
                onChange={(e) => update('ifscCode', e.target.value.toUpperCase())}
                className="input-field mono uppercase text-xs"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-medium mb-1.5 flex items-center justify-between">
                <span>PDF Statement Password</span>
                <span className="text-[10px] text-amber-400">Encrypted at rest</span>
              </label>
              <input
                type="password"
                placeholder={isEditing ? 'Leave blank to keep the saved password' : 'e.g. DOB + PAN or Secret PIN'}
                value={form.pdfPassword}
                onChange={(e) => update('pdfPassword', e.target.value)}
                className="input-field text-xs"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-medium mb-1.5">
                Current Balance ({user.currencySymbol})
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={form.initialBalance}
                onChange={(e) => update('initialBalance', e.target.value)}
                className="input-field mono text-xs"
              />
            </div>
          </div>

          {/* Toggle Switches */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-4 border-t border-[var(--border-primary)]">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface-0)] border border-[var(--border-primary)]">
              <div>
                <span className="font-semibold text-[var(--text-primary)] text-xs block">Credit Card Line</span>
                <span className="text-[10.5px] text-[var(--text-muted)]">Treat balance as credit due</span>
              </div>
              <button type="button" onClick={() => update('isCreditCard', !form.isCreditCard)} className="text-[var(--accent-indigo)] cursor-pointer">
                {form.isCreditCard ? (
                  <ToggleRight className="h-7 w-7" />
                ) : (
                  <ToggleLeft className="h-7 w-7 text-[var(--text-muted)]" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface-0)] border border-[var(--border-primary)]">
              <div>
                <span className="font-semibold text-amber-300 text-xs block">Auto-Sweep Facility</span>
                <span className="text-[10.5px] text-[var(--text-muted)]">Enable Sweep Debit/Credit columns</span>
              </div>
              <button type="button" onClick={() => update('autoSweepEnabled', !form.autoSweepEnabled)} className="text-amber-400 cursor-pointer">
                {form.autoSweepEnabled ? (
                  <ToggleRight className="h-7 w-7" />
                ) : (
                  <ToggleLeft className="h-7 w-7 text-[var(--text-muted)]" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface-0)] border border-[var(--border-primary)]">
              <div>
                <span className="font-semibold text-sky-300 text-xs block">Family Sharing</span>
                <span className="text-[10.5px] text-[var(--text-muted)]">Visible to household entity</span>
              </div>
              <button type="button" onClick={() => update('isShared', !form.isShared)} className="text-sky-400 cursor-pointer">
                {form.isShared ? <ToggleRight className="h-7 w-7" /> : <ToggleLeft className="h-7 w-7 text-[var(--text-muted)]" />}
              </button>
            </div>
          </div>

          {form.autoSweepEnabled && (
            <div className="p-4 rounded-xl bg-[var(--sweep-bg)] border border-[var(--sweep-border)] flex items-center justify-between gap-4">
              <div className="text-xs">
                <span className="font-bold text-amber-300">Sweep Deposit Balance:</span>
                <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                  Total funds currently locked in linked Auto-Sweep FD pool.
                </p>
              </div>
              <input
                type="number"
                placeholder="0.00"
                value={form.sweepBalance}
                onChange={(e) => update('sweepBalance', e.target.value)}
                className="w-44 input-field mono text-xs"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button type="button" onClick={closeForm} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {isEditing ? 'Save Changes' : 'Save Bank Account'}
            </button>
          </div>
        </form>
      )}

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {accounts.map((acc) => {
          return (
            <div
              key={acc.id}
              className={`account-card group p-5 rounded-2xl glass-card border transition-all duration-300 flex flex-col gap-4 hover:shadow-[0_8px_32px_rgba(99,102,241,0.08)] ${
                formMode?.mode === 'edit' && formMode.id === acc.id
                  ? 'border-[var(--border-accent)] ring-1 ring-[var(--accent-indigo)]/40'
                  : 'border-[var(--border-primary)] hover:border-[var(--border-accent)]'
              }`}
            >
              <div>
                <div className="account-card-header flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="h-11 w-11 rounded-xl flex items-center justify-center font-bold text-sm text-[var(--text-primary)] shadow-lg transition-transform duration-200 group-hover:scale-105"
                      style={{ backgroundColor: acc.color || '#4F46E5' }}
                    >
                      {acc.isCreditCard ? <CreditCard className="h-5 w-5" /> : acc.bankName.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="text-[13px] font-bold text-[var(--text-primary)] leading-snug tracking-tight">{acc.bankName}</h3>
                      <p className="text-[10.5px] text-[var(--text-muted)] mono-num mt-0.5">{acc.accountNumberMask}</p>
                    </div>
                  </div>

                  <div className="account-card-actions flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <button
                      onClick={() => openEditForm(acc)}
                      className="text-[var(--text-muted)] hover:text-[var(--accent-indigo)] hover:bg-[var(--bg-hover)] transition-all duration-200"
                      title="Edit account"
                      aria-label={`Edit ${acc.bankName}`}
                    >
                      <Pencil />
                    </button>
                    <button
                      onClick={() => onDeleteAccount(acc.id)}
                      className="text-[var(--text-muted)] hover:text-[var(--debit)] hover:bg-[var(--debit-bg)] transition-all duration-200"
                      title="Delete account"
                      aria-label={`Delete ${acc.bankName}`}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>

                <div className="account-card-tags flex flex-wrap items-center gap-1.5 my-3">
                  <span className="badge badge-neutral text-[10px]">{acc.accountType.replace('_', ' ')}</span>
                  {acc.autoSweepEnabled && (
                    <span className="badge badge-amber text-[10px]">
                      <Zap className="h-3 w-3" />
                      <span>Sweep Active</span>
                    </span>
                  )}
                  {acc.isShared && (
                    <span className="badge badge-indigo text-[10px]">
                      <Users className="h-3 w-3" />
                      <span>Family Shared</span>
                    </span>
                  )}
                  {acc.ifscCode && (
                    <span className="mono-num text-[9.5px] text-[var(--text-muted)] px-1.5 py-0.5 rounded-md bg-[var(--bg-surface-0)] border border-[var(--border-primary)]">
                      {acc.ifscCode}
                    </span>
                  )}
                </div>
              </div>

              <div className="account-card-footer pt-3.5 border-t border-[var(--border-primary)] flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Operational Balance:</span>
                  <span className="font-bold text-[var(--text-primary)] mono-num text-sm">
                    {formatCurrency(acc.currentBalance, user.currencySymbol)}
                  </span>
                </div>

                {acc.autoSweepEnabled && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-amber-400 font-medium">Sweep Deposit Pool:</span>
                    <span className="font-bold text-amber-300 mono-num">{formatCurrency(acc.sweepBalance, user.currencySymbol)}</span>
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] bg-[var(--bg-surface-0)]/60 px-3 py-2 rounded-xl">
                  <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                    <Lock className="h-3 w-3 text-[var(--accent-indigo)]" />
                    <span>PDF Password:</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="mono-num text-[var(--text-secondary)] text-[11px]">
                      {acc.hasPdfPassword ? (
                        'Saved securely'
                      ) : (
                        <span className="text-[var(--text-muted)] italic">Not set</span>
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
