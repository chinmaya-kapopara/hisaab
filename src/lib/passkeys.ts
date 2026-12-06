/** True when the browser exposes the WebAuthn credential APIs. */
export function passkeysSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    Boolean(navigator.credentials)
  );
}

export function readablePasskeyError(error: unknown): string {
  const record = error as { message?: string; code?: string; error_code?: string; name?: string } | null;
  const code = String(record?.code || record?.error_code || record?.name || '');
  const message = String(record?.message || '');
  const haystack = `${code} ${message}`;

  if (/passkey_disabled/i.test(haystack)) {
    return 'Passkey sign-in is not enabled for this Supabase project yet. Enable it under Authentication → Passkeys in the Supabase dashboard.';
  }
  if (/webauthn_challenge_expired/i.test(haystack)) {
    return 'The passkey prompt timed out. Try again and approve it on your device.';
  }
  if (/webauthn_credential_not_found/i.test(haystack)) {
    return 'No passkey is registered for that account on this device. Sign in with your password, then add a passkey from your account menu.';
  }
  if (/webauthn_credential_exists/i.test(haystack)) {
    return 'This device already has a passkey for your account.';
  }
  if (/too_many_passkeys/i.test(haystack)) {
    return 'You have reached the passkey limit for this account. Remove one before adding another.';
  }
  if (/NotAllowedError|ERROR_CEREMONY_ABORTED|cancelled|canceled|abort/i.test(haystack)) {
    return 'The passkey prompt was cancelled or timed out. Try again when you are ready.';
  }
  if (/SecurityError|secure context|relying party|rp id/i.test(haystack)) {
    return 'Passkeys need HTTPS or localhost. Open the app at http://localhost and make sure the Supabase relying party matches that origin.';
  }
  if (/not supported|PublicKeyCredential|webauthn.*support/i.test(haystack)) {
    return 'This browser or device does not support passkeys. Try Safari, Chrome, or Edge with Face ID, Touch ID, Windows Hello, or a security key.';
  }
  if (/email_not_confirmed|email not confirmed/i.test(haystack)) {
    return 'Confirm your email address before using a passkey.';
  }

  return message || 'Passkey authentication failed. Please try again.';
}
