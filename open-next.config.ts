import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// Every route is dynamic (live D1 data + per-request CSP nonce), so no incremental cache is configured.
// `npm run build` is the OpenNext build (what Cloudflare Workers Builds runs by default), so OpenNext must
// not call `npm run build` back for the Next.js step: it runs `next build` directly instead.
export default { ...defineCloudflareConfig({}), buildCommand: 'npx next build' };
