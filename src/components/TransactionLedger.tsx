'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  Search,
  Download,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  ArrowUpDown,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Upload,
  Layers,
  Undo2,
  ChevronLeft,
  ChevronRight,
  CalendarRange,
  RotateCcw,
} from 'lucide-react';
import { BankAccount, Transaction, UserProfile } from '@/lib/types';
import { formatCurrency, formatDate, normalizeToIsoDate, roundToTwo } from '@/lib/utils';
import { exportTransactionsToExcel, exportTransactionsToCsv, parseExcelOrCsvFile } from '@/lib/excel-export';
import { Dropdown } from '@/components/Dropdown';
import { InAppConfirm, InAppToast } from '@/components/InAppFeedback';

type DatePreset = 'all_time' | 'this_month' | 'last_month' | 'last_3m' | 'this_year' | 'custom';
type FlowFilter = 'all' | 'in' | 'out';
type RowFlag = 'all' | 'missing_remarks' | 'sweep' | 'uncategorised';

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'all_time', label: 'All time' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'last_3m', label: 'Last 3 months' },
  { id: 'this_year', label: 'This year' },
];

const FLOW_OPTIONS: { id: FlowFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'in', label: 'In' },
  { id: 'out', label: 'Out' },
];

const ROW_FLAG_LABELS: Record<RowFlag, string> = {
  all: 'All rows',
  missing_remarks: 'Missing remarks',
  sweep: 'Auto-sweep movement',
  uncategorised: 'Uncategorised',
};

const toIso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Inclusive ISO window for a preset. An empty string means "unbounded on that
 * side", so `all_time` deliberately constrains nothing.
 */
function resolveLedgerRange(
  preset: DatePreset,
  customStart: string,
  customEnd: string
): { start: string; end: string } {
  const now = new Date();
  const firstOfMonth = (offset: number) => new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const lastOfMonth = (offset: number) => new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);

  switch (preset) {
    case 'this_month':
      return { start: toIso(firstOfMonth(0)), end: toIso(lastOfMonth(0)) };
    case 'last_month':
      return { start: toIso(firstOfMonth(-1)), end: toIso(lastOfMonth(-1)) };
    case 'last_3m':
      return { start: toIso(firstOfMonth(-2)), end: toIso(lastOfMonth(0)) };
    case 'this_year':
      return { start: `${now.getFullYear()}-01-01`, end: `${now.getFullYear()}-12-31` };
    case 'custom':
      return { start: customStart, end: customEnd };
    case 'all_time':
    default:
      return { start: '', end: '' };
  }
}

/** Size of a row's movement, ignoring direction (credit wins if both are set). */
const movementAmount = (t: Transaction): number =>
  (t.credit || 0) > 0 ? t.credit || 0 : t.debit || 0;

/** Only a swept amount counts as activity — sweepBalance is a running figure
 *  carried forward on every row, so it can't distinguish anything. */
const hasSweepActivity = (t: Transaction): boolean => (t.sweepDebit || 0) > 0 || (t.sweepCredit || 0) > 0;

const pluralRows = (n: number): string => `${n} row${n === 1 ? '' : 's'}`;

const hasRemarks = (t: Transaction): boolean => Boolean(t.remarks && t.remarks.trim());
const hasCategory = (t: Transaction): boolean => Boolean(t.category && t.category.trim());

interface TransactionLedgerProps {
  user: UserProfile;
  accounts: BankAccount[];
  transactions: Transaction[];
  onUpdateTransaction: (updatedTxn: Transaction) => void;
  onDeleteTransaction: (txnId: string) => void;
  onAddTransaction: (newTxn: Partial<Transaction>) => void;
  onOpenUpload: () => void;
}

export function TransactionLedger({
  user,
  accounts,
  transactions,
  onUpdateTransaction,
  onDeleteTransaction,
  onAddTransaction,
  onOpenUpload,
}: TransactionLedgerProps) {
  // Filters & Search
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all_time');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [flow, setFlow] = useState<FlowFilter>('all');
  const [amountMin, setAmountMin] = useState('');
  const [amountMax, setAmountMax] = useState('');
  const [rowFlag, setRowFlag] = useState<RowFlag>('all');

  // Sorting
  const [sortField, setSortField] = useState<'txnDate' | 'balance' | 'amount'>('txnDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Inline Editing
  const [editingCell, setEditingCell] = useState<{ txnId: string; field: keyof Transaction } | null>(null);
  const [editValue, setEditValue] = useState('');

  // Row Selection for Batch Operations
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());

  // Pagination
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Auto-Sweep Columns Toggle
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);
  const [showSweepColumns, setShowSweepColumns] = useState(true);

  // Undo Toast state (supports multi-row undo)
  const [lastDeleted, setLastDeleted] = useState<Transaction[] | null>(null);
  const [showUndoToast, setShowUndoToast] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' | 'info' } | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const undoTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Excel/CSV Import Ref
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Categories list
  const categories = useMemo(() => {
    return Array.from(new Set(transactions.map((t) => t.category).filter(Boolean)));
  }, [transactions]);

  // Category → badge color mapping so records are scannable at a glance
  const categoryBadgeClass = (category: string): string => {
    switch (category.toLowerCase()) {
      case 'salary':
      case 'interest':
      case 'refund': return 'badge-emerald';
      case 'groceries':
      case 'dining':
      case 'fuel':
      case 'travel': return 'badge-amber';
      case 'utilities':
      case 'rent':
      case 'rental income': return 'badge-sky';
      case 'investment':
      case 'education':
      case 'transfer':
      case 'bank charge': return 'badge-indigo';
      case 'insurance':
      case 'healthcare':
      case 'shopping':
      case 'entertainment': return 'badge-rose';
      default: return 'badge-neutral';
    }
  };

  // Resolved filter window + parsed numeric bounds
  const range = useMemo(
    () => resolveLedgerRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );
  const minAmount = amountMin.trim() === '' ? null : Number(amountMin);
  const maxAmount = amountMax.trim() === '' ? null : Number(amountMax);
  const hasAmountBounds =
    (minAmount !== null && !Number.isNaN(minAmount)) || (maxAmount !== null && !Number.isNaN(maxAmount));

  // How many rows each row-status filter would surface — shown as menu hints
  const flagCounts = useMemo(
    () => ({
      missing_remarks: transactions.filter((t) => !hasRemarks(t)).length,
      sweep: transactions.filter(hasSweepActivity).length,
      uncategorised: transactions.filter((t) => !hasCategory(t)).length,
    }),
    [transactions]
  );

  // Filtered & Sorted Transactions
  const filtered = useMemo(() => {
    return transactions
      .filter((t) => {
        if (selectedAccountId !== 'all' && t.bankAccountId !== selectedAccountId) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchDesc = t.description?.toLowerCase().includes(q);
          const matchRemarks = t.remarks?.toLowerCase().includes(q);
          const matchRef = t.referenceNo?.toLowerCase().includes(q);
          const matchCat = t.category?.toLowerCase().includes(q);
          const matchAmt = String(movementAmount(t)).includes(q);
          if (!matchDesc && !matchRemarks && !matchRef && !matchCat && !matchAmt) return false;
        }
        if (selectedCategory !== 'all' && t.category !== selectedCategory) return false;
        if (range.start && t.txnDate < range.start) return false;
        if (range.end && t.txnDate > range.end) return false;
        // Money-flow direction: a row only counts when the matching side moved
        if (flow === 'in' && !((t.credit || 0) > 0)) return false;
        if (flow === 'out' && !((t.debit || 0) > 0)) return false;
        const magnitude = movementAmount(t);
        if (minAmount !== null && !Number.isNaN(minAmount) && magnitude < minAmount) return false;
        if (maxAmount !== null && !Number.isNaN(maxAmount) && magnitude > maxAmount) return false;
        if (rowFlag === 'missing_remarks' && hasRemarks(t)) return false;
        if (rowFlag === 'sweep' && !hasSweepActivity(t)) return false;
        if (rowFlag === 'uncategorised' && hasCategory(t)) return false;
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === 'txnDate') cmp = new Date(a.txnDate).getTime() - new Date(b.txnDate).getTime();
        else if (sortField === 'balance') cmp = (a.balance || 0) - (b.balance || 0);
        else {
          const amtA = (a.debit || 0) > 0 ? -(a.debit || 0) : (a.credit || 0);
          const amtB = (b.debit || 0) > 0 ? -(b.debit || 0) : (b.credit || 0);
          cmp = amtA - amtB;
        }
        return sortDirection === 'asc' ? cmp : -cmp;
      });
  }, [
    transactions,
    selectedAccountId,
    searchQuery,
    selectedCategory,
    range,
    flow,
    minAmount,
    maxAmount,
    rowFlag,
    sortField,
    sortDirection,
  ]);

  // Human-readable summary of the active window, used by the chip row
  const rangeLabel = useMemo(() => {
    if (datePreset === 'all_time') return 'All time';
    const label = DATE_PRESETS.find((p) => p.id === datePreset)?.label;
    if (label) return label;
    return `${range.start ? formatDate(range.start) : 'Earliest'} → ${
      range.end ? formatDate(range.end) : 'Latest'
    }`;
  }, [datePreset, range]);

  const amountLabel = useMemo(() => {
    const min = minAmount !== null && !Number.isNaN(minAmount) ? minAmount : null;
    const max = maxAmount !== null && !Number.isNaN(maxAmount) ? maxAmount : null;
    if (min !== null && max !== null) return `${user.currencySymbol}${min} – ${user.currencySymbol}${max}`;
    if (min !== null) return `Over ${user.currencySymbol}${min}`;
    if (max !== null) return `Under ${user.currencySymbol}${max}`;
    return 'Any amount';
  }, [minAmount, maxAmount, user.currencySymbol]);

  // Every active constraint, as a removable chip
  const activeChips = useMemo(() => {
    const chips: { key: string; label: string; clear: () => void }[] = [];
    if (searchQuery.trim()) {
      chips.push({ key: 'q', label: `“${searchQuery.trim()}”`, clear: () => setSearchQuery('') });
    }
    if (selectedAccountId !== 'all') {
      chips.push({
        key: 'account',
        label: accounts.find((a) => a.id === selectedAccountId)?.bankName || 'Account',
        clear: () => setSelectedAccountId('all'),
      });
    }
    if (selectedCategory !== 'all') {
      chips.push({ key: 'category', label: selectedCategory, clear: () => setSelectedCategory('all') });
    }
    if (datePreset !== 'all_time') {
      chips.push({
        key: 'date',
        label: rangeLabel,
        clear: () => {
          setDatePreset('all_time');
          setCustomStart('');
          setCustomEnd('');
        },
      });
    }
    if (flow !== 'all') {
      chips.push({
        key: 'flow',
        label: flow === 'in' ? 'Money in only' : 'Money out only',
        clear: () => setFlow('all'),
      });
    }
    if (hasAmountBounds) {
      chips.push({
        key: 'amount',
        label: amountLabel,
        clear: () => {
          setAmountMin('');
          setAmountMax('');
        },
      });
    }
    if (rowFlag !== 'all') {
      chips.push({
        key: 'flag',
        label: ROW_FLAG_LABELS[rowFlag],
        clear: () => setRowFlag('all'),
      });
    }
    return chips;
  }, [
    searchQuery,
    selectedAccountId,
    accounts,
    selectedCategory,
    datePreset,
    rangeLabel,
    flow,
    hasAmountBounds,
    amountLabel,
    rowFlag,
  ]);

  const activeFilterCount = activeChips.length;

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedAccountId('all');
    setSelectedCategory('all');
    setDatePreset('all_time');
    setCustomStart('');
    setCustomEnd('');
    setFlow('all');
    setAmountMin('');
    setAmountMax('');
    setRowFlag('all');
    setCurrentPage(1);
  };

  // Paginated View
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedTransactions = useMemo(() => {
    if (pageSize >= 9999) return filtered;
    const start = Math.max(0, (safeCurrentPage - 1) * pageSize);
    return filtered.slice(start, start + pageSize);
  }, [filtered, safeCurrentPage, pageSize]);

  // Start Inline Edit
  const handleStartEdit = (txn: Transaction, field: keyof Transaction) => {
    setEditingCell({ txnId: txn.id, field });
    setEditValue(txn[field] !== null && txn[field] !== undefined ? String(txn[field]) : '');
  };

  // Save Inline Edit with mutual exclusivity and auto-rounding
  const handleSaveEdit = (txn: Transaction) => {
    if (!editingCell) return;
    const { field } = editingCell;

    let val: string | number | null = editValue;
    const updated: Transaction = { ...txn };

    if (['debit', 'credit', 'balance', 'sweepDebit', 'sweepCredit', 'sweepBalance'].includes(field)) {
      val = editValue.trim() === '' ? null : roundToTwo(Number(editValue));
      if (Number.isNaN(val as number)) {
        setEditingCell(null);
        setEditValue('');
        return;
      }

      // Mutual exclusivity: setting debit clears credit and vice-versa
      if (field === 'debit' && val !== null && (val as number) > 0) updated.credit = null;
      if (field === 'credit' && val !== null && (val as number) > 0) updated.debit = null;
    } else if (field === 'txnDate') {
      val = normalizeToIsoDate(editValue);
    }

    (updated as unknown as Record<string, unknown>)[field] = val;
    onUpdateTransaction(updated);
    setEditingCell(null);
    setEditValue('');
  };

  // Keyboard navigation inside cell editors
  const handleKeyDown = (e: React.KeyboardEvent, txn: Transaction) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveEdit(txn);
    } else if (e.key === 'Escape') {
      setEditingCell(null);
      setEditValue('');
    }
  };

  // Insert Row
  const handleInsertRow = () => {
    const accId = selectedAccountId !== 'all' ? selectedAccountId : accounts[0]?.id || '';
    if (!accId) {
      setNotice({ message: 'Configure a bank account before adding a transaction.', tone: 'info' });
      return;
    }
    const targetAcc = accounts.find((a) => a.id === accId);

    onAddTransaction({
      bankAccountId: accId,
      txnDate: new Date().toISOString().split('T')[0],
      description: 'New Transaction Entry',
      remarks: '',
      category: 'General',
      debit: null,
      credit: null,
      balance: targetAcc ? targetAcc.currentBalance : 0,
      sweepDebit: null,
      sweepCredit: null,
      sweepBalance: targetAcc?.autoSweepEnabled ? targetAcc.sweepBalance ?? null : null,
      isManual: true,
    });
  };

  // Delete with Undo Toast (single row)
  const handleDeleteWithUndo = (txnId: string) => {
    const target = transactions.find((t) => t.id === txnId);
    if (!target) return;
    stageUndo([target]);
    onDeleteTransaction(txnId);
  };

  const stageUndo = (rows: Transaction[]) => {
    setLastDeleted(rows);
    setShowUndoToast(true);
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    undoTimeoutRef.current = setTimeout(() => setShowUndoToast(false), 6000);
  };

  const handleRestoreDeleted = () => {
    if (lastDeleted) {
      lastDeleted.forEach((t) => onAddTransaction(t));
      setLastDeleted(null);
      setShowUndoToast(false);
    }
  };

  // Batch Delete via confirm dialog
  const handleBatchDelete = () => {
    setConfirmBatchDelete(true);
  };

  const confirmBatchDeleteRows = () => {
    const rows = transactions.filter((t) => selectedRows.has(t.id));
    stageUndo(rows);
    rows.forEach((r) => onDeleteTransaction(r.id));
    setSelectedRows(new Set());
    setConfirmBatchDelete(false);
    setNotice({ message: `${rows.length} transaction row(s) deleted.`, tone: 'success' });
  };

  // Import Spreadsheet File
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const targetFile = e.target.files[0];
      const targetAccId = selectedAccountId !== 'all' ? selectedAccountId : accounts[0]?.id || '';
      if (!targetAccId) {
        setNotice({ message: 'Select or create a bank account before importing.', tone: 'info' });
        e.target.value = '';
        return;
      }

      const result = await parseExcelOrCsvFile(targetFile, targetAccId);
      if (result.success && result.transactions.length > 0) {
        result.transactions.forEach((t) => onAddTransaction(t));
        setNotice({ message: `${result.transactions.length} transactions imported (duplicates skipped).`, tone: 'success' });
      } else {
        setNotice({ message: `Import failed: ${result.errorMessage || 'Unknown format'}`, tone: 'error' });
      }
      e.target.value = '';
    }
  };

  // Selection helpers
  const toggleSelectAll = () => {
    if (selectedRows.size === paginatedTransactions.length) {
      setSelectedRows(new Set());
    } else {
      setSelectedRows(new Set(paginatedTransactions.map((t) => t.id)));
    }
  };

  const toggleRow = (id: string) => {
    const next = new Set(selectedRows);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedRows(next);
  };

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  const renderEditableCell = (
    txn: Transaction,
    field: keyof Transaction,
    content: React.ReactNode,
    inputType = 'text',
    inputClass = ''
  ) => {
    if (editingCell?.txnId === txn.id && editingCell.field === field) {
      return (
        <input
          type={inputType}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={() => handleSaveEdit(txn)}
          onKeyDown={(e) => handleKeyDown(e, txn)}
          autoFocus
          className={`cell-input w-full ${inputClass}`}
        />
      );
    }
    return (
      <div
        onDoubleClick={() => handleStartEdit(txn, field)}
        className="cell-editable"
        title="Double-click to edit (Enter to save, Esc to cancel)"
      >
        {content}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5 animate-fade-in relative">
      {notice && <InAppToast message={notice.message} tone={notice.tone} onClose={() => setNotice(null)} />}
      {confirmBatchDelete && (
        <InAppConfirm
          title="Delete selected rows?"
          message={`You are about to delete ${selectedRows.size} transaction row(s). You can undo right after.`}
          confirmLabel="Delete Rows"
          onConfirm={confirmBatchDeleteRows}
          onCancel={() => setConfirmBatchDelete(false)}
        />
      )}
      {/* Undo Toast Notification */}
      {showUndoToast && lastDeleted && (
        <div className="ledger-undo-toast fixed bottom-6 right-6 z-50 p-4 rounded-2xl glass-elevated border border-[var(--border-accent)] flex items-center gap-3 shadow-2xl animate-scale-in">
          <Trash2 className="h-4 w-4 text-[var(--debit)]" />
          <span className="text-xs text-[var(--text-primary)]">
            Deleted {lastDeleted.length} transaction row{lastDeleted.length === 1 ? '' : 's'}.
          </span>
          <button onClick={handleRestoreDeleted} className="btn-primary ledger-undo-btn">
            <Undo2 className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Header & Actions Toolbar */}
      <div className="ledger-header flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div>
          <h2 className="heading-lg text-[var(--text-primary)] flex items-center gap-2.5">
            <div className="tab-icon-box">
              <Layers />
            </div>
            <span>Interactive Financial Ledger</span>
            <span className="badge badge-neutral ml-1">{filtered.length} total</span>
          </h2>
          <p className="text-[12px] text-[var(--text-muted)] mt-1">
            Double-click any cell to edit inline — press <kbd className="ledger-kbd">Enter</kbd> to save or{' '}
            <kbd className="ledger-kbd">Esc</kbd> to cancel.
          </p>
        </div>

        <div className="ledger-header-actions flex flex-wrap items-center gap-2">
          {/* Insert Row */}
          <button onClick={handleInsertRow} className="btn-secondary">
            <Plus className="h-3.5 w-3.5 text-[var(--accent-indigo)]" />
            <span>Insert Row</span>
          </button>

          {/* Import Excel / CSV */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="btn-secondary"
            title="Import Excel or CSV transactions file"
          >
            <Upload className="h-3.5 w-3.5 text-sky-400" />
            <span>Import</span>
          </button>
          <input type="file" ref={fileInputRef} onChange={handleImportFile} accept=".xlsx,.xls,.csv" className="hidden" />

          {/* Export to Excel */}
          <button
            onClick={() => exportTransactionsToExcel(filtered, selectedAccount)}
            className="btn-secondary is-success"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Excel (.xlsx)</span>
          </button>

          {/* Export to CSV */}
          <button onClick={() => exportTransactionsToCsv(filtered, selectedAccount)} className="btn-secondary">
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>

          {/* Batch Delete */}
          {selectedRows.size > 0 && (
            <button
              onClick={handleBatchDelete}
              className="btn-secondary is-danger"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete ({selectedRows.size})</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter & Toolbar Strip */}
      <div className="ledger-filters flex flex-col rounded-xl surface-1 border border-[var(--border-primary)]">
        {/* Primary row: scope, search, category, column toggle */}
        <div className="ledger-filter-row">
        {/* Account Selector */}
        <div className="ledger-filter-account">
          <Dropdown
            ariaLabel="Filter by account"
            placeholder="All Accounts"
            value={selectedAccountId}
            onChange={(v) => {
              setSelectedAccountId(v);
              setCurrentPage(1);
            }}
            options={[
              { value: 'all', label: 'All Accounts', hint: `${transactions.length} transactions` },
              ...accounts.map((a) => ({
                value: a.id,
                label: a.bankName,
                hint: `${a.accountNumberMask}${a.accountType !== 'savings' ? ' · ' + a.accountType.replace('_', ' ') : ''}`,
              })),
            ]}
          />
        </div>

        {/* Real-time Search */}
        <div className="ledger-search-cell">
          <Search className="input-icon" />
          <input
            type="text"
            placeholder="Search narration, remarks, reference..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="input-field with-icon"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Category Filter */}
        <div className="ledger-filter-category">
          <Dropdown
            ariaLabel="Filter by category"
            placeholder="All Categories"
            value={selectedCategory}
            onChange={(v) => {
              setSelectedCategory(v);
              setCurrentPage(1);
            }}
            options={[
              { value: 'all', label: 'All Categories' },
              ...categories.map((c) => ({ value: c, label: c })),
            ]}
          />
        </div>

        {/* Auto-Sweep Toggle */}
        <button
          onClick={() => setShowSweepColumns(!showSweepColumns)}
          className={`btn-ghost transition-all cursor-pointer ${
            showSweepColumns ? 'is-toggle-active' : 'is-bordered'
          }`}
          title="Toggle Auto-Sweep (Debit, Credit, Balance) Columns"
        >
          {showSweepColumns ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          <span>Auto-Sweep</span>
        </button>
        </div>

        {/* Refinement row: period, custom window, direction, amount, row status */}
        <div className="ledger-refine-row">
          <div className="ledger-filter-group">
            <span className="ledger-filter-label">
              <CalendarRange />
              Period
            </span>
            <div className="ledger-pill-group" role="group" aria-label="Date period">
              {DATE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={datePreset === p.id}
                  onClick={() => {
                    setDatePreset(p.id);
                    setCustomStart('');
                    setCustomEnd('');
                    setCurrentPage(1);
                  }}
                  className={`ledger-pill ${datePreset === p.id ? 'is-active' : ''}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Custom window — typing here switches the preset to its own state */}
          <div className={`ledger-range-group ${datePreset === 'custom' ? 'is-active' : ''}`}>
            <input
              type="date"
              aria-label="From date"
              value={customStart}
              max={customEnd || undefined}
              onChange={(e) => {
                setCustomStart(e.target.value);
                setDatePreset('custom');
                setCurrentPage(1);
              }}
              className="ledger-date-input"
            />
            <span className="ledger-range-dash" aria-hidden="true">
              →
            </span>
            <input
              type="date"
              aria-label="To date"
              value={customEnd}
              min={customStart || undefined}
              onChange={(e) => {
                setCustomEnd(e.target.value);
                setDatePreset('custom');
                setCurrentPage(1);
              }}
              className="ledger-date-input"
            />
          </div>

          <div className="ledger-filter-group">
            <span className="ledger-filter-label">Flow</span>
            <div className="ledger-pill-group" role="group" aria-label="Money flow direction">
              {FLOW_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={flow === f.id}
                  onClick={() => {
                    setFlow(f.id);
                    setCurrentPage(1);
                  }}
                  className={`ledger-pill ${flow === f.id ? 'is-active' : ''}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ledger-filter-group">
            <span className="ledger-filter-label">Amount</span>
            <div className="ledger-amount-group">
              <input
                inputMode="decimal"
                aria-label="Minimum amount"
                placeholder="Min"
                value={amountMin}
                onChange={(e) => {
                  setAmountMin(e.target.value.replace(/[^0-9.]/g, ''));
                  setCurrentPage(1);
                }}
                className="ledger-amount-input"
              />
              <span className="ledger-range-dash" aria-hidden="true">
                –
              </span>
              <input
                inputMode="decimal"
                aria-label="Maximum amount"
                placeholder="Max"
                value={amountMax}
                onChange={(e) => {
                  setAmountMax(e.target.value.replace(/[^0-9.]/g, ''));
                  setCurrentPage(1);
                }}
                className="ledger-amount-input"
              />
            </div>
          </div>

          <div className="ledger-filter-group">
            <span className="ledger-filter-label">Rows</span>
            <div className="ledger-flag-cell">
              <Dropdown
                ariaLabel="Filter by row status"
                value={rowFlag}
                align="right"
                onChange={(v) => {
                  setRowFlag(v as RowFlag);
                  setCurrentPage(1);
                }}
                options={[
                  { value: 'all', label: 'All rows' },
                  { value: 'missing_remarks', label: 'Missing remarks', hint: pluralRows(flagCounts.missing_remarks) },
                  { value: 'sweep', label: 'Auto-sweep movement', hint: pluralRows(flagCounts.sweep) },
                  { value: 'uncategorised', label: 'Uncategorised', hint: pluralRows(flagCounts.uncategorised) },
                ]}
              />
            </div>
          </div>

          <span className="ledger-refine-spacer" />

          <button
            type="button"
            onClick={resetFilters}
            disabled={activeFilterCount === 0}
            className={`ledger-reset-btn ${activeFilterCount > 0 ? 'is-active' : ''}`}
            title="Clear every filter and search term"
          >
            <RotateCcw />
            <span>Reset</span>
            {activeFilterCount > 0 && <span className="ledger-reset-count">{activeFilterCount}</span>}
          </button>
        </div>

        {/* Active constraints — visible and removable one by one */}
        {activeFilterCount > 0 && (
          <div className="ledger-active-filters">
            <span className="ledger-active-count">
              {filtered.length} of {transactions.length} rows
            </span>
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                className="ledger-chip"
                title={`Remove filter: ${chip.label}`}
              >
                <span>{chip.label}</span>
                <X />
              </button>
            ))}
            <button type="button" onClick={resetFilters} className="ledger-chip ledger-chip--clear">
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Spreadsheet Table */}
      <div className="ledger-table-shell rounded-2xl surface-1 overflow-hidden border border-[var(--border-primary)] shadow-2xl">
        <div className="overflow-x-auto max-h-[660px]">
          <table className="ledger-table">
            <thead>
              <tr>
                <th className="w-10 text-center">
                  <input
                    type="checkbox"
                    checked={paginatedTransactions.length > 0 && selectedRows.size === paginatedTransactions.length}
                    onChange={toggleSelectAll}
                    className="rounded border-[var(--border-secondary)] bg-[var(--bg-surface-0)] accent-[var(--accent-indigo)] cursor-pointer"
                  />
                </th>
                <th className="cursor-pointer hover:text-[var(--text-primary)]" onClick={() => toggleSort('txnDate')}>
                  <div className="flex items-center gap-1">
                    <span>Date</span>
                    <ArrowUpDown className="h-3 w-3 opacity-50" />
                  </div>
                </th>
                <th className="min-w-[240px]">Transaction Narration</th>
                <th>Category</th>
                <th className="min-w-[180px]">
                  <div className="flex items-center gap-1 text-[var(--accent-indigo)]">
                    <Edit2 className="h-3 w-3" />
                    <span>Remarks</span>
                  </div>
                </th>
                <th className="text-right text-[var(--debit)] min-w-[110px]">Debit (−)</th>
                <th className="text-right text-[var(--credit)] min-w-[110px]">Credit (+)</th>
                <th
                  className="text-right min-w-[120px] cursor-pointer hover:text-[var(--text-primary)]"
                  onClick={() => toggleSort('balance')}
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Balance</span>
                    <ArrowUpDown className="h-3 w-3 opacity-50" />
                  </div>
                </th>

                {showSweepColumns && (
                  <>
                    <th className="text-right text-amber-400/80 bg-[var(--sweep-bg)] border-l border-[var(--border-primary)] min-w-[100px]">
                      Sweep Debit
                    </th>
                    <th className="text-right text-amber-400/80 bg-[var(--sweep-bg)] min-w-[100px]">Sweep Credit</th>
                    <th className="text-right text-amber-400 bg-[var(--sweep-bg)] border-r border-[var(--border-primary)] min-w-[110px]">
                      Sweep Balance
                    </th>
                  </>
                )}

                <th className="w-12 text-center" />
              </tr>
            </thead>

            <tbody>
              {paginatedTransactions.length === 0 ? (
                <tr>
                  <td colSpan={showSweepColumns ? 12 : 9} className="text-center py-16">
                    <div className="flex flex-col items-center gap-3 text-[var(--text-muted)]">
                      <FileSpreadsheet className="h-8 w-8 opacity-30" />
                      <p className="text-[13px] font-medium text-[var(--text-secondary)]">
                        {transactions.length === 0 ? 'No transactions yet' : 'No transactions match your filters'}
                      </p>
                      {transactions.length === 0 ? (
                        <div className="flex items-center gap-4">
                          <button onClick={onOpenUpload} className="text-[12px] text-[var(--accent-indigo)] underline cursor-pointer">
                            Upload a statement PDF
                          </button>
                          <button onClick={handleInsertRow} className="text-[12px] text-[var(--accent-indigo)] underline cursor-pointer">
                            Insert a manual row
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={resetFilters}
                          className="text-[12px] text-[var(--accent-indigo)] underline cursor-pointer"
                        >
                          Clear all filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedTransactions.map((txn) => {
                  const isSelected = selectedRows.has(txn.id);
                  const isDebit = (txn.debit || 0) > 0;
                  const isCredit = (txn.credit || 0) > 0;

                  return (
                    <tr key={txn.id} className={isSelected ? 'row-selected' : ''}>
                      {/* Checkbox */}
                      <td className="text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRow(txn.id)}
                          className="rounded border-[var(--border-secondary)] bg-[var(--bg-surface-0)] accent-[var(--accent-indigo)] cursor-pointer"
                        />
                      </td>

                      {/* Date */}
                      <td className="mono-num text-[var(--text-secondary)] whitespace-nowrap font-medium">
                        {renderEditableCell(txn, 'txnDate', <span>{formatDate(txn.txnDate)}</span>, 'date', 'mono')}
                      </td>

                      {/* Narration */}
                      <td>
                        {renderEditableCell(
                          txn,
                          'description',
                          <div className="flex flex-col">
                            <span className="text-[var(--text-primary)] font-medium truncate max-w-[320px]">{txn.description}</span>
                            {txn.referenceNo && (
                              <span className="text-[10px] mono-num text-[var(--text-muted)]">Ref: {txn.referenceNo}</span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Category */}
                      <td>
                        {renderEditableCell(
                          txn,
                          'category',
                          <span className={`badge ${categoryBadgeClass(txn.category)}`}>{txn.category || 'General'}</span>
                        )}
                      </td>

                      {/* Remarks */}
                      <td>
                        {editingCell?.txnId === txn.id && editingCell.field === 'remarks' ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => handleSaveEdit(txn)}
                              onKeyDown={(e) => handleKeyDown(e, txn)}
                              placeholder="Add memo..."
                              autoFocus
                              className="cell-input w-full"
                            />
                            <button onClick={() => handleSaveEdit(txn)} className="p-1 text-[var(--credit)] cursor-pointer">
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div
                            onDoubleClick={() => handleStartEdit(txn, 'remarks')}
                            className="cell-editable group flex items-center justify-between"
                          >
                            <span
                              className={
                                txn.remarks
                                  ? 'text-[var(--accent-indigo)] italic text-[12px]'
                                  : 'text-[var(--text-muted)] italic text-[12px]'
                              }
                            >
                              {txn.remarks || '+ Add remarks...'}
                            </span>
                            <Edit2 className="h-3 w-3 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        )}
                      </td>

                      {/* Debit */}
                      <td className="text-right mono-num font-semibold text-[var(--debit)] whitespace-nowrap">
                        {renderEditableCell(
                          txn,
                          'debit',
                          <span>{isDebit ? formatCurrency(txn.debit, user.currencySymbol) : '—'}</span>,
                          'number',
                          'mono text-right w-24'
                        )}
                      </td>

                      {/* Credit */}
                      <td className="text-right mono-num font-semibold text-[var(--credit)] whitespace-nowrap">
                        {renderEditableCell(
                          txn,
                          'credit',
                          <span>{isCredit ? formatCurrency(txn.credit, user.currencySymbol) : '—'}</span>,
                          'number',
                          'mono text-right w-24'
                        )}
                      </td>

                      {/* Running Balance */}
                      <td className="text-right mono-num font-bold text-[var(--text-primary)] whitespace-nowrap">
                        {renderEditableCell(
                          txn,
                          'balance',
                          <span>{formatCurrency(txn.balance, user.currencySymbol)}</span>,
                          'number',
                          'mono text-right w-28'
                        )}
                      </td>

                      {/* Auto-Sweep Columns */}
                      {showSweepColumns && (
                        <>
                          <td className="text-right mono-num text-amber-400/80 bg-[rgba(251,191,36,0.02)] border-l border-[var(--border-primary)] whitespace-nowrap">
                            {renderEditableCell(
                              txn,
                              'sweepDebit',
                              <span>{txn.sweepDebit ? formatCurrency(txn.sweepDebit, user.currencySymbol) : '—'}</span>,
                              'number',
                              'mono text-right w-24'
                            )}
                          </td>
                          <td className="text-right mono-num text-amber-300/80 bg-[rgba(251,191,36,0.02)] whitespace-nowrap">
                            {renderEditableCell(
                              txn,
                              'sweepCredit',
                              <span>{txn.sweepCredit ? formatCurrency(txn.sweepCredit, user.currencySymbol) : '—'}</span>,
                              'number',
                              'mono text-right w-24'
                            )}
                          </td>
                          <td className="text-right mono-num font-semibold text-amber-300 bg-[rgba(251,191,36,0.02)] border-r border-[var(--border-primary)] whitespace-nowrap">
                            {renderEditableCell(
                              txn,
                              'sweepBalance',
                              <span>{txn.sweepBalance ? formatCurrency(txn.sweepBalance, user.currencySymbol) : '—'}</span>,
                              'number',
                              'mono text-right w-28'
                            )}
                          </td>
                        </>
                      )}

                      {/* Actions */}
                      <td className="text-center">
                        <button
                          onClick={() => handleDeleteWithUndo(txn.id)}
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--debit)] hover:bg-[var(--debit-bg)] transition-colors cursor-pointer"
                          title="Delete transaction row"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer with Pagination Controls and Totals */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 border-t border-[var(--border-primary)] bg-[var(--bg-surface-0)]">
          {/* Left: Totals */}
          <div className="flex items-center gap-4 text-[12px] text-[var(--text-muted)]">
            <span>
              Showing <strong className="text-[var(--text-primary)]">{filtered.length}</strong> transactions
            </span>
            <span className="text-[var(--border-secondary)]">·</span>
            <span className="text-[var(--credit)] font-semibold mono-num">
              In: +{formatCurrency(filtered.reduce((s, t) => s + (t.credit || 0), 0), user.currencySymbol)}
            </span>
            <span className="text-[var(--border-secondary)]">·</span>
            <span className="text-[var(--debit)] font-semibold mono-num">
              Out: −{formatCurrency(filtered.reduce((s, t) => s + (t.debit || 0), 0), user.currencySymbol)}
            </span>
          </div>

          {/* Right: Pagination */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <span>Rows per page:</span>
              <div className="w-[86px]">
                <Dropdown
                  ariaLabel="Rows per page"
                  value={String(pageSize)}
                  onChange={(v) => {
                    setPageSize(Number(v));
                    setCurrentPage(1);
                  }}
                  align="right"
                  options={[
                    { value: '15', label: '15' },
                    { value: '25', label: '25' },
                    { value: '50', label: '50' },
                    { value: '100', label: '100' },
                    { value: '9999', label: 'All' },
                  ]}
                />
              </div>
            </div>

            {pageSize < 9999 && totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={safeCurrentPage === 1}
                  className="btn-ghost p-1 disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs text-[var(--text-secondary)] px-2">
                  {safeCurrentPage} / {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  disabled={safeCurrentPage === totalPages}
                  className="btn-ghost p-1 disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
