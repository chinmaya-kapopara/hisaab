'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  ChartColumn,
  Layers,
  Trophy,
} from 'lucide-react';
import { BankAccount, Transaction, UserProfile } from '@/lib/types';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Dropdown } from '@/components/Dropdown';

type RangePreset = 'this_month' | 'last_month' | 'last_3m' | 'last_6m' | 'this_year' | 'all_time' | 'custom';
type FlowMetric = 'debit' | 'credit';
type Bucket = 'month' | 'year';

const PRESETS: { id: RangePreset; label: string }[] = [
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'last_3m', label: 'Last 3 months' },
  { id: 'last_6m', label: 'Last 6 months' },
  { id: 'this_year', label: 'This year' },
  { id: 'all_time', label: 'All time' },
];

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;
const MAX_MONTH_BUCKETS = 12;

/* Category → bar color, mirroring the ledger's category badge groups so a
   category keeps one identity across the whole app. */
const CATEGORY_COLORS: Record<string, string> = {
  salary: '#0f9d70',
  interest: '#0f9d70',
  refund: '#0f9d70',
  groceries: '#d98a1f',
  dining: '#d98a1f',
  fuel: '#d98a1f',
  travel: '#d98a1f',
  utilities: '#2b8fc4',
  rent: '#2b8fc4',
  'rental income': '#2b8fc4',
  investment: '#5268cf',
  education: '#5268cf',
  transfer: '#5268cf',
  'bank charge': '#5268cf',
  insurance: '#d65c76',
  healthcare: '#d65c76',
  shopping: '#d65c76',
  entertainment: '#d65c76',
};

const categoryColor = (category: string): string => CATEGORY_COLORS[category.trim().toLowerCase()] || '#8c9aae';

const toIso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const startOfMonth = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), 1);
const endOfMonth = (d: Date): Date => new Date(d.getFullYear(), d.getMonth() + 1, 0);
const shiftMonth = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth() + n, 1);

/** Inclusive day count between two ISO dates, computed in UTC so it never drifts. */
const daysBetween = (startIso: string, endIso: string): number =>
  Math.max(1, Math.round((Date.parse(`${endIso}T00:00:00Z`) - Date.parse(`${startIso}T00:00:00Z`)) / DAY_MS) + 1);

const bucketKey = (txnDate: string, bucket: Bucket): string =>
  bucket === 'month' ? txnDate.slice(0, 7) : txnDate.slice(0, 4);

const bucketLabel = (key: string, bucket: Bucket): string => {
  if (bucket === 'year') return key;
  const [year, month] = key.split('-');
  return `${MONTHS_SHORT[Number(month) - 1]} ${year.slice(2)}`;
};

const prevBucketKey = (key: string, bucket: Bucket): string => {
  if (bucket === 'year') return String(Number(key) - 1);
  const [year, month] = key.split('-').map(Number);
  return toIso(new Date(year, month - 2, 1)).slice(0, 7);
};

/**
 * Resolves the active preset into inclusive ISO boundaries.
 * An empty string means "unbounded on that side".
 */
function resolveRange(
  preset: RangePreset,
  customStart: string,
  customEnd: string,
  transactions: Transaction[]
): { start: string; end: string } {
  const now = new Date();

  switch (preset) {
    case 'this_month':
      return { start: toIso(startOfMonth(now)), end: toIso(endOfMonth(now)) };
    case 'last_month': {
      const last = shiftMonth(now, -1);
      return { start: toIso(startOfMonth(last)), end: toIso(endOfMonth(last)) };
    }
    case 'last_3m':
      return { start: toIso(startOfMonth(shiftMonth(now, -2))), end: toIso(endOfMonth(now)) };
    case 'last_6m':
      return { start: toIso(startOfMonth(shiftMonth(now, -5))), end: toIso(endOfMonth(now)) };
    case 'this_year':
      return { start: `${now.getFullYear()}-01-01`, end: `${now.getFullYear()}-12-31` };
    case 'all_time': {
      const dates = transactions.map((t) => t.txnDate).filter(Boolean).sort();
      return { start: dates[0] || '', end: dates[dates.length - 1] || '' };
    }
    case 'custom':
    default:
      return { start: customStart, end: customEnd };
  }
}

interface InsightsAnalyticsProps {
  user: UserProfile;
  transactions: Transaction[];
  accounts: BankAccount[];
}

export function InsightsAnalytics({ user, transactions, accounts }: InsightsAnalyticsProps) {
  const [preset, setPreset] = useState<RangePreset>('last_3m');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [accountId, setAccountId] = useState('all');
  const [metric, setMetric] = useState<FlowMetric>('debit');
  const [bucket, setBucket] = useState<Bucket>('month');
  const [topN, setTopN] = useState(5);

  const range = useMemo(
    () => resolveRange(preset, customStart, customEnd, transactions),
    [preset, customStart, customEnd, transactions]
  );

  const scoped = useMemo(
    () =>
      transactions.filter((t) => {
        if (accountId !== 'all' && t.bankAccountId !== accountId) return false;
        if (!t.txnDate) return false;
        if (range.start && t.txnDate < range.start) return false;
        if (range.end && t.txnDate > range.end) return false;
        return true;
      }),
    [transactions, accountId, range]
  );

  /** Only rows that actually moved money carry analytics value — blank draft rows are ignored. */
  const active = useMemo(
    () => scoped.filter((t) => (t.credit || 0) > 0 || (t.debit || 0) > 0),
    [scoped]
  );

  const stats = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    let credits = 0;
    let debits = 0;
    let largestIn = 0;
    let largestOut = 0;

    for (const t of active) {
      const credit = t.credit || 0;
      const debit = t.debit || 0;
      if (credit > 0) {
        inflow += credit;
        credits += 1;
        if (credit > largestIn) largestIn = credit;
      }
      if (debit > 0) {
        outflow += debit;
        debits += 1;
        if (debit > largestOut) largestOut = debit;
      }
    }

    const net = inflow - outflow;
    const dates = active.map((t) => t.txnDate).filter(Boolean).sort();
    const spanDays =
      range.start && range.end
        ? daysBetween(range.start, range.end)
        : dates.length
          ? daysBetween(dates[0], dates[dates.length - 1])
          : 1;

    return {
      inflow,
      outflow,
      net,
      credits,
      debits,
      largestIn,
      largestOut,
      spanDays,
      avgPerDay: spanDays ? outflow / spanDays : 0,
      avgTicket: debits ? outflow / debits : 0,
      savingsRate: inflow > 0 ? (net / inflow) * 100 : 0,
    };
  }, [active, range]);

  /** Category totals for the selected flow, biggest first, with a trailing "Other" bucket. */
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, { amount: number; count: number }>();

    for (const t of active) {
      const amount = metric === 'debit' ? t.debit || 0 : t.credit || 0;
      if (amount <= 0) continue;
      const name = (t.category || 'General').trim() || 'General';
      const prev = totals.get(name) || { amount: 0, count: 0 };
      totals.set(name, { amount: prev.amount + amount, count: prev.count + 1 });
    }

    const all = Array.from(totals.entries())
      .map(([name, v]) => ({ name, amount: v.amount, count: v.count, isOther: false }))
      .sort((a, b) => b.amount - a.amount);

    const total = all.reduce((sum, r) => sum + r.amount, 0);
    const visible = all.slice(0, 7);

    if (all.length > visible.length) {
      const rest = all.slice(7);
      visible.push({
        name: `Other (${rest.length})`,
        amount: rest.reduce((sum, r) => sum + r.amount, 0),
        count: rest.reduce((sum, r) => sum + r.count, 0),
        isOther: true,
      });
    }

    return {
      rows: visible,
      total,
      max: all.length ? all[0].amount : 0,
      categoryCount: all.length,
      top: all[0] || null,
    };
  }, [active, metric]);

  /** Month/year buckets covering the range — gaps stay visible as empty columns. */
  const trend = useMemo(() => {
    const totals = new Map<string, { inflow: number; outflow: number; count: number }>();

    for (const t of active) {
      const key = bucketKey(t.txnDate, bucket);
      const prev = totals.get(key) || { inflow: 0, outflow: 0, count: 0 };
      totals.set(key, {
        inflow: prev.inflow + (t.credit || 0),
        outflow: prev.outflow + (t.debit || 0),
        count: prev.count + 1,
      });
    }

    const withData = Array.from(totals.keys()).sort();
    if (!withData.length) return { rows: [], max: 0 };

    // Walk back from the last column so quiet months inside the window still
    // show as empty columns, and very long ranges keep only the recent 12.
    const last =
      range.start && range.end ? bucketKey(range.end, bucket) : withData[withData.length - 1];
    const first =
      range.start && range.end ? bucketKey(range.start, bucket) : withData[0];

    const keys: string[] = [];
    let cursor = last;
    while (keys.length < MAX_MONTH_BUCKETS && cursor >= first) {
      keys.unshift(cursor);
      cursor = prevBucketKey(cursor, bucket);
    }

    const rows = keys.map((key) => {
      const v = totals.get(key) || { inflow: 0, outflow: 0, count: 0 };
      return { key, label: bucketLabel(key, bucket), ...v, net: v.inflow - v.outflow };
    });

    return {
      rows,
      max: rows.reduce((max, r) => Math.max(max, r.inflow, r.outflow), 0),
    };
  }, [active, bucket, range]);

  const topTransactions = useMemo(
    () =>
      active
        .map((t) => ({ txn: t, amount: Math.max(t.debit || 0, t.credit || 0) }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, topN),
    [active, topN]
  );

  const accountName = (id: string) => accounts.find((a) => a.id === id)?.bankName || 'Bank';
  const rangeLabel =
    range.start && range.end
      ? `${formatDate(range.start, user.dateFormat)} → ${formatDate(range.end, user.dateFormat)}`
      : 'All recorded activity';
  const funds = (n: number) => formatCurrency(n, user.currencySymbol);

  const statCards = [
    {
      key: 'inflow',
      label: 'Total Inflow',
      value: funds(stats.inflow),
      sub: stats.credits
        ? `Largest ${funds(stats.largestIn)} · ${stats.credits} credit${stats.credits === 1 ? '' : 's'}`
        : 'No credits in this range',
      icon: ArrowDownRight,
      tone: '',
    },
    {
      key: 'outflow',
      label: 'Total Outflow',
      value: funds(stats.outflow),
      sub: stats.debits
        ? `Largest ${funds(stats.largestOut)} · ${stats.debits} debit${stats.debits === 1 ? '' : 's'}`
        : 'No debits in this range',
      icon: ArrowUpRight,
      tone: '',
    },
    {
      key: 'net',
      label: 'Net Movement',
      value: funds(stats.net),
      sub:
        stats.inflow > 0
          ? `${stats.savingsRate >= 0 ? 'Saved' : 'Overspent'} ${Math.abs(stats.savingsRate).toFixed(1)}% of inflow`
          : 'No inflow to compare against',
      icon: stats.net >= 0 ? ArrowDownRight : ArrowUpRight,
      tone: stats.net >= 0 ? 'is-pos' : 'is-neg',
    },
    {
      key: 'volume',
      label: 'Transactions',
      // Rows with an actual movement — blank draft rows carry no analytics value
      value: String(stats.credits + stats.debits),
      sub: `${funds(stats.avgPerDay)}/day · ${funds(stats.avgTicket)} avg debit`,
      tone: '',
      icon: Layers,
    },
  ];

  return (
    <div className="flex flex-col gap-6 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="heading-lg text-[var(--text-primary)] flex items-center gap-2.5">
            <div className="tab-icon-box">
              <ChartColumn />
            </div>
            <span>Insights &amp; Analytics</span>
          </h2>
          <p className="text-[12px] text-[var(--text-muted)] mt-1.5 ml-[44px]">
            Totals, category concentration and month-wise movement for any window you choose.
          </p>
        </div>

        <div className="insights-range-pill" title="Active reporting window">
          <CalendarRange />
          <span>{rangeLabel}</span>
        </div>
      </div>

      {/* Range + account controls */}
      <div className="insights-filter-bar glass-card">
        <div className="insights-preset-group" role="group" aria-label="Reporting period">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset === p.id}
              onClick={() => setPreset(p.id)}
              className={`insights-preset ${preset === p.id ? 'is-active' : ''}`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center flex-wrap gap-2.5">
          <div className={`insights-custom-range ${preset === 'custom' ? 'is-active' : ''}`}>
            <input
              type="date"
              aria-label="Custom range start"
              value={customStart}
              max={customEnd || undefined}
              onChange={(e) => {
                setCustomStart(e.target.value);
                setPreset('custom');
              }}
              className="input-field insights-date"
            />
            <span className="insights-range-dash" aria-hidden="true">
              →
            </span>
            <input
              type="date"
              aria-label="Custom range end"
              value={customEnd}
              min={customStart || undefined}
              onChange={(e) => {
                setCustomEnd(e.target.value);
                setPreset('custom');
              }}
              className="input-field insights-date"
            />
          </div>

          <Dropdown
            ariaLabel="Filter by account"
            value={accountId}
            onChange={setAccountId}
            options={[
              { value: 'all', label: 'All accounts', hint: `${accounts.length} linked` },
              ...accounts.map((a) => ({ value: a.id, label: a.bankName, hint: a.accountNumberMask })),
            ]}
          />
        </div>
      </div>

      {active.length === 0 ? (
        <div className="glass-card insights-empty">
          <ChartColumn className="insights-empty-icon" />
          <h3 className="heading-md text-[var(--text-primary)]">Nothing to analyse in this window</h3>
          <p className="text-[12px] text-[var(--text-muted)] max-w-md text-center leading-relaxed">
            No transactions fall between {rangeLabel}
            {accountId !== 'all' ? ` for ${accountName(accountId)}` : ''}. Widen the period or switch
            to <strong className="text-[var(--text-secondary)]">All time</strong>.
          </p>
          <button type="button" className="btn-secondary" onClick={() => setPreset('all_time')}>
            Show all time
          </button>
        </div>
      ) : (
        <>
          {/* Summary tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {statCards.map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.key} className={`insight-stat insight-stat--${card.key}`}>
                  <div className="insight-stat-head">
                    <span className="label-xs">{card.label}</span>
                    <span className="insight-stat-icon">
                      <Icon />
                    </span>
                  </div>
                  <div className={`insight-stat-value label-number ${card.tone}`}>{card.value}</div>
                  <p className="insight-stat-sub">{card.sub}</p>
                </div>
              );
            })}
          </div>

          {/* Category breakdown + top transactions */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 lg:items-start">
            <div className="lg:col-span-3 glass-card dashboard-panel flex flex-col overflow-hidden">
              <div className="dashboard-panel-header flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="heading-md text-[var(--text-primary)]">Category Breakdown</h3>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {categoryBreakdown.categoryCount} categor{categoryBreakdown.categoryCount === 1 ? 'y' : 'ies'} ·{' '}
                    {funds(categoryBreakdown.total)} {metric === 'debit' ? 'spent' : 'received'}
                  </p>
                </div>

                <div className="insights-toggle" role="group" aria-label="Flow to break down">
                  <button
                    type="button"
                    aria-pressed={metric === 'debit'}
                    onClick={() => setMetric('debit')}
                    className={metric === 'debit' ? 'is-active' : ''}
                  >
                    Spending
                  </button>
                  <button
                    type="button"
                    aria-pressed={metric === 'credit'}
                    onClick={() => setMetric('credit')}
                    className={metric === 'credit' ? 'is-active' : ''}
                  >
                    Income
                  </button>
                </div>
              </div>

              <div className="insights-cat-list">
                {categoryBreakdown.rows.map((row) => {
                  const color = row.isOther ? '#94a3b8' : categoryColor(row.name);
                  const share = categoryBreakdown.total > 0 ? (row.amount / categoryBreakdown.total) * 100 : 0;
                  const width = categoryBreakdown.max > 0 ? (row.amount / categoryBreakdown.max) * 100 : 0;

                  return (
                    <div key={row.name} className="insight-cat-row">
                      <div className="insight-cat-name">
                        <span className="insight-cat-dot" style={{ background: color }} aria-hidden="true" />
                        <span className="insight-cat-label" title={row.name}>
                          {row.name}
                        </span>
                        <span className="insight-cat-count">{row.count}</span>
                      </div>
                      <div className="insight-bar-track" aria-hidden="true">
                        <div
                          className={`insight-bar-fill ${width <= 0 ? 'is-zero' : ''}`}
                          style={{ width: `${width}%`, background: color }}
                        />
                      </div>
                      <div className="insight-cat-value label-number">{funds(row.amount)}</div>
                      <div className="insight-cat-share">{share.toFixed(share < 10 ? 1 : 0)}%</div>
                    </div>
                  );
                })}
              </div>

              {categoryBreakdown.top && (
                <div className="insights-footnote">
                  <Trophy />
                  <span>
                    <strong>{categoryBreakdown.top.name}</strong> leads this window at{' '}
                    {((categoryBreakdown.top.amount / (categoryBreakdown.total || 1)) * 100).toFixed(0)}% of{' '}
                    {metric === 'debit' ? 'all spending' : 'all income'}.
                  </span>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 glass-card dashboard-panel flex flex-col overflow-hidden">
              <div className="dashboard-panel-header flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="heading-md text-[var(--text-primary)]">Top Transactions</h3>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Largest single movements</p>
                </div>

                <div className="insights-toggle" role="group" aria-label="Number of transactions">
                  <button
                    type="button"
                    aria-pressed={topN === 5}
                    onClick={() => setTopN(5)}
                    className={topN === 5 ? 'is-active' : ''}
                  >
                    Top 5
                  </button>
                  <button
                    type="button"
                    aria-pressed={topN === 10}
                    onClick={() => setTopN(10)}
                    className={topN === 10 ? 'is-active' : ''}
                  >
                    Top 10
                  </button>
                </div>
              </div>

              <div className="insights-top-list">
                {topTransactions.map(({ txn, amount }, index) => {
                  const isCredit = (txn.credit || 0) > 0;
                  const color = isCredit ? 'var(--credit)' : 'var(--debit)';

                  return (
                    <div key={txn.id} className="insight-top-row">
                      <span className={`insight-rank ${index === 0 ? 'is-first' : ''}`}>{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="insight-top-desc" title={`${txn.description} — ${accountName(txn.bankAccountId)}`}>
                          {txn.description}
                        </p>
                        <p className="insight-top-meta">
                          <span>{formatDate(txn.txnDate, user.dateFormat)}</span>
                          <span className="insight-meta-dot">·</span>
                          <span
                            className="insight-cat-chip"
                            style={{
                              color: categoryColor(txn.category),
                              background: `${categoryColor(txn.category)}1a`,
                              borderColor: `${categoryColor(txn.category)}33`,
                            }}
                          >
                            {txn.category || 'General'}
                          </span>
                        </p>
                      </div>
                      <span className="insight-top-amount label-number" style={{ color }}>
                        {isCredit ? '+' : '−'}
                        {funds(amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Month-wise trend */}
          <div className="glass-card dashboard-panel flex flex-col overflow-hidden">
            <div className="dashboard-panel-header flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="heading-md text-[var(--text-primary)]">Month-wise Movement</h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Inflow against outflow per {bucket === 'month' ? 'month' : 'year'}
                  {trend.rows.length > 1 ? ` · bars scaled to ${funds(trend.max)}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <div className="insights-legend">
                  <span>
                    <i className="is-in" /> Inflow
                  </span>
                  <span>
                    <i className="is-out" /> Outflow
                  </span>
                </div>
                <div className="insights-toggle" role="group" aria-label="Trend grouping">
                  <button
                    type="button"
                    aria-pressed={bucket === 'month'}
                    onClick={() => setBucket('month')}
                    className={bucket === 'month' ? 'is-active' : ''}
                  >
                    By month
                  </button>
                  <button
                    type="button"
                    aria-pressed={bucket === 'year'}
                    onClick={() => setBucket('year')}
                    className={bucket === 'year' ? 'is-active' : ''}
                  >
                    By year
                  </button>
                </div>
              </div>
            </div>

            <div className="insights-month-list">
              {trend.rows.map((row) => {
                const scale = trend.max > 0 ? trend.max : 1;
                return (
                  <div key={row.key} className={`insight-month-row ${row.count === 0 ? 'is-quiet' : ''}`}>
                    <div className="insight-month-head">
                      <span className="insight-month-label">{row.label}</span>
                      {row.count > 0 && (
                        <span className="insight-month-meta">
                          <span className={row.net >= 0 ? 'is-pos' : 'is-neg'}>
                            {row.net >= 0 ? '+' : '−'}
                            {funds(Math.abs(row.net))}
                          </span>
                          <small>
                            net · {row.count} txn{row.count === 1 ? '' : 's'}
                          </small>
                        </span>
                      )}
                    </div>

                    {row.count === 0 ? (
                      <p className="insight-month-quiet">
                        No activity in this {bucket === 'month' ? 'month' : 'year'}
                      </p>
                    ) : (
                      <>
                    <div className="insight-month-barline">
                      <ArrowDownRight className="insight-month-icon is-in" />
                      <div className="insight-bar-track" aria-hidden="true">
                        <div
                          className={`insight-bar-fill is-in ${row.inflow <= 0 ? 'is-zero' : ''}`}
                          style={{ width: `${(row.inflow / scale) * 100}%` }}
                        />
                      </div>
                      <span className="insight-month-amt is-in label-number">{funds(row.inflow)}</span>
                    </div>

                    <div className="insight-month-barline">
                      <ArrowUpRight className="insight-month-icon is-out" />
                      <div className="insight-bar-track" aria-hidden="true">
                        <div
                          className={`insight-bar-fill is-out ${row.outflow <= 0 ? 'is-zero' : ''}`}
                          style={{ width: `${(row.outflow / scale) * 100}%` }}
                        />
                      </div>
                      <span className="insight-month-amt is-out label-number">{funds(row.outflow)}</span>
                    </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
