import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  GOOGLE_REDIRECT_COOKIE,
  GOOGLE_STATE_COOKIE,
  buildGoogleConsentUrl,
  isGoogleConfigured,
  resolveGoogleRedirectUri,
} from '@/lib/google';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const failure = (reason: string) =>
    NextResponse.redirect(new URL(`/?google=error&reason=${encodeURIComponent(reason)}`, request.url));

  if (!user) return failure('sign_in_required');
  if (!isGoogleConfigured()) return failure('not_configured');

  const redirectUri = resolveGoogleRedirectUri(request);
  const state = crypto.randomBytes(24).toString('hex');
  const consentUrl = buildGoogleConsentUrl(state, redirectUri);

  const response = NextResponse.redirect(consentUrl);
  const options = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: new URL(request.url).protocol === 'https:',
    path: '/api/google',
    maxAge: 600,
  };
  response.cookies.set(GOOGLE_STATE_COOKIE, state, options);
  response.cookies.set(GOOGLE_REDIRECT_COOKIE, redirectUri, options);

  return response;
}
