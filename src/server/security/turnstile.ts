/** Optional Cloudflare Turnstile verification (enabled when TURNSTILE_SECRET_KEY is set). */
export async function verifyTurnstile(secret: string | undefined, token: string | undefined, ip: string | null, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!secret) return true; // not configured ⇒ rely on honeypot + rate limit
  if (!token) return false;
  const body = new FormData();
  body.set('secret', secret);
  body.set('response', token);
  if (ip) body.set('remoteip', ip);
  const res = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  if (!res.ok) return false;
  return ((await res.json()) as { success?: boolean }).success === true;
}
