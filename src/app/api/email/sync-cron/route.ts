import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import type { GmailConnectionRow } from '@/lib/supabase/rows';

export const runtime = 'nodejs';

/**
 * Nightly cron endpoint (Vercel Cron / GitHub Actions).
 * Protect it by setting CRON_SECRET and sending `Authorization: Bearer <secret>`.
 *
 * Statement discovery itself needs an IMAP/OAuth worker; this job refreshes the
 * connection bookkeeping and records an audit entry per inbox.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
  }

  const supabase = createSupabaseAdminClient();
  const { data: connections, error } = await supabase
    .from('gmail_connections')
    .select('*')
    .eq('auto_sync_daily', true)
    .eq('status', 'connected');

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  const now = new Date().toISOString();
  const rows = (connections ?? []) as GmailConnectionRow[];

  for (const connection of rows) {
    await supabase.from('gmail_connections').update({ last_synced_at: now }).eq('id', connection.id);
    await supabase.from('sync_logs').insert({
      user_id: connection.user_id,
      email_address: connection.email_address,
      status: 'warning',
      statements_found: 0,
      transactions_extracted: 0,
      message: 'Scheduled sync ran, but automated IMAP statement discovery is not enabled in this deployment.',
    });
  }

  return NextResponse.json({
    success: true,
    job: 'hisaab_daily_email_sync',
    status: 'completed',
    timestamp: now,
    inboxesProcessed: rows.length,
    newStatementsFound: 0,
    newTransactionsIngested: 0,
  });
}
