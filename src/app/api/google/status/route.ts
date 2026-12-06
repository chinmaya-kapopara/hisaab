import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { GOOGLE_SCOPES, isGoogleConfigured, resolveGoogleRedirectUri } from '@/lib/google';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Sign in to check the Google connection.' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('google_connections')
    .select('google_email,scopes,status,error_msg,connected_at,last_checked_at')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    configured: isGoogleConfigured(),
    redirectUri: resolveGoogleRedirectUri(request),
    connected: Boolean(data),
    connection: data ?? null,
    requiredScopes: GOOGLE_SCOPES,
  });
}
