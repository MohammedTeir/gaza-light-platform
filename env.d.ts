// Cloudflare bindings available to the Worker (pages, middleware and the Hono API).
interface CloudflareEnv {
  /** Static assets (OpenNext output) served by the same Worker. */
  ASSETS: Fetcher;
  DB: D1Database;
  CACHE: KVNamespace;
  /** Photos and video (R2). Optional so public pages keep working if it is missing. */
  MEDIA?: R2Bucket;
  ENVIRONMENT: 'development' | 'preview' | 'production';
  SITE_URL: string;
  DONATIONS_ENABLED: string;
  FIELD_PUBLISH_DELAY_HOURS?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  HASH_PEPPER?: string;
  /** base64 of 32 random bytes; encrypts TOTP secrets at rest. */
  MFA_ENCRYPTION_KEY?: string;
  /** Public Turnstile site key ([vars]); the widget + server check run only if this AND the secret are set. */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** Transactional email (Resend). The one-time donations-open notice needs both. */
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_REPLY_TO?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  EVM_RPC_ETHEREUM?: string;
  EVM_RPC_POLYGON?: string;
  EVM_RPC_ARBITRUM?: string;
  EVM_RPC_BSC?: string;
  SOLANA_RPC_URL?: string;
  BITCOIN_API_URL?: string;
}
