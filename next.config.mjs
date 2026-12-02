import { setupDevPlatform } from '@cloudflare/next-on-pages/next-dev';

// Expose wrangler.toml bindings (D1, KV, vars) to `next dev` via getRequestContext().
if (process.env.NODE_ENV === 'development') {
  await setupDevPlatform();
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true }, // Cloudflare Pages has no Next image optimizer
  experimental: { optimizePackageImports: [] },
};

export default nextConfig;
