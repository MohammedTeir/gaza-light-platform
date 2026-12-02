import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { json } from '../validate';
import { cryptoSubmitInput, fiatCheckoutInput } from '../../validation';
import { rateLimit } from '../../security/ratelimit';
import { startFiatCheckout, submitCryptoTransaction } from '../../services/donations';

export const donationRoutes = new Hono<AppEnv>()
  .use('*', async (c, next) => {
    const rl = await rateLimit(c.var.ctx.redis, 'donate', c.var.ipHash ?? 'anon', 20, 3600);
    if (!rl.ok) return c.json({ error: 'RATE_LIMITED' }, 429);
    await next();
  })
  .post('/fiat/checkout', json(fiatCheckoutInput), async (c) => {
    return c.json(await startFiatCheckout(c.var.ctx, c.req.valid('json'), c.var.ipHash), 201);
  })
  .post('/crypto/transactions', json(cryptoSubmitInput), async (c) => {
    const r = await submitCryptoTransaction(c.var.ctx, c.req.valid('json'), c.var.ipHash);
    return c.json(r, r.duplicate ? 200 : 201);
  });
