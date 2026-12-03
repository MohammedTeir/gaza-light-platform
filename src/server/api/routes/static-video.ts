/**
 * Site videos with byte ranges: GET /api/video/:file.
 *
 * Workers Static Assets answers a Range request with 200 and the whole file (no 206, no
 * Accept-Ranges; developers.cloudflare.com/workers/static-assets/billing-and-limitations,
 * "Range requests"), and Safari will not play an MP4 without ranges. So the few videos in
 * public/media are served through here: read once from the ASSETS binding, then sliced.
 * Only files on the list below are served.
 */
import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { parseRange } from '../../services/media';

const FILES: Record<string, string> = { 'order-of-steps.mp4': 'video/mp4', 'lighthouse-1280.mp4': 'video/mp4', 'lighthouse-720.mp4': 'video/mp4' };

export const staticVideoRoutes = new Hono<AppEnv>().get('/:file', async (c) => {
  const file = c.req.param('file');
  const mime = FILES[file];
  const assets = (c.env as { ASSETS?: Fetcher }).ASSETS;
  if (!mime || !assets) return c.json({ error: 'NOT_FOUND' }, 404);
  const src = await assets.fetch(new URL(`/media/${file}`, c.req.url).toString());
  if (!src.ok) return c.json({ error: 'NOT_FOUND' }, 404);
  const bytes = new Uint8Array(await src.arrayBuffer());
  const size = bytes.length;
  const headers: Record<string, string> = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  };
  const r = parseRange(c.req.header('range') ?? null);
  if (!r) return new Response(bytes, { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
  const start = 'suffix' in r ? Math.max(0, size - r.suffix) : r.offset;
  const end = 'suffix' in r ? size - 1 : r.length != null ? Math.min(size - 1, r.offset + r.length - 1) : size - 1;
  if (start >= size || end < start) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
  return new Response(bytes.subarray(start, end + 1), {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
  });
});
