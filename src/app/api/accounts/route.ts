import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { encryptSecret } from '@/lib/crypto';
import { mapAccount } from '@/lib/supabase/mappers';
import type { BankAccountRow } from '@/lib/supabase/rows';

export const runtime = 'nodejs';

const accountFields = {
  bankName: z.string().trim().min(1, 'Bank name is required').max(120),
  accountNumberMask: z.string().trim().min(1, 'Account number is required').max(60),
  accountType: z.enum(['savings', 'current', 'credit_card', 'loan', 'fd', 'other']),
  ifscCode: z.string().trim().max(20).optional().nullable(),
  isCreditCard: z.boolean(),
  autoSweepEnabled: z.boolean(),
  isShared: z.boolean(),
  currentBalance: z.number().finite(),
  sweepBalance: z.number().finite().optional().nullable(),
  color: z.string().trim().max(20).optional(),
  householdId: z.string().trim().min(1).nullable().optional(),
  pdfPassword: z.string().max(200).optional().nullable(),
};

const createSchema = z.object(accountFields);
const updateSchema = z
  .object({ id: z.string().trim().min(1), clearPdfPassword: z.boolean().optional() })
  .merge(z.object(accountFields).partial());

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message || 'Invalid request body';
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to add an account.' }, { status: 401 });

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const input = parsed.data;

  const { data, error } = await supabase
    .from('bank_accounts')
    .insert({
      owner_id: user.id,
      household_id: input.householdId ?? null,
      bank_name: input.bankName,
      account_number_mask: input.accountNumberMask,
      account_type: input.accountType,
      ifsc_code: input.ifscCode || null,
      is_credit_card: input.isCreditCard,
      auto_sweep_enabled: input.autoSweepEnabled,
      is_shared: input.isShared,
      current_balance: input.currentBalance,
      sweep_balance: input.sweepBalance ?? 0,
      color: input.color || '#4F46E5',
      pdf_password_ciphertext: input.pdfPassword?.trim() ? encryptSecret(input.pdfPassword.trim()) : null,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: `Could not save the account: ${error.message}` }, { status: 400 });
  }

  return NextResponse.json({ account: mapAccount(data as BankAccountRow) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to edit an account.' }, { status: 401 });

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const { id, clearPdfPassword, pdfPassword, householdId, ...rest } = parsed.data;

  const update: Record<string, unknown> = {};
  if (rest.bankName !== undefined) update.bank_name = rest.bankName;
  if (rest.accountNumberMask !== undefined) update.account_number_mask = rest.accountNumberMask;
  if (rest.accountType !== undefined) update.account_type = rest.accountType;
  if (rest.ifscCode !== undefined) update.ifsc_code = rest.ifscCode || null;
  if (rest.isCreditCard !== undefined) update.is_credit_card = rest.isCreditCard;
  if (rest.autoSweepEnabled !== undefined) update.auto_sweep_enabled = rest.autoSweepEnabled;
  if (rest.isShared !== undefined) update.is_shared = rest.isShared;
  if (rest.currentBalance !== undefined) update.current_balance = rest.currentBalance;
  if (rest.sweepBalance !== undefined) update.sweep_balance = rest.sweepBalance ?? 0;
  if (rest.color !== undefined) update.color = rest.color;
  if (householdId !== undefined) update.household_id = householdId;

  if (clearPdfPassword) {
    update.pdf_password_ciphertext = null;
  } else if (pdfPassword?.trim()) {
    update.pdf_password_ciphertext = encryptSecret(pdfPassword.trim());
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
  }

  const { data, error } = await supabase.from('bank_accounts').update(update).eq('id', id).select('*').maybeSingle();

  if (error) {
    return NextResponse.json({ error: `Could not update the account: ${error.message}` }, { status: 400 });
  }
  if (!data) {
    return NextResponse.json({ error: 'Account not found or you do not have permission to edit it.' }, { status: 403 });
  }

  return NextResponse.json({ account: mapAccount(data as BankAccountRow) });
}
