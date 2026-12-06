export type AccountType = 'savings' | 'current' | 'credit_card' | 'loan' | 'fd' | 'other';

export interface BankAccount {
  id: string;
  ownerId: string;
  householdId?: string | null;
  bankName: string;
  accountNumberMask: string;
  accountType: AccountType;
  ifscCode?: string;
  isCreditCard: boolean;
  autoSweepEnabled: boolean;
  pdfPassword?: string;
  hasPdfPassword?: boolean;
  isShared: boolean;
  currentBalance: number;
  sweepBalance?: number;
  color?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  bankAccountId: string;
  statementId?: string | null;
  txnDate: string; // YYYY-MM-DD
  description: string;
  remarks: string;
  category: string;
  debit: number | null;
  credit: number | null;
  balance: number;
  // Auto-sweep columns
  sweepDebit: number | null;
  sweepCredit: number | null;
  sweepBalance: number | null;
  // Metadata
  referenceNo?: string | null;
  txnHash: string;
  isManual?: boolean;
  isVerified?: boolean;
  createdAt: string;
}

export type HouseholdRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface HouseholdMember {
  id: string;
  householdId: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  role: HouseholdRole;
  joinedAt: string;
}

export interface Household {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
  members: HouseholdMember[];
}

export type EmailProviderType = 'google_oauth' | 'gmail_app_password' | 'imap';

export interface GmailConnection {
  id: string;
  userId: string;
  emailAddress: string;
  provider: EmailProviderType;
  status: 'connected' | 'syncing' | 'error' | 'disconnected';
  lastSyncedAt?: string;
  errorMsg?: string;
  discoveredAccountsCount?: number;
  autoSyncDaily: boolean;
  createdAt: string;
}

export interface StatementFile {
  id: string;
  bankAccountId: string;
  fileName: string;
  fileSize: number;
  uploadDate: string;
  periodStart?: string;
  periodEnd?: string;
  parseStatus: 'pending' | 'processing' | 'completed' | 'failed';
  errorMessage?: string;
  transactionCount?: number;
  modelUsed?: string;
}

export interface StatementProcessResult {
  success: boolean;
  bankAccountId: string;
  statementId?: string;
  addedCount: number;
  duplicateCount: number;
  closingBalance?: number;
  message: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  baseCurrency: string;
  currencySymbol: string;
  dateFormat: string;
  activeHouseholdId?: string;
}

export interface SyncLog {
  id: string;
  timestamp: string;
  emailAddress: string;
  status: 'success' | 'warning' | 'error';
  statementsFound: number;
  transactionsExtracted: number;
  message: string;
}

export interface DiscoveredAccount {
  id: string;
  bankName: string;
  accountNumberMask: string;
  accountType: AccountType;
  ifscCode?: string;
  isCreditCard: boolean;
  sourceEmail: string;
  lastStatementDate: string;
}
