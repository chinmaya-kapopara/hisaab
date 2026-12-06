import * as XLSX from 'xlsx';
import { Transaction, BankAccount } from './types';
import { formatDate, normalizeToIsoDate, roundToTwo, sanitizeCsvField } from './utils';

export function exportTransactionsToExcel(
  transactions: Transaction[],
  account?: BankAccount,
  filename = 'fintrack_transactions.xlsx'
) {
  const isAutoSweep = account ? account.autoSweepEnabled : true;

  const dataRows = transactions.map((t) => {
    const row: Record<string, string | number> = {
      'Date': formatDate(t.txnDate),
      'Transaction Details': t.description,
      'Category': t.category || 'General',
      'Remarks': t.remarks || '',
      'Debit (Withdrawal)': t.debit !== null && t.debit !== undefined ? Number(t.debit) : '',
      'Credit (Deposit)': t.credit !== null && t.credit !== undefined ? Number(t.credit) : '',
      'Balance': t.balance !== null && t.balance !== undefined ? Number(t.balance) : '',
    };

    if (isAutoSweep) {
      row['Sweep Debit'] = t.sweepDebit !== null && t.sweepDebit !== undefined ? Number(t.sweepDebit) : '';
      row['Sweep Credit'] = t.sweepCredit !== null && t.sweepCredit !== undefined ? Number(t.sweepCredit) : '';
      row['Sweep Balance'] = t.sweepBalance !== null && t.sweepBalance !== undefined ? Number(t.sweepBalance) : '';
    }

    return row;
  });

  const worksheet = XLSX.utils.json_to_sheet(dataRows);
  
  worksheet['!cols'] = [
    { wch: 14 },
    { wch: 38 },
    { wch: 16 },
    { wch: 25 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    ...(isAutoSweep
      ? [
          { wch: 16 },
          { wch: 16 },
          { wch: 16 },
        ]
      : []),
  ];

  const workbook = XLSX.utils.book_new();
  const sheetName = account ? account.bankName.replace(/[^a-zA-Z0-9 ]/g, '').slice(0, 25) : 'Ledger';
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  XLSX.writeFile(workbook, filename);
}

export function exportTransactionsToCsv(
  transactions: Transaction[],
  account?: BankAccount,
  filename = 'fintrack_transactions.csv'
) {
  const isAutoSweep = account ? account.autoSweepEnabled : true;

  const headers = [
    'Date',
    'Transaction Details',
    'Category',
    'Remarks',
    'Debit',
    'Credit',
    'Balance',
    ...(isAutoSweep ? ['Sweep Debit', 'Sweep Credit', 'Sweep Balance'] : []),
  ];

  const rows = transactions.map((t) => [
    sanitizeCsvField(t.txnDate),
    sanitizeCsvField(t.description),
    sanitizeCsvField(t.category),
    sanitizeCsvField(t.remarks),
    t.debit !== null && t.debit !== undefined ? t.debit : '',
    t.credit !== null && t.credit !== undefined ? t.credit : '',
    t.balance !== null && t.balance !== undefined ? t.balance : '',
    ...(isAutoSweep
      ? [
          t.sweepDebit !== null && t.sweepDebit !== undefined ? t.sweepDebit : '',
          t.sweepCredit !== null && t.sweepCredit !== undefined ? t.sweepCredit : '',
          t.sweepBalance !== null && t.sweepBalance !== undefined ? t.sweepBalance : '',
        ]
      : []),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Parses uploaded Excel (.xlsx, .xls) or CSV files back into structured Transaction records
 */
export async function parseExcelOrCsvFile(
  file: File,
  bankAccountId: string
): Promise<{ success: boolean; transactions: Partial<Transaction>[]; errorMessage?: string }> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return { success: false, transactions: [], errorMessage: 'Spreadsheet has no sheets.' };
    }

    const worksheet = workbook.Sheets[firstSheetName];
    const rawRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

    if (!rawRows || rawRows.length === 0) {
      return { success: false, transactions: [], errorMessage: 'Spreadsheet is empty.' };
    }

    const transactions: Partial<Transaction>[] = [];

    for (const row of rawRows) {
      // Flexible column mapping
      const dateVal = row['Date'] || row['date'] || row['Txn Date'] || row['Value Date'] || '';
      const descVal = row['Transaction Details'] || row['Description'] || row['Narration'] || row['Particulars'] || row['Details'] || '';
      const categoryVal = row['Category'] || row['category'] || 'General';
      const remarksVal = row['Remarks'] || row['remarks'] || row['Notes'] || '';
      const debitVal = row['Debit (Withdrawal)'] ?? row['Debit'] ?? row['debit'] ?? row['Withdrawal'] ?? row['Dr'] ?? '';
      const creditVal = row['Credit (Deposit)'] || row['Credit'] || row['credit'] || row['Deposit'] || row['Cr'] || '';
      const balanceVal = row['Balance'] || row['balance'] || row['Closing Balance'] || 0;
      const sweepDebitVal = row['Sweep Debit'] || row['sweepDebit'] || '';
      const sweepCreditVal = row['Sweep Credit'] || row['sweepCredit'] || '';
      const sweepBalanceVal = row['Sweep Balance'] || row['sweepBalance'] || '';

      if (!dateVal && !descVal) continue;

      const debit = debitVal !== '' && !isNaN(Number(debitVal)) && Number(debitVal) > 0 ? roundToTwo(Number(debitVal)) : null;
      const credit = creditVal !== '' && !isNaN(Number(creditVal)) && Number(creditVal) > 0 ? roundToTwo(Number(creditVal)) : null;
      const balance = !isNaN(Number(balanceVal)) ? roundToTwo(Number(balanceVal)) : 0;

      transactions.push({
        bankAccountId,
        txnDate: normalizeToIsoDate(String(dateVal)),
        description: String(descVal).trim() || 'Imported Transaction',
        category: String(categoryVal).trim() || 'General',
        remarks: String(remarksVal).trim(),
        debit,
        credit,
        balance,
        sweepDebit: sweepDebitVal !== '' && !isNaN(Number(sweepDebitVal)) ? roundToTwo(Number(sweepDebitVal)) : null,
        sweepCredit: sweepCreditVal !== '' && !isNaN(Number(sweepCreditVal)) ? roundToTwo(Number(sweepCreditVal)) : null,
        sweepBalance: sweepBalanceVal !== '' && !isNaN(Number(sweepBalanceVal)) ? roundToTwo(Number(sweepBalanceVal)) : null,
        isManual: true,
      });
    }

    return { success: true, transactions };
  } catch (error) {
    return { success: false, transactions: [], errorMessage: error instanceof Error ? error.message : 'Failed to parse spreadsheet file.' };
  }
}
