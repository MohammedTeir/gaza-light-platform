/** Per-request service context shared by Hono routes and React Server Components. */
import { createDb, type DB } from './db/client';
import { createRedis, type RedisLike } from './cache/redis';

export type AppContext = {
  env: CloudflareEnv;
  db: DB;
  kv: KVNamespace | undefined;
  redis: RedisLike;
  /** Outbound fetch (injectable for tests). */
  fetch: typeof fetch;
};

export type ContextOverrides = { redis?: RedisLike; fetch?: typeof fetch };

export function createContext(env: CloudflareEnv, overrides: ContextOverrides = {}): AppContext {
  if (!env.DB) throw new Error('D1 binding "DB" is missing');
  let redis: RedisLike | undefined = overrides.redis;
  return {
    env,
    db: createDb(env.DB),
    kv: env.CACHE,
    fetch: overrides.fetch ?? ((input, init) => fetch(input, init)),
    // Created on first use (rate limits, sessions) so a missing/misnamed Upstash
    // secret degrades only those features — public content keeps serving.
    get redis() {
      redis ??= createRedis(env);
      return redis;
    },
  };
}

export function isProduction(env: CloudflareEnv): boolean {
  return env.ENVIRONMENT === 'production';
}
