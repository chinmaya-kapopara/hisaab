import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { encryptSecret } from '@/lib/crypto';
import {
  GOOGLE_REDIRECT_COOKIE,
  GOOGLE_SCOPES,
  GOOGLE_STATE_COOKIE,
  createGoogleOAuthClient,
  fetchGoogleAccountEmail,
  describeGoogleError,
  resolveGoogleRedirectUri,
} from '@/lib/google';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const cookieStore = await cookies();
  const savedState = cookieStore.get(GOOGLE_STATE_COOKIE)?.value;
  const redirectUri = cookieStore.get(GOOGLE_REDIRECT_COOKIE)?.value || resolveGoogleRedirectUri(request);

  const finish = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url));
    for (const name of [GOOGLE_STATE_COOKIE, GOOGLE_REDIRECT_COOKIE]) {
      response.cookies.set(name, '', { path: '/api/google', maxAge: 0 });
    }
    return response;
  };

  const denied = url.searchParams.get('error');
  if (denied) {
    return finish(`/?google=error&reason=${encodeURIComponent(denied === 'access_denied' ? 'cancelled' : denied)}`);
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code) return finish('/?google=error&reason=missing_code');
  if (!state || !savedState || state !== savedState) {
    return finish('/?google=error&reason=state_mismatch');
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return finish('/?google=error&reason=sign_in_required');

  try {
    const client = createGoogleOAuthClient(redirectUri);
    const { tokens } = await client.getToken(code);

    if (!tokens.refresh_token) {
      return finish('/?google=error&reason=no_refresh_token');
    }

    client.setCredentials(tokens);
    const googleEmail = (await fetchGoogleAccountEmail(client)) || user.email || 'Google account';
    const scopes = tokens.scope ? tokens.scope.split(' ') : GOOGLE_SCOPES;

    const { error } = await supabase.from('google_connections').upsert(
      {
        user_id: user.id,
        google_email: googleEmail,
        scopes,
        refresh_token_ciphertext: encryptSecret(tokens.refresh_token),
        status: 'connected',
        error_msg: null,
        connected_at: new Date().toISOString(),
        last_checked_at: null,
      },
      { onConflict: 'user_id' }
    );

    if (error) {
      return finish(`/?google=error&reason=${encodeURIComponent(error.message)}`);
    }

    return finish('/?google=connected');
  } catch (error) {
    return finish(`/?google=error&reason=${encodeURIComponent(describeGoogleError(error))}`);
  }
}
