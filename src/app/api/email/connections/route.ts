import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { encryptSecret } from '@/lib/crypto';
import { mapConnection } from '@/lib/supabase/mappers';
import type { GmailConnectionRow } from '@/lib/supabase/rows';

export const runtime = 'nodejs';

const schema = z.object({
  emailAddress: z.string().trim().email().max(200),
  provider: z.enum(['google_oauth', 'gmail_app_password', 'imap']),
  appPassword: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to connect an inbox.' }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid connection' }, { status: 400 });
  }
  const input = parsed.data;

  const { data, error } = await supabase
    .from('gmail_connections')
    .upsert(
      {
        user_id: user.id,
        email_address: input.emailAddress.toLowerCase(),
        provider: input.provider,
        status: 'connected',
        auto_sync_daily: true,
        error_msg: null,
        credentials_ciphertext: input.appPassword?.trim()
          ? encryptSecret(input.appPassword.trim())
          : undefined,
      },
      { onConflict: 'user_id,email_address' }
    )
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: `Could not connect the inbox: ${error.message}` }, { status: 400 });
  }

  return NextResponse.json({ connection: mapConnection(data as GmailConnectionRow) }, { status: 201 });
}
