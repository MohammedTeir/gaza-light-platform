/**
 * Mounts the Hono API inside the Next.js app. OpenNext compiles it into the same
 * Cloudflare Worker as the pages, and `getCloudflareContext()` exposes the D1 / KV
 * bindings, secrets and the execution context (for waitUntil).
 */
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createApp } from '@/server/api/app';

export const dynamic = 'force-dynamic';

const app = createApp();
const handler = (req: Request) => {
  const { env, ctx } = getCloudflareContext();
  return app.fetch(req, env as CloudflareEnv, ctx as ExecutionContext);
};

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
