/**
 * Mounts the Hono API inside the Next.js app as an edge route. With
 * @cloudflare/next-on-pages this compiles into the Pages Functions worker,
 * and `getRequestContext()` exposes the D1 / KV bindings and secrets.
 * (A separate /functions directory is ignored by Pages once next-on-pages
 * emits its `_worker.js`, so this is the supported way to run Hono here.)
 */
import { getRequestContext } from '@cloudflare/next-on-pages';
import { createApp } from '@/server/api/app';

export const runtime = 'edge';

const app = createApp();
const handler = (req: Request) => {
  const { env, ctx } = getRequestContext();
  return app.fetch(req, env as CloudflareEnv, ctx);
};

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
