import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { verifyStripeSignature } from '../../services/stripe';
import { applyStripeEvent } from '../../services/donations';
import { writeAudit } from '../../services/audit';

export const webhookRoutes = new Hono<AppEnv>().post('/stripe', async (c) => {
  const secret = c.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return c.json({ error: 'NOT_CONFIGURED' }, 503);
  const payload = await c.req.text();
  if (payload.length > 512_000) return c.json({ error: 'TOO_LARGE' }, 413);
  if (!(await verifyStripeSignature(payload, c.req.header('stripe-signature') ?? null, secret))) {
    return c.json({ error: 'BAD_SIGNATURE' }, 400);
  }
  const event = JSON.parse(payload);
  const handled = await applyStripeEvent(c.var.ctx, event);
  if (handled) await writeAudit(c.var.ctx, null, `stripe.${event.type}`, 'donation_intents', event.data?.object?.id ?? null, { eventId: event.id });
  return c.json({ received: true });
});
