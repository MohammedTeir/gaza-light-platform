/**
 * Public media files: GET /api/media/:id/:variant (main | thumb | poster).
 * Visibility is re-checked against D1 on every request (services/media.ts
 * publicAsset), so unpublishing a project or revoking a privacy confirmation
 * takes effect at once; browsers may keep a copy for at most five minutes.
 */
import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { bucket, publicAsset, serveObject, VARIANTS, variantKey, variantMime, type Variant } from '../../services/media';

export const mediaRoutes = new Hono<AppEnv>().get('/:id/:variant', async (c) => {
  const variant = c.req.param('variant') as Variant;
  const b = bucket(c.var.ctx);
  if (!b || !VARIANTS.includes(variant)) return c.json({ error: 'NOT_FOUND' }, 404);
  const a = await publicAsset(c.var.ctx, c.req.param('id'));
  const key = a && variantKey(a, variant);
  if (!a || !key) return c.json({ error: 'NOT_FOUND' }, 404);
  return serveObject(b, key, variantMime(a, variant), c.req.raw, 'public, max-age=300');
});
