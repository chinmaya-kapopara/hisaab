import { Transaction } from './types';
import { normalizeToIsoDate, roundToTwo } from './utils';

export function generateTxnHash(
  bankAccountId: string,
  date: string,
  amount: number,
  balance: number,
  description: string,
  referenceNo?: string | null,
  indexInBatch = 0
): string {
  const normDate = normalizeToIsoDate(date);
  const normAmount = roundToTwo(amount).toFixed(2);
  const normBalance = roundToTwo(balance).toFixed(2);
  const normDesc = description.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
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

export function deduplicateTransactions(
  existingTxns: Transaction[],
  incomingTxns: Partial<Transaction>[],
  bankAccountId: string
): { uniqueTxns: Transaction[]; duplicateCount: number } {
  const existingHashSet = new Set(existingTxns.map((t) => t.txnHash));
  const uniqueTxns: Transaction[] = [];
  let duplicateCount = 0;

  incomingTxns.forEach((inc, idx) => {
    const date = normalizeToIsoDate(inc.txnDate || '');
    const debit = inc.debit !== null && inc.debit !== undefined && Number(inc.debit) > 0 ? roundToTwo(Number(inc.debit)) : null;
    const credit = inc.credit !== null && inc.credit !== undefined && Number(inc.credit) > 0 ? roundToTwo(Number(inc.credit)) : null;
    const amount = debit !== null ? debit : (credit !== null ? credit : 0);
    const balance = roundToTwo(Number(inc.balance || 0));
    const desc = inc.description?.trim() || 'Transaction';
    const ref = inc.referenceNo?.trim() || null;

    const hash = inc.txnHash || generateTxnHash(bankAccountId, date, amount, balance, desc, ref, idx);

    if (existingHashSet.has(hash)) {
      duplicateCount++;
    } else {
      existingHashSet.add(hash);
      uniqueTxns.push({
        id: inc.id || `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        bankAccountId,
        statementId: inc.statementId || null,
        txnDate: date,
        description: desc,
        remarks: inc.remarks || '',
        category: inc.category || 'General',
        debit,
        credit,
        balance,
        sweepDebit: inc.sweepDebit !== null && inc.sweepDebit !== undefined ? roundToTwo(Number(inc.sweepDebit)) : null,
        sweepCredit: inc.sweepCredit !== null && inc.sweepCredit !== undefined ? roundToTwo(Number(inc.sweepCredit)) : null,
        sweepBalance: inc.sweepBalance !== null && inc.sweepBalance !== undefined ? roundToTwo(Number(inc.sweepBalance)) : null,
        referenceNo: ref,
        txnHash: hash,
        isManual: inc.isManual || false,
        isVerified: true,
        createdAt: inc.createdAt || new Date().toISOString(),
      });
    }
  });

  return { uniqueTxns, duplicateCount };
}
