import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { decryptSecret } from '@/lib/crypto';
import {
  DRIVE_SCOPE,
  GMAIL_SCOPE,
  clientForRefreshToken,
  describeGoogleError,
  hasGoogleScope,
  listDriveStatementPdfs,
  listGmailStatementPdfs,
} from '@/lib/google';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const source = new URL(request.url).searchParams.get('source');
  if (source !== 'gmail' && source !== 'drive') {
    return NextResponse.json({ error: 'source must be gmail or drive' }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign in to read Google files.' }, { status: 401 });
  }

  const { data: connection, error } = await supabase
    .from('google_connections')
    .select('refresh_token_ciphertext, scopes')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!connection) {
    return NextResponse.json({ error: 'Connect Google before listing files.' }, { status: 404 });
  }

  const requiredScope = source === 'gmail' ? GMAIL_SCOPE : DRIVE_SCOPE;
  const scopes = (connection.scopes ?? []) as string[];
  if (!hasGoogleScope(scopes, requiredScope)) {
    return NextResponse.json(
      { error: `Google was connected without ${source} access. Disconnect and connect again.` },
      { status: 403 }
    );
  }

  const refreshToken = decryptSecret(connection.refresh_token_ciphertext);
  if (!refreshToken) {
    return NextResponse.json({ error: 'The saved Google credential could not be read. Reconnect Google.' }, { status: 500 });
  }

  try {
    const client = clientForRefreshToken(refreshToken);
    const items = source === 'gmail' ? await listGmailStatementPdfs(client, 8) : await listDriveStatementPdfs(client, 8);

    await supabase
      .from('google_connections')
      .update({ status: 'connected', error_msg: null, last_checked_at: new Date().toISOString() })
      .eq('user_id', user.id);

    return NextResponse.json({ source, items, checkedAt: new Date().toISOString() });
  } catch (error) {
    const message = describeGoogleError(error);
    await supabase
      .from('google_connections')
      .update({ status: 'error', error_msg: message, last_checked_at: new Date().toISOString() })
      .eq('user_id', user.id);

    return NextResponse.json({ error: message }, { status: 502 });
  }
}
