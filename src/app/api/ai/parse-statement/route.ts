import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { decryptSecret } from '@/lib/crypto';
import { unlockPdfInMemory } from '@/lib/pdf-decrypt';
import { parsePdfWithOpenRouter } from '@/lib/openrouter';
import { generateTxnHash } from '@/lib/txn-utils';
import { normalizeToIsoDate, roundToTwo } from '@/lib/utils';
import type { BankAccountRow } from '@/lib/supabase/rows';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_FILE_BYTES = 20 * 1024 * 1024;

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to parse a statement.' }, { status: 401 });

  let statementId: string | null = null;
  const emailLabel = 'Manual Statement Upload';

  try {
    const form = await request.formData();
    const file = form.get('file');
    const accountId = String(form.get('accountId') || '');
    const suppliedPassword = String(form.get('password') || '');

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'Attach a PDF statement to parse.' }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'Statement files must be 20 MB or smaller.' }, { status: 413 });
    }
    if (!accountId) {
      return NextResponse.json({ error: 'Choose the bank account this statement belongs to.' }, { status: 400 });
    }

    const { data: accountData, error: accountError } = await supabase
      .from('bank_accounts')
      .select('*')
      .eq('id', accountId)
      .maybeSingle();

    if (accountError) {
      return NextResponse.json({ error: accountError.message }, { status: 400 });
    }
    if (!accountData) {
      return NextResponse.json({ error: 'Account not found or you do not have access to it.' }, { status: 404 });
    }
    const account = accountData as BankAccountRow;

    // OpenRouter is configured on the server only; no model or key reaches the browser.
    const apiKey = process.env.OPENROUTER_API_KEY?.trim() || '';
    const model = process.env.OPENROUTER_MODEL?.trim() || 'deepseek/deepseek-v4.1-flash-1017';

    if (!apiKey) {
      return NextResponse.json({ error: 'Statement parsing is not configured on this server.' }, { status: 503 });
    }

    const { data: statement, error: statementError } = await supabase
      .from('bank_statements')
      .insert({
        bank_account_id: account.id,
        file_name: file.name || 'statement.pdf',
        file_size: file.size,
        parse_status: 'processing',
        model_used: model,
      })
      .select('id')
      .single();

    if (statementError || !statement) {
      return NextResponse.json(
        { error: `Could not start the import: ${statementError?.message || 'unknown error'}` },
        { status: 403 }
      );
    }
    statementId = statement.id;

    const arrayBuffer = await file.arrayBuffer();

    // The stored password never leaves the server; a password typed in the modal takes priority.
    const storedPassword = decryptSecret(account.pdf_password_ciphertext);
    const unlock = await unlockPdfInMemory(arrayBuffer, [suppliedPassword, storedPassword || '']);

    if (!unlock.success || !unlock.unlockedPdfBase64) {
      await supabase
        .from('bank_statements')
        .update({ parse_status: 'failed', error_message: unlock.errorMessage || 'Could not unlock the PDF.' })
        .eq('id', statementId);

      await supabase.from('sync_logs').insert({
        user_id: user.id,
        email_address: emailLabel,
        status: 'error',
        statements_found: 1,
        transactions_extracted: 0,
        message: unlock.errorMessage || 'The statement password could not be verified.',
      });

      return NextResponse.json({ error: unlock.errorMessage || 'Could not unlock the PDF.' }, { status: 400 });
    }

    const parsed = await parsePdfWithOpenRouter({
      apiKey,
      model,
      pdfBase64: unlock.unlockedPdfBase64,
      bankNameHint: account.bank_name,
      autoSweepHint: account.auto_sweep_enabled,
    });

    if (!parsed.success) {
      const message = parsed.errorMessage || 'The AI model could not parse this statement.';
      await supabase
        .from('bank_statements')
        .update({ parse_status: 'failed', error_message: message })
        .eq('id', statementId);

      await supabase.from('sync_logs').insert({
        user_id: user.id,
        email_address: emailLabel,
        status: 'error',
        statements_found: 1,
        transactions_extracted: 0,
        message,
      });

      return NextResponse.json({ error: message }, { status: 400 });
    }

    // Archive the statement in the private bucket; folder ownership is enforced by storage RLS.
    const storagePath = `${user.id}/${account.id}/${statement.id}.pdf`;
    const { error: uploadError } = await supabase.storage
      .from('statements')
      .upload(storagePath, Buffer.from(arrayBuffer), { contentType: 'application/pdf', upsert: true });

    const rows = parsed.transactions.map((txn, index) => {
      const date = normalizeToIsoDate(txn.txnDate || '');
      const debit = txn.debit != null && Number(txn.debit) > 0 ? roundToTwo(Number(txn.debit)) : null;
      const credit = txn.credit != null && Number(txn.credit) > 0 ? roundToTwo(Number(txn.credit)) : null;
      const balance = roundToTwo(txn.balance ?? 0);
      const description = txn.description?.trim() || 'Transaction';
      const referenceNo = txn.referenceNo?.trim() || null;

      return {
        txnDate: date,
        description,
        remarks: txn.remarks || '',
        category: txn.category || 'General',
        debit,
        credit,
        balance,
        sweepDebit: txn.sweepDebit != null ? roundToTwo(Number(txn.sweepDebit)) : null,
        sweepCredit: txn.sweepCredit != null ? roundToTwo(Number(txn.sweepCredit)) : null,
        sweepBalance: txn.sweepBalance != null ? roundToTwo(Number(txn.sweepBalance)) : null,
        referenceNo,
        isManual: false,
        txnHash:
          txn.txnHash ||
          generateTxnHash(account.id, date, debit ?? credit ?? 0, balance, description, referenceNo, index),
      };
    });

    const { data: inserted, error: ingestError } = await supabase.rpc('ingest_transactions', {
      p_account: account.id,
      p_statement: statementId,
      p_rows: rows,
    });

    if (ingestError) {
      await supabase
        .from('bank_statements')
        .update({ parse_status: 'failed', error_message: ingestError.message })
        .eq('id', statementId);

      return NextResponse.json({ error: `Parsed the statement but could not save rows: ${ingestError.message}` }, { status: 500 });
    }

    const addedCount = Number(inserted ?? 0);
    const duplicateCount = Math.max(0, rows.length - addedCount);

    await supabase
      .from('bank_statements')
      .update({
        parse_status: 'completed',
        storage_path: uploadError ? null : storagePath,
        transaction_count: addedCount,
        period_start: parsed.statementPeriod?.from || null,
        period_end: parsed.statementPeriod?.to || null,
        error_message: uploadError ? `Archive upload failed: ${uploadError.message}` : null,
      })
      .eq('id', statementId);

    if (typeof parsed.closingBalance === 'number' && Number.isFinite(parsed.closingBalance)) {
      await supabase.rpc('set_account_balance', {
        p_account: account.id,
        p_balance: parsed.closingBalance,
      });
    }

    const message = `Parsed ${file.name}: ${addedCount} new transaction${addedCount === 1 ? '' : 's'} added (${duplicateCount} duplicate${duplicateCount === 1 ? '' : 's'} skipped).`;

    await supabase.from('sync_logs').insert({
      user_id: user.id,
      email_address: emailLabel,
      status: 'success',
      statements_found: 1,
      transactions_extracted: addedCount,
      message,
    });

    return NextResponse.json({
      success: true,
      bankAccountId: account.id,
      statementId,
      addedCount,
      duplicateCount,
      closingBalance: parsed.closingBalance,
      message,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error while parsing the statement.';

    if (statementId) {
      await supabase.from('bank_statements').update({ parse_status: 'failed', error_message: message }).eq('id', statementId);
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
