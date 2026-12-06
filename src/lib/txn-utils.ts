import { Transaction } from './types';
import { roundToTwo, generateId } from './utils';

export { roundToTwo as roundToTwoSafe };

/**
 * Deterministic transaction hash used for dedupe on import/upload.
 * Kept separate from deduplication.ts so bulk writers share one implementation.
 */
export function generateTxnHash(
  bankAccountId: string,
  date: string,
  amount: number,
  balance: number,
  description: string,
  referenceNo?: string | null,
  indexInBatch = 0
): string {
  const normDate = (date || '').split('T')[0];
  const normAmount = roundToTwo(amount).toFixed(2);
  const normBalance = roundToTwo(balance).toFixed(2);
  const normDesc = (description || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
  const normRef = (referenceNo || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  const raw = `${bankAccountId}|${normDate}|${normAmount}|${normBalance}|${normDesc}|${normRef}|${indexInBatch}`;

  // Deterministic 32-bit integer DJB2 hash
  let hash = 5381;
  for (let i = 0; i < raw.length; i++) {
    hash = ((hash << 5) + hash) + raw.charCodeAt(i);
    hash = hash & hash;
  }
  return `tx_${Math.abs(hash).toString(16)}_${Date.parse(normDate) || 0}`;
}

/**
 * Pure merge of incoming transactions into an existing list, skipping duplicates by hash.
 * Safe to run inside a state updater (no external side effects beyond the returned value).
 */
export function mergeUniqueTxns(
  prev: Transaction[],
  incoming: Partial<Transaction>[],
  fallbackAccountId: string
): { next: Transaction[]; added: Transaction[] } {
  const seenHashes = new Set(prev.map((t) => t.txnHash));
  const added: Transaction[] = [];

  incoming.forEach((inc, idx) => {
    const date = (inc.txnDate || new Date().toISOString().split('T')[0]).split('T')[0];
    const debit =
      inc.debit !== null && inc.debit !== undefined && Number(inc.debit) > 0 ? roundToTwo(inc.debit) : null;
    const credit =
      inc.credit !== null && inc.credit !== undefined && Number(inc.credit) > 0 ? roundToTwo(inc.credit) : null;
    const balance = roundToTwo(inc.balance ?? 0);
    const description = inc.description?.trim() || 'Transaction';
    const referenceNo = inc.referenceNo?.trim() || null;
    const hash =
      inc.txnHash ||
      generateTxnHash(inc.bankAccountId || fallbackAccountId, date, debit ?? credit ?? 0, balance, description, referenceNo, idx);

    if (seenHashes.has(hash)) return;
    seenHashes.add(hash);

    added.push({
      id: inc.id || generateId('tx'),
      bankAccountId: inc.bankAccountId || fallbackAccountId,
      statementId: inc.statementId || null,
      txnDate: date,
      description,
      remarks: inc.remarks || '',
      category: inc.category || 'General',
      debit,
      credit,
      balance,
      sweepDebit: inc.sweepDebit !== null && inc.sweepDebit !== undefined ? roundToTwo(inc.sweepDebit) : null,
      sweepCredit: inc.sweepCredit !== null && inc.sweepCredit !== undefined ? roundToTwo(inc.sweepCredit) : null,
      sweepBalance: inc.sweepBalance !== null && inc.sweepBalance !== undefined ? roundToTwo(inc.sweepBalance) : null,
      referenceNo,
      txnHash: hash,
      isManual: inc.isManual ?? true,
      isVerified: true,
      createdAt: inc.createdAt || new Date().toISOString(),
    });
  });

  if (added.length === 0) return { next: prev, added };
  return { next: [...added, ...prev], added };
}
