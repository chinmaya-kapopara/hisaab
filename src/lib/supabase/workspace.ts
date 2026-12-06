'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AccountType,
  BankAccount,
  GmailConnection,
  Household,
  HouseholdRole,
  Transaction,
  UserProfile,
} from '@/lib/types';
import { generateTxnHash } from '@/lib/txn-utils';
import { roundToTwo } from '@/lib/utils';
import {
  mapAccount,
  mapConnection,
  mapHousehold,
  mapProfile,
  mapSyncLog,
  mapTransaction,
} from '@/lib/supabase/mappers';
import type {
  BankAccountRow,
  GmailConnectionRow,
  HouseholdWithMembersRow,
  ProfileRow,
  SyncLogRow,
  TransactionRow,
} from '@/lib/supabase/rows';

export interface Workspace {
  user: UserProfile;
  households: Household[];
  accounts: BankAccount[];
  transactions: Transaction[];
  connections: GmailConnection[];
  syncLogs: ReturnType<typeof mapSyncLog>[];
}

const WORKSPACE_TX_LIMIT = 5000;

function fail(context: string, error: { message: string } | null): never {
  throw new Error(error?.message ? `${context}: ${error.message}` : context);
}

async function requestJson<T>(url: string, body: unknown, method: 'POST' | 'PATCH' = 'POST'): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>;
  if (!response.ok || data.error) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data as T;
}

/**
 * Load every record the signed-in user can see. Access is enforced by RLS, so
 * this intentionally does not filter by household in the browser.
 */
export async function loadWorkspace(supabase: SupabaseClient): Promise<Workspace | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  let profileRow: ProfileRow | null = null;
  for (let attempt = 0; attempt < 4 && !profileRow; attempt += 1) {
    // Only display fields: OpenRouter (and other server-only) settings must never
    // be shipped to the browser.
    const { data, error } = await supabase
      .from('profiles')
      .select('id,name,email,avatar_url,base_currency,currency_symbol,date_format,active_household_id,created_at,updated_at')
      .eq('id', user.id)
      .maybeSingle();
    if (error) fail('Could not load your profile', error);
    profileRow = data as ProfileRow | null;
    if (!profileRow) await new Promise((resolve) => setTimeout(resolve, 350));
  }
  if (!profileRow) {
    throw new Error('Your profile is still being created. Refresh the page in a moment.');
  }

  const [householdsRes, accountsRes, transactionsRes, connectionsRes, logsRes] = await Promise.all([
    supabase
      .from('households')
      .select(
        'id,name,created_by,created_at,household_members(id,household_id,user_id,role,joined_at,profiles(name,email,avatar_url))'
      )
      .order('created_at', { ascending: true }),
    supabase.from('bank_accounts').select('*').order('created_at', { ascending: true }),
    supabase
      .from('transactions')
      .select('*')
      .order('txn_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(WORKSPACE_TX_LIMIT),
    supabase.from('gmail_connections').select('*').order('created_at', { ascending: true }),
    supabase.from('sync_logs').select('*').order('created_at', { ascending: false }).limit(50),
  ]);

  if (householdsRes.error) fail('Could not load households', householdsRes.error);
  if (accountsRes.error) fail('Could not load bank accounts', accountsRes.error);
  if (transactionsRes.error) fail('Could not load transactions', transactionsRes.error);
  if (connectionsRes.error) fail('Could not load inbox connections', connectionsRes.error);
  if (logsRes.error) fail('Could not load sync activity', logsRes.error);

  return {
    user: mapProfile(profileRow),
    households: ((householdsRes.data ?? []) as HouseholdWithMembersRow[]).map(mapHousehold),
    accounts: ((accountsRes.data ?? []) as BankAccountRow[]).map(mapAccount),
    transactions: ((transactionsRes.data ?? []) as TransactionRow[]).map(mapTransaction),
    connections: ((connectionsRes.data ?? []) as GmailConnectionRow[]).map(mapConnection),
    syncLogs: ((logsRes.data ?? []) as SyncLogRow[]).map(mapSyncLog),
  };
}

export interface ProfilePatch {
  name?: string;
  baseCurrency?: string;
  currencySymbol?: string;
  dateFormat?: string;
  activeHouseholdId?: string | null;
}

export async function updateProfile(supabase: SupabaseClient, patch: ProfilePatch): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('You are signed out.');

  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.baseCurrency !== undefined) row.base_currency = patch.baseCurrency;
  if (patch.currencySymbol !== undefined) row.currency_symbol = patch.currencySymbol;
  if (patch.dateFormat !== undefined) row.date_format = patch.dateFormat;
  if (patch.activeHouseholdId !== undefined) row.active_household_id = patch.activeHouseholdId;

  if (Object.keys(row).length === 0) return;

  const { error } = await supabase.from('profiles').update(row).eq('id', user.id);
  if (error) fail('Could not save your profile', error);
}

export interface AccountPayload {
  bankName: string;
  accountNumberMask: string;
  accountType: AccountType;
  ifscCode?: string;
  isCreditCard: boolean;
  autoSweepEnabled: boolean;
  isShared: boolean;
  currentBalance: number;
  sweepBalance?: number;
  color?: string;
  pdfPassword?: string;
  householdId?: string | null;
}

export async function createAccount(payload: AccountPayload): Promise<BankAccount> {
  const data = await requestJson<{ account: BankAccountRow }>('/api/accounts', payload);
  return mapAccount(data.account);
}

export async function updateAccount(id: string, payload: Partial<AccountPayload>): Promise<BankAccount> {
  const data = await requestJson<{ account: BankAccountRow }>('/api/accounts', { id, ...payload }, 'PATCH');
  return mapAccount(data.account);
}

export async function deleteAccount(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('bank_accounts').delete().eq('id', id);
  if (error) fail('Could not delete the account', error);
}

export async function createTransaction(
  supabase: SupabaseClient,
  input: Partial<Transaction>
): Promise<Transaction> {
  const date = (input.txnDate || new Date().toISOString().split('T')[0]).split('T')[0];
  const debit = input.debit != null && Number(input.debit) > 0 ? roundToTwo(Number(input.debit)) : null;
  const credit = input.credit != null && Number(input.credit) > 0 ? roundToTwo(Number(input.credit)) : null;
  const balance = roundToTwo(input.balance ?? 0);
  const description = input.description?.trim() || 'Transaction';
  const referenceNo = input.referenceNo?.trim() || null;
  const accountId = input.bankAccountId;
  if (!accountId) throw new Error('Choose a bank account for this transaction.');

  const txnHash =
    input.txnHash || generateTxnHash(accountId, date, debit ?? credit ?? 0, balance, description, referenceNo, 0);

  const { data, error } = await supabase
    .from('transactions')
    .insert({
      bank_account_id: accountId,
      statement_id: input.statementId ?? null,
      txn_date: date,
      description,
      remarks: input.remarks ?? '',
      category: input.category || 'General',
      debit,
      credit,
      balance,
      sweep_debit: input.sweepDebit != null ? roundToTwo(Number(input.sweepDebit)) : null,
      sweep_credit: input.sweepCredit != null ? roundToTwo(Number(input.sweepCredit)) : null,
      sweep_balance: input.sweepBalance != null ? roundToTwo(Number(input.sweepBalance)) : null,
      reference_no: referenceNo,
      txn_hash: txnHash,
      is_manual: input.isManual ?? true,
      is_verified: true,
    })
    .select('*')
    .single();

  if (error) fail('Could not save the transaction', error);
  return mapTransaction(data as TransactionRow);
}

export async function updateTransaction(supabase: SupabaseClient, txn: Transaction): Promise<void> {
  const { error } = await supabase
    .from('transactions')
    .update({
      txn_date: txn.txnDate,
      description: txn.description,
      remarks: txn.remarks,
      category: txn.category,
      debit: txn.debit,
      credit: txn.credit,
      balance: txn.balance,
      sweep_debit: txn.sweepDebit,
      sweep_credit: txn.sweepCredit,
      sweep_balance: txn.sweepBalance,
      reference_no: txn.referenceNo ?? null,
    })
    .eq('id', txn.id);

  if (error) fail('Could not update the transaction', error);
}

export async function deleteTransaction(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('transactions').delete().eq('id', id);
  if (error) fail('Could not delete the transaction', error);
}

export async function createHousehold(supabase: SupabaseClient, name: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_household', { p_name: name });
  if (error) fail('Could not create the household', error);
  const row = Array.isArray(data) ? data[0] : data;
  return (row as { id: string }).id;
}

export async function inviteMember(
  supabase: SupabaseClient,
  householdId: string,
  email: string,
  role: HouseholdRole
): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('You are signed out.');

  const { data, error } = await supabase
    .from('household_invites')
    .insert({
      household_id: householdId,
      email: email.trim().toLowerCase(),
      role,
      created_by: user.id,
    })
    .select('code')
    .single();

  if (error) fail('Could not create the invitation', error);
  return (data as { code: string }).code;
}

export async function acceptInvite(supabase: SupabaseClient, code: string): Promise<string> {
  const { data, error } = await supabase.rpc('accept_household_invite', { p_code: code });
  if (error) fail(error.message || 'Could not accept the invitation', error);
  return data as string;
}

export async function removeMember(supabase: SupabaseClient, memberId: string): Promise<void> {
  const { error } = await supabase.from('household_members').delete().eq('id', memberId);
  if (error) fail('Could not remove the member', error);
}

export async function addConnection(
  supabase: SupabaseClient,
  input: Partial<GmailConnection> & { appPassword?: string }
): Promise<GmailConnection> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('You are signed out.');

  const data = await requestJson<{ connection: GmailConnectionRow }>('/api/email/connections', {
    emailAddress: input.emailAddress,
    provider: input.provider ?? 'gmail_app_password',
    appPassword: input.appPassword,
  });
  return mapConnection(data.connection);
}

export async function deleteConnection(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('gmail_connections').delete().eq('id', id);
  if (error) fail('Could not disconnect the inbox', error);
}

export async function logSync(
  supabase: SupabaseClient,
  log: {
    emailAddress: string;
    status: 'success' | 'warning' | 'error';
    statementsFound: number;
    transactionsExtracted: number;
    message: string;
  }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { error } = await supabase.from('sync_logs').insert({
    user_id: user.id,
    email_address: log.emailAddress,
    status: log.status,
    statements_found: log.statementsFound,
    transactions_extracted: log.transactionsExtracted,
    message: log.message,
  });
  if (error) fail('Could not write the sync log', error);
}
