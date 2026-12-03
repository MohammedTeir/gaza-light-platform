/**
 * Hono application served at /api/* by the same Cloudflare Worker as the pages (OpenNext).
 * Request flow: Worker → KV (L1) / Upstash Redis (L2) / D1 (Drizzle).
 */
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { createContext, type ContextOverrides } from '../context';
import { ipHash } from '../security/hash';
import { configProblems, warnOnce } from '../security/config-check';
import { isProduction } from '../context';
import { DonationError } from '../services/donations';
import type { AppEnv } from './types';
import { publicRoutes } from './routes/public';
import { mediaRoutes } from './routes/media';
import { staticVideoRoutes } from './routes/static-video';
import { waitlistRoutes } from './routes/waitlist';
import { donationRoutes } from './routes/donations';
import { webhookRoutes } from './routes/webhooks';
import { adminRoutes } from './routes/admin';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createApp(overrides: ContextOverrides = {}) {
  const app = new Hono<AppEnv>().basePath('/api');

  app.use('*', async (c, next) => {
    c.set('ctx', createContext(c.env, overrides));
    const ip = c.req.header('cf-connecting-ip') ?? null;
    c.set('clientIp', ip);
    c.set('ipHash', c.env.HASH_PEPPER ? await ipHash(c.env.HASH_PEPPER, ip ?? 'unknown') : null);
    c.set('session', null);
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('X-Frame-Options', 'DENY');
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
  });

  // CSRF defence-in-depth: browsers always send Origin on unsafe cross-site requests.
  app.use('*', async (c, next) => {
    // Exempt: signed webhooks, and RFC 8058 one-click unsubscribe (mailbox providers send no Origin;
    // the high-entropy token in the URL is the credential and the action is harmless).
    if (UNSAFE.has(c.req.method) && !c.req.path.startsWith('/api/webhooks/') && c.req.path !== '/api/waitlist/unsubscribe') {
      const origin = c.req.header('origin');
      const allowed = new URL(c.env.SITE_URL).origin;
      // Host is set by the browser (not scriptable), so same-host requests are same-origin
      // even behind proxies that rewrite the request URL (e.g. wrangler dev).
      let sameHost = false;
      try {
        sameHost = !!origin && new URL(origin).host === (c.req.header('host') ?? new URL(c.req.url).host);
      } catch {
        sameHost = false;
      }
      if (!origin || (origin !== allowed && !sameHost)) {
        return c.json({ error: 'BAD_ORIGIN' }, 403);
      }
    }
    await next();
  });

  // Secrets guard: in production, features that depend on HASH_PEPPER / MFA_ENCRYPTION_KEY
  // refuse to run with missing or example values. Names of problems only — never values.
  app.use('*', async (c, next) => {
    const p = c.req.path;
    const guarded = p.startsWith('/api/admin/') || p.startsWith('/api/waitlist');
    if (guarded && isProduction(c.env)) {
      const problems = configProblems(c.env);
      if (problems.length) {
        warnOnce(problems);
        return c.json({ error: 'INSECURE_CONFIG', problems }, 503);
      }
    }
    await next();
  });

  app.get('/health', (c) => {
    const problems = configProblems(c.env);
    warnOnce(problems);
    return c.json({ ok: true, service: 'gaza-light-api', secretsConfigured: problems.length === 0 });
  });
  app.route('/public', publicRoutes);
  app.route('/media', mediaRoutes);
  app.route('/video', staticVideoRoutes);
  app.route('/waitlist', waitlistRoutes);
  app.route('/donations', donationRoutes);
  app.route('/webhooks', webhookRoutes);
  app.route('/admin', adminRoutes);

  app.notFound((c) => c.json({ error: 'NOT_FOUND' }, 404));
  app.onError((err, c) => {
    if (err instanceof ZodError) return c.json({ error: 'VALIDATION', issues: err.issues.map((i) => ({ path: i.path.join('.'), code: i.code, message: i.message })) }, 400);
    if (err instanceof DonationError) return c.json({ error: err.code, message: err.message }, err.httpStatus);
    if (err instanceof HTTPException) return c.json({ error: err.message || 'HTTP_ERROR' }, err.status);
    console.error('[api] unhandled', err);
    return c.json({ error: 'INTERNAL' }, 500);
  });
  return app;
}

export type ApiApp = ReturnType<typeof createApp>;
