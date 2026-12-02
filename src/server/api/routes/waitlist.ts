import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { json } from '../validate';
import { waitlistInput } from '../../validation';
import { rateLimit } from '../../security/ratelimit';
import { subscribe, unsubscribe } from '../../services/waitlist';
import { turnstileEnabled, verifyTurnstile } from '../../security/turnstile';

/** Identical response for new / existing / honeypot submissions (no enumeration, no bot feedback). */
const ACCEPTED = { ok: true, message: 'If this address can receive email, it will be notified when donations open.' };

export const waitlistRoutes = new Hono<AppEnv>()
  .post('/', json(waitlistInput), async (c) => {
    const { ctx, ipHash, clientIp } = c.var;
    const rl = await rateLimit(ctx.redis, 'waitlist', ipHash ?? 'anon', 5, 3600);
    if (!rl.ok) {
      c.header('Retry-After', String(rl.retryAfter));
      return c.json({ error: 'RATE_LIMITED' }, 429);
    }
    const body = c.req.valid('json');
    if (body.website) return c.json(ACCEPTED, 202); // honeypot tripped — silently drop
    if (turnstileEnabled(ctx.env) && !(await verifyTurnstile(ctx.env.TURNSTILE_SECRET_KEY!, body.turnstileToken, clientIp, ctx.fetch))) {
      return c.json({ error: 'CHALLENGE_FAILED' }, 400);
    }
    const perEmail = await rateLimit(ctx.redis, 'waitlist-email', body.email, 3, 86400);
    if (!perEmail.ok) return c.json(ACCEPTED, 202);
    await subscribe(ctx, { email: body.email, locale: body.locale, interests: body.interests });
    return c.json(ACCEPTED, 202);
  })
  .post('/unsubscribe', async (c) => {
    const token = c.req.query('token') ?? '';
    const rl = await rateLimit(c.var.ctx.redis, 'unsub', c.var.ipHash ?? 'anon', 20, 3600);
    if (!rl.ok) return c.json({ error: 'RATE_LIMITED' }, 429);
    await unsubscribe(c.var.ctx, token);
    return c.json({ ok: true });
  });
