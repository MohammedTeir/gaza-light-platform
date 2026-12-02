import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true }, // no Next image optimizer on Workers; images are pre-sized
  experimental: { optimizePackageImports: [] },
};

export default nextConfig;

// Expose wrangler.toml bindings (D1, KV, vars) and .dev.vars to `next dev` via getCloudflareContext().
if (process.env.NODE_ENV === 'development') {
  initOpenNextCloudflareForDev();
}
