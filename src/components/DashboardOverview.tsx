'use client';

import React from 'react';
import {
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  Shield,
  CreditCard,
  Landmark,
  FileText,
  ArrowRight,
  MinusCircle
} from 'lucide-react';
import { BankAccount, Transaction, UserProfile, Household } from '@/lib/types';
import { formatCurrency, formatDate } from '@/lib/utils';

interface DashboardOverviewProps {
  user: UserProfile;
  accounts: BankAccount[];
  transactions: Transaction[];
  activeHousehold: Household | null;
  onOpenUpload: () => void;
  onOpenAddAccount: () => void;
  onViewLedger: () => void;
}

export function DashboardOverview({
  user,
  accounts,
  transactions,
  activeHousehold,
  onOpenUpload,
  onOpenAddAccount,
  onViewLedger,
}: DashboardOverviewProps) {
  const totalBalance = accounts.filter((a) => !a.isCreditCard).reduce((s, a) => s + (a.currentBalance || 0), 0);
  const totalCreditDue = accounts.filter((a) => a.isCreditCard).reduce((s, a) => s + Math.abs(a.currentBalance || 0), 0);
  const totalSweep = accounts.filter((a) => a.autoSweepEnabled).reduce((s, a) => s + (a.sweepBalance || 0), 0);
  const netWorth = totalBalance + totalSweep - totalCreditDue;
  const totalInflows = transactions.reduce((s, t) => s + (t.credit || 0), 0);
  const totalOutflows = transactions.reduce((s, t) => s + (t.debit || 0), 0);
  const recentTxns = [...transactions].sort((a, b) => new Date(b.txnDate).getTime() - new Date(a.txnDate).getTime()).slice(0, 5);

  // Row direction helper: credits up, debits down, zero-amount rows render neutral instead of "−₹ -"
  const rowDirection = (t: Transaction): 'credit' | 'debit' | 'neutral' =>
    (t.credit || 0) > 0 ? 'credit' : (t.debit || 0) > 0 ? 'debit' : 'neutral';

  const metrics = [
    {
      label: 'Net Worth',
      value: formatCurrency(netWorth, user.currencySymbol),
      sub: 'Operating + Sweep',
      icon: Wallet,
      glowColor: '#6366F1',
      iconBg: 'rgba(99,102,241,0.12)',
      iconColor: 'text-[var(--accent-indigo)]',
      borderHover: 'hover:border-[rgba(99,102,241,0.28)]',
    },
    {
      label: 'Bank Balance',
      value: formatCurrency(totalBalance, user.currencySymbol),
      sub: `${accounts.filter((a) => !a.isCreditCard).length} account${accounts.filter((a) => !a.isCreditCard).length === 1 ? '' : 's'}`,
      icon: Landmark,
      glowColor: '#38BDF8',
      iconBg: 'rgba(56,189,248,0.10)',
      iconColor: 'text-sky-400',
      borderHover: 'hover:border-[rgba(56,189,248,0.22)]',
    },
    {
      label: 'Auto-Sweep FD',
      value: formatCurrency(totalSweep, user.currencySymbol),
      sub: 'Sweep deposits',
      icon: Shield,
      glowColor: '#FBBF24',
      iconBg: 'rgba(251,191,36,0.10)',
      iconColor: 'text-amber-400',
      borderHover: 'hover:border-[rgba(251,191,36,0.22)]',
      valueColor: 'text-amber-300',
    },
    {
      label: 'Credit Due',
      value: formatCurrency(totalCreditDue, user.currencySymbol),
      sub: `${accounts.filter((a) => a.isCreditCard).length} card${accounts.filter((a) => a.isCreditCard).length === 1 ? '' : 's'}`,
      icon: CreditCard,
      glowColor: '#FB7185',
      iconBg: 'rgba(251,113,133,0.10)',
      iconColor: 'text-rose-400',
      borderHover: 'hover:border-[rgba(251,113,133,0.22)]',
      valueColor: 'text-rose-300',
    },
  ];

  return (
    <div className="flex flex-col gap-7 animate-fade-in-up">
      {/* Welcome Hero */}
      <div className="hero-shell relative rounded-2xl overflow-hidden border border-[var(--border-primary)]">
        {/* Ambient background */}
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -top-20 -left-20 w-60 h-60 bg-indigo-500/8 rounded-full blur-3xl" />
          <div className="absolute -bottom-20 -right-20 w-60 h-60 bg-violet-500/6 rounded-full blur-3xl" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-40 bg-sky-500/4 rounded-full blur-3xl" />
        </div>
        
        <div className="relative bg-gradient-to-br from-[var(--bg-surface-1)] via-[var(--bg-surface-0)] to-[var(--bg-surface-1)]">
          <div className="relative flex flex-col md:flex-row items-start md:items-center justify-between gap-5 p-7 lg:p-9">
            <div className="flex flex-col gap-3 max-w-xl">
              <div className="flex items-center gap-2">
                <span className="status-dot" />
                <span className="label-xs !text-[var(--accent-sky)]">Your financial cockpit</span>
              </div>
              <h2 className="heading-xl text-[var(--text-primary)] text-balance">
                Welcome back, {user.name?.split(' ')[0] || 'User'}
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-md">
                Upload a password-protected PDF — AI extracts all transactions, narrations, auto-sweep movements, and balances directly into your interactive ledger.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button onClick={onOpenUpload} className="btn-primary">
                <FileText className="h-4 w-4" />
                <span>Upload PDF Statement</span>
              </button>
              <button onClick={onOpenAddAccount} className="btn-secondary">
                + Add Account
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {metrics.map((m, i) => {
          const Icon = m.icon;
          return (
            <div key={i} className={`metric-card ${m.borderHover}`}>
              <div className="metric-glow -right-4 -bottom-4" style={{ background: m.glowColor }} />
              <div className="flex items-center justify-between mb-4">
                <span className="label-xs">{m.label}</span>
                <div className={`metric-icon ${m.iconColor}`} style={{ background: m.iconBg }}>
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                </div>
              </div>
              <div className={`text-[24px] font-bold label-number tracking-tight ${m.valueColor || 'text-[var(--text-primary)]'}`}>
                {m.value}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5">{m.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Bottom: Recent Transactions + Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Recent Transactions (3 cols) */}
        <div className="lg:col-span-3 glass-card dashboard-panel dashboard-transactions flex flex-col overflow-hidden">
          <div className="dashboard-panel-header flex items-center justify-between">
            <div>
              <h3 className="heading-md text-[var(--text-primary)]">Recent Transactions</h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Latest parsed entries</p>
            </div>
            <button onClick={onViewLedger} className="btn-ghost is-accent">
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-[var(--border-primary)] px-2 pb-2">
            {recentTxns.map((t) => {
              const dir = rowDirection(t);
              const account = accounts.find((a) => a.id === t.bankAccountId);
              return (
                <div
                  key={t.id}
                  className="dashboard-transaction-row flex items-center justify-between gap-4 rounded-xl hover:bg-[var(--bg-hover)] transition-all duration-200 group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className={`p-2.5 rounded-xl shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                      dir === 'credit' 
                        ? 'bg-[var(--credit-bg)] text-[var(--credit)] border border-[var(--credit-border)]' 
                        : dir === 'debit'
                        ? 'bg-[var(--debit-bg)] text-[var(--debit)] border border-[var(--debit-border)]'
                        : 'bg-[var(--bg-surface-0)] text-[var(--text-muted)] border border-[var(--border-primary)]'
                    }`}>
                      {dir === 'credit' ? <ArrowDownRight className="h-4 w-4" /> : dir === 'debit' ? <ArrowUpRight className="h-4 w-4" /> : <MinusCircle className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate max-w-[280px] tracking-tight">{t.description}</p>
                      <p className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5">
                        <span>{formatDate(t.txnDate)}</span>
                        <span className="text-[var(--border-secondary)]">·</span>
                        <span className="text-[var(--accent-indigo)] font-medium">{account?.bankName || 'Bank'}</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-[13px] font-bold mono-num ${
                      dir === 'credit' ? 'text-[var(--credit)]' : dir === 'debit' ? 'text-[var(--debit)]' : 'text-[var(--text-muted)]'
                    }`}>
                      {dir === 'credit'
                        ? `+${formatCurrency(t.credit, user.currencySymbol)}`
                        : dir === 'debit'
                        ? `−${formatCurrency(t.debit, user.currencySymbol)}`
                        : formatCurrency(0, user.currencySymbol)}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)] mono-num mt-0.5">
                      bal {formatCurrency(t.balance, user.currencySymbol)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Accounts Sidebar (2 cols) */}
        <div className="lg:col-span-2 glass-card dashboard-panel dashboard-accounts flex flex-col overflow-hidden">
          <div className="dashboard-panel-header">
            <h3 className="heading-md text-[var(--text-primary)]">Linked Accounts</h3>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{accounts.length} configured</p>
          </div>

          <div className="flex-1 flex flex-col gap-2.5 px-3 pb-3">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="dashboard-account-row flex items-center justify-between rounded-xl bg-[var(--bg-surface-0)]/60 border border-[var(--border-primary)] hover:border-[rgba(99,102,241,0.18)] hover:bg-[var(--bg-surface-0)] transition-all duration-200 group"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="dashboard-account-avatar h-10 w-10 rounded-xl flex items-center justify-center font-bold text-[11px] text-[var(--text-primary)] shadow-md transition-transform duration-200 group-hover:scale-105"
                    style={{ backgroundColor: acc.color || '#4F46E5' }}
                  >
                    {acc.isCreditCard ? <CreditCard className="h-4 w-4" /> : acc.bankName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h4 className="text-[12.5px] font-semibold text-[var(--text-primary)] tracking-tight">{acc.bankName}</h4>
                    <p className="text-[10.5px] text-[var(--text-muted)] mono-num mt-0.5">{acc.accountNumberMask}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[13px] font-bold text-[var(--text-primary)] mono-num">
                    {formatCurrency(acc.currentBalance, user.currencySymbol)}
                  </p>
                  {acc.autoSweepEnabled && acc.sweepBalance ? (
                    <span className="badge badge-amber text-[9px] mt-0.5">
                      Sweep {formatCurrency(acc.sweepBalance, user.currencySymbol)}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
