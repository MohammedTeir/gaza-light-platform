/**
 * "Notify me when donations open" waitlist.
 * - Peppered email hash for dedupe; responses never reveal whether an email
 *   already exists (prevents enumeration).
 * - Explicit, versioned consent is stored with a timestamp.
 * - Unsubscribe via a high-entropy token; only its hash is stored.
 */
import { eq } from 'drizzle-orm';
import { waitlistSubscribers } from '../db/schema';
import { newId, pepperedHash, randomToken } from '../security/hash';
import type { AppContext } from '../context';

export const CONSENT_VERSION = '2026-12-01';

export async function subscribe(ctx: AppContext, input: { email: string; locale: 'en' | 'ar'; interests: string[] }) {
  const emailHash = await pepperedHash(ctx.env.HASH_PEPPER, `email:${input.email}`);
  const token = randomToken(24);
  const tokenHash = await pepperedHash(ctx.env.HASH_PEPPER, `unsub:${token}`);
  const nowIso = new Date().toISOString();
  const existing = await ctx.db.select().from(waitlistSubscribers).where(eq(waitlistSubscribers.emailHash, emailHash)).limit(1);
  if (existing[0]) {
    // Re-subscribe (fresh consent + rotated token) without disclosing prior state.
    await ctx.db
      .update(waitlistSubscribers)
      .set({ status: 'subscribed', locale: input.locale, interests: JSON.stringify(input.interests), consentVersion: CONSENT_VERSION, consentedAt: nowIso, unsubscribeTokenHash: tokenHash, unsubscribedAt: null })
      .where(eq(waitlistSubscribers.id, existing[0].id));
    return { token, created: false };
  }
  await ctx.db.insert(waitlistSubscribers).values({
    id: newId('wl'),
    email: input.email,
    emailHash,
    locale: input.locale,
    interests: JSON.stringify(input.interests),
    consentVersion: CONSENT_VERSION,
    consentedAt: nowIso,
    unsubscribeTokenHash: tokenHash,
  });
  return { token, created: true };
}

export async function unsubscribe(ctx: AppContext, token: string): Promise<boolean> {
  if (!/^[0-9a-f]{48}$/.test(token)) return false;
  const tokenHash = await pepperedHash(ctx.env.HASH_PEPPER, `unsub:${token}`);
  const res = await ctx.db
    .update(waitlistSubscribers)
    .set({ status: 'unsubscribed', unsubscribedAt: new Date().toISOString() })
    .where(eq(waitlistSubscribers.unsubscribeTokenHash, tokenHash))
    .returning({ id: waitlistSubscribers.id });
  return res.length > 0;
}

/** RFC 4180 CSV with formula-injection protection for spreadsheet exports. */
export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n';
}
