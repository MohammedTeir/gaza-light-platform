import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// Every route is dynamic (live D1 data + per-request CSP nonce), so no incremental cache is configured.
export default defineCloudflareConfig({});
