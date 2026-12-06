import type {
  BankAccount,
  GmailConnection,
  Household,
  HouseholdMember,
  SyncLog,
  Transaction,
  UserProfile,
} from '@/lib/types';
import type {
  BankAccountRow,
  GmailConnectionRow,
  HouseholdMemberRow,
  HouseholdWithMembersRow,
  ProfileRow,
  SyncLogRow,
  TransactionRow,
} from './rows';

function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function mapProfile(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    name: row.name || row.email.split('@')[0] || 'User',
    email: row.email,
    avatarUrl: row.avatar_url ?? undefined,
    baseCurrency: row.base_currency,
    currencySymbol: row.currency_symbol,
    dateFormat: row.date_format,
    activeHouseholdId: row.active_household_id ?? undefined,
  };
}

function firstProfile(row: HouseholdMemberRow) {
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return profile ?? null;
}

export function mapHousehold(row: HouseholdWithMembersRow): Household {
  const members: HouseholdMember[] = (row.household_members ?? [])
    .map((member) => {
      const profile = firstProfile(member);
      return {
        id: member.id,
        householdId: member.household_id,
        userId: member.user_id,
        name: profile?.name || profile?.email?.split('@')[0] || 'Member',
        email: profile?.email || '',
        avatarUrl: profile?.avatar_url ?? undefined,
        role: member.role,
        joinedAt: member.joined_at,
      } satisfies HouseholdMember;
    })
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));

  return {
    id: row.id,
    name: row.name,
    createdBy: row.created_by,
    createdAt: row.created_at,
    members,
  };
}

export function mapAccount(row: BankAccountRow): BankAccount {
  return {
    id: row.id,
    ownerId: row.owner_id,
    householdId: row.household_id,
    bankName: row.bank_name,
    accountNumberMask: row.account_number_mask,
    accountType: row.account_type,
    ifscCode: row.ifsc_code ?? '',
    isCreditCard: row.is_credit_card,
    autoSweepEnabled: row.auto_sweep_enabled,
    hasPdfPassword: Boolean(row.pdf_password_ciphertext),
    isShared: row.is_shared,
    currentBalance: num(row.current_balance) ?? 0,
    sweepBalance: num(row.sweep_balance) ?? 0,
    color: row.color,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    bankAccountId: row.bank_account_id,
    statementId: row.statement_id,
    txnDate: row.txn_date,
    description: row.description,
    remarks: row.remarks ?? '',
    category: row.category,
    debit: num(row.debit),
    credit: num(row.credit),
    balance: num(row.balance) ?? 0,
    sweepDebit: num(row.sweep_debit),
    sweepCredit: num(row.sweep_credit),
    sweepBalance: num(row.sweep_balance),
    referenceNo: row.reference_no,
    txnHash: row.txn_hash,
    isManual: row.is_manual,
    isVerified: row.is_verified,
    createdAt: row.created_at,
  };
}

export function mapConnection(row: GmailConnectionRow): GmailConnection {
  return {
    id: row.id,
    userId: row.user_id,
    emailAddress: row.email_address,
    provider: row.provider,
    status: row.status,
    lastSyncedAt: row.last_synced_at ?? undefined,
    errorMsg: row.error_msg ?? undefined,
    discoveredAccountsCount: row.discovered_accounts_count,
    autoSyncDaily: row.auto_sync_daily,
    createdAt: row.created_at,
  };
}

export function mapSyncLog(row: SyncLogRow): SyncLog {
  return {
    id: row.id,
    timestamp: row.created_at,
    emailAddress: row.email_address,
    status: row.status,
    statementsFound: row.statements_found,
    transactionsExtracted: row.transactions_extracted,
    message: row.message,
  };
}
