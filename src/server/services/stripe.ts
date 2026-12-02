/**
 * Minimal Stripe integration over fetch (edge-safe; the Node SDK is not needed).
 * Card and donor details never touch Gaza Light servers — Stripe Checkout
 * hosts the payment page; we persist only the session id and status.
 */
import { hmacSha256, timingSafeEqual, toHex } from '../security/hash';

export type CheckoutInput = {
  secretKey: string;
  intentId: string;
  amountCents: number;
  currency: string;
  frequency: 'one_time' | 'monthly';
  description: string;
  successUrl: string;
  cancelUrl: string;
  locale: 'en' | 'ar';
  fetchImpl?: typeof fetch;
};

export async function createCheckoutSession(i: CheckoutInput): Promise<{ id: string; url: string }> {
  const p = new URLSearchParams();
  p.set('mode', i.frequency === 'monthly' ? 'subscription' : 'payment');
  p.set('success_url', i.successUrl);
  p.set('cancel_url', i.cancelUrl);
  p.set('client_reference_id', i.intentId);
  p.set('locale', i.locale === 'ar' ? 'auto' : 'en');
  if (i.frequency === 'one_time') p.set('submit_type', 'donate');
  p.set('line_items[0][quantity]', '1');
  p.set('line_items[0][price_data][currency]', i.currency.toLowerCase());
  p.set('line_items[0][price_data][unit_amount]', String(i.amountCents));
  p.set('line_items[0][price_data][product_data][name]', i.description);
  if (i.frequency === 'monthly') {
    p.set('line_items[0][price_data][recurring][interval]', 'month');
    p.set('subscription_data[metadata][intent_id]', i.intentId);
  } else {
    p.set('payment_intent_data[metadata][intent_id]', i.intentId);
  }
  p.set('metadata[intent_id]', i.intentId);

  const res = await (i.fetchImpl ?? fetch)('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${i.secretKey}`,
      'content-type': 'application/x-www-form-urlencoded',
      'idempotency-key': i.intentId,
    },
    body: p.toString(),
  });
  const body = (await res.json()) as { id?: string; url?: string; error?: { message: string } };
  if (!res.ok || !body.id || !body.url) throw new Error(`Stripe: ${body.error?.message ?? res.status}`);
  return { id: body.id, url: body.url };
}

/** Verify a `Stripe-Signature` header (t=…,v1=…) with a 5-minute tolerance. */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.split('=') as [string, string]));
  const t = Number(parts.t);
  const sigs = header
    .split(',')
    .filter((kv) => kv.startsWith('v1='))
    .map((kv) => kv.slice(3));
  if (!t || sigs.length === 0 || Math.abs(nowSec - t) > toleranceSec) return false;
  const expected = toHex(await hmacSha256(secret, `${t}.${payload}`));
  return sigs.some((s) => timingSafeEqual(s, expected));
}
