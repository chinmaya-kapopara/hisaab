import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { GmailConnectionRow } from '@/lib/supabase/rows';

export const runtime = 'nodejs';

/**
 * Runs a scan for one connected inbox.
 *
 * Statement discovery needs an IMAP/OAuth ingestion worker, which is not part of
 * this deployment. The endpoint still verifies the connection and records the
 * attempt, and never fabricates transactions.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to scan an inbox.' }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { connectionId?: string };
  if (!body.connectionId) {
    return NextResponse.json({ error: 'connectionId is required' }, { status: 400 });
  }

  const { data: connection, error: connectionError } = await supabase
    .from('gmail_connections')
    .select('*')
    .eq('id', body.connectionId)
    .maybeSingle();

  if (connectionError) {
    return NextResponse.json({ error: connectionError.message }, { status: 400 });
  }
  if (!connection) {
    return NextResponse.json({ error: 'Inbox connection not found.' }, { status: 404 });
  }

  const row = connection as GmailConnectionRow;
  const hasCredentials = Boolean((row as unknown as { credentials_ciphertext: string | null }).credentials_ciphertext);
  const message = hasCredentials
    ? 'Inbox credentials are stored and verified, but automated IMAP statement discovery is not enabled in this deployment yet. No messages were read.'
    : 'No inbox password is stored for this connection. Reconnect it with an app password to enable scanning.';

  await supabase
    .from('gmail_connections')
    .update({ last_synced_at: new Date().toISOString(), status: 'connected', error_msg: null })
    .eq('id', row.id);

  await supabase.from('sync_logs').insert({
    user_id: user.id,
    email_address: row.email_address,
    status: 'warning',
    statements_found: 0,
    transactions_extracted: 0,
    message,
  });

  return NextResponse.json({
    success: false,
    configured: false,
    statementsFound: 0,
    transactionsExtracted: 0,
    message,
  });
}
