import type { AccountType, EmailProviderType, HouseholdRole } from '@/lib/types';

export interface ProfileRow {
  id: string;
  name: string;
  email: string;
  avatar_url: string | null;
  base_currency: string;
  currency_symbol: string;
  date_format: string;
  active_household_id: string | null;
  openrouter_model: string;
  openrouter_instructions: string | null;
  openrouter_api_key_ciphertext: string | null;
  created_at: string;
  updated_at: string;
}

export interface HouseholdRow {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
}

export interface MemberProfileRow {
  name: string | null;
  email: string | null;
  avatar_url: string | null;
}

export interface HouseholdMemberRow {
  id: string;
  household_id: string;
  user_id: string;
  role: HouseholdRole;
  joined_at: string;
  profiles?: MemberProfileRow | MemberProfileRow[] | null;
}

export interface HouseholdWithMembersRow extends HouseholdRow {
  household_members?: HouseholdMemberRow[] | null;
}

export interface BankAccountRow {
  id: string;
  owner_id: string;
  household_id: string | null;
  bank_name: string;
  account_number_mask: string;
  account_type: AccountType;
  ifsc_code: string | null;
  is_credit_card: boolean;
  auto_sweep_enabled: boolean;
  pdf_password_ciphertext: string | null;
  is_shared: boolean;
  current_balance: number | string;
  sweep_balance: number | string | null;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface TransactionRow {
  id: string;
  bank_account_id: string;
  statement_id: string | null;
  txn_date: string;
  description: string;
  remarks: string;
  category: string;
  debit: number | string | null;
  credit: number | string | null;
  balance: number | string;
  sweep_debit: number | string | null;
  sweep_credit: number | string | null;
  sweep_balance: number | string | null;
  reference_no: string | null;
  txn_hash: string;
  is_manual: boolean;
  is_verified: boolean;
  created_at: string;
}

export interface GmailConnectionRow {
  id: string;
  user_id: string;
  email_address: string;
  provider: EmailProviderType;
  status: 'connected' | 'syncing' | 'error' | 'disconnected';
  last_synced_at: string | null;
  error_msg: string | null;
  discovered_accounts_count: number;
  auto_sync_daily: boolean;
  created_at: string;
}

export interface SyncLogRow {
  id: string;
  user_id: string;
  email_address: string;
  status: 'success' | 'warning' | 'error';
  statements_found: number;
  transactions_extracted: number;
  message: string;
  created_at: string;
}
