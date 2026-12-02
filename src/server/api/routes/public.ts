import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { getPublicStatus } from '../../services/status';
import { listFieldUpdates, listPillars, listProjects, listReports } from '../../services/content';
import { listPublicNetworks } from '../../services/donations';

const edgeCache = (seconds: number) => `public, max-age=${Math.min(seconds, 60)}, s-maxage=${seconds}, stale-while-revalidate=${seconds}`;

export const publicRoutes = new Hono<AppEnv>()
  .get('/status', async (c) => {
    const s = await getPublicStatus(c.var.ctx);
    if (!s) return c.json({ error: 'STATUS_UNAVAILABLE' }, 503);
    c.header('Cache-Control', edgeCache(60));
    return c.json(s);
  })
  .get('/pillars', async (c) => {
    c.header('Cache-Control', edgeCache(300));
    return c.json(await listPillars(c.var.ctx));
  })
  .get('/projects', async (c) => {
    const pillar = c.req.query('pillar');
    const all = await listProjects(c.var.ctx);
    c.header('Cache-Control', edgeCache(120));
    return c.json(pillar ? all.filter((p) => p.pillarSlug === pillar) : all);
  })
  .get('/projects/:slug', async (c) => {
    const p = (await listProjects(c.var.ctx)).find((x) => x.slug === c.req.param('slug'));
    return p ? c.json(p) : c.json({ error: 'NOT_FOUND' }, 404);
  })
  .get('/updates', async (c) => {
    c.header('Cache-Control', edgeCache(120));
    return c.json(await listFieldUpdates(c.var.ctx));
  })
  .get('/reports', async (c) => {
    c.header('Cache-Control', edgeCache(300));
    return c.json(await listReports(c.var.ctx));
  })
  .get('/networks', async (c) => {
    const s = await getPublicStatus(c.var.ctx);
    return c.json(await listPublicNetworks(c.var.ctx, !!s?.donations.open));
  });
