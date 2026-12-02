/**
 * Cloudflare Turnstile (bot challenge) for the public waitlist.
 * Enforced only when BOTH the public site key (wrangler [vars]) and the secret
 * are configured — the widget renders under exactly the same condition, so a
 * half-configured deployment can never reject every legitimate signup.
 */
export function turnstileEnabled(env: Pick<CloudflareEnv, 'TURNSTILE_SITE_KEY' | 'TURNSTILE_SECRET_KEY'>): boolean {
  return !!env.TURNSTILE_SITE_KEY && !!env.TURNSTILE_SECRET_KEY;
}

export async function verifyTurnstile(secret: string, token: string | undefined, ip: string | null, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  const body = new FormData();
  body.set('secret', secret);
  body.set('response', token);
  if (ip) body.set('remoteip', ip);
  try {
    const res = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    if (!res.ok) return false;
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch {
    return false;
  }
}
