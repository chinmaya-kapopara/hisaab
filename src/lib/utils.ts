import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Safe currency arithmetic - avoids IEEE 754 floating point errors (e.g. 0.1 + 0.2 = 0.30000000000000004)
 */
export function roundToTwo(num: number | null | undefined): number {
  if (num === null || num === undefined || isNaN(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Robust currency formatter supporting Indian numbering (Lakhs/Crores) for INR
 * and international standard (Millions/Billions) for USD, EUR, GBP, etc.
 */
export function formatCurrency(amount: number | null | undefined, symbol = '₹'): string {
  if (amount === null || amount === undefined || isNaN(amount)) return '-';
  
  const isNegative = amount < 0;
  const abs = Math.abs(roundToTwo(amount));
  
  const locale = symbol === '₹' ? 'en-IN' : 'en-US';

  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);

  return `${isNegative ? '-' : ''}${symbol} ${formatted}`;
}

/**
 * Universal date parser that handles any bank format:
 * '2026-08-23', '23/08/2026', '23-08-2026', '23.08.2026', '23-Aug-2026', 'Aug 23, 2026'
 */
export function normalizeToIsoDate(rawDate: string): string {
  if (!rawDate) return new Date().toISOString().split('T')[0];
  const cleaned = rawDate.trim();

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return cleaned;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmyMatch = cleaned.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  // Native parse fallback
  const parsed = new Date(cleaned);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return new Date().toISOString().split('T')[0];
}

/**
 * Format ISO date string into target user preference
 */
export function formatDate(dateStr: string, format = 'DD/MM/YYYY'): string {
  if (!dateStr) return '-';
  try {
    const iso = normalizeToIsoDate(dateStr);
    const parts = iso.split('-');
    if (parts.length === 3) {
      const [year, month, day] = parts;
      if (format === 'DD/MM/YYYY') return `${day}/${month}/${year}`;
      if (format === 'MM/DD/YYYY') return `${month}/${day}/${year}`;
      return `${year}-${month}-${day}`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).substring(2, 9)}_${Date.now().toString(36)}`;
}

export function maskAccountNumber(acc: string): string {
  if (!acc) return 'XXXX';
  const clean = acc.replace(/\s+/g, '');
  if (clean.length <= 4) return `XXXX-${clean}`;
  return `XXXX-XXXX-${clean.slice(-4)}`;
}

/**
 * Clean & escape string to prevent CSV injection / formula execution vulnerabilities
 */
export function sanitizeCsvField(val: unknown): string {
  if (val === null || val === undefined) return '""';
  let str = String(val);
  // Prevent Excel formula injection (=, +, -, @)
  if (/^[=\+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}
