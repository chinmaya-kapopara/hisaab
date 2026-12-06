import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { decryptSecret } from '@/lib/crypto';

export const runtime = 'nodejs';

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Sign in to disconnect Google.' }, { status: 401 });
  }

  const { data } = await supabase
    .from('google_connections')
    .select('refresh_token_ciphertext')
    .eq('user_id', user.id)
    .maybeSingle();

  const refreshToken = decryptSecret(data?.refresh_token_ciphertext);
  if (refreshToken) {
    // Best effort: revoke the grant so it disappears from the Google account too.
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refreshToken }).toString(),
    }).catch(() => undefined);
  }

  const { error } = await supabase.from('google_connections').delete().eq('user_id', user.id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
