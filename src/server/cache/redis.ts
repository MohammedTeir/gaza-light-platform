/**
 * L2 dynamic cache: Upstash Redis over HTTP (Workers/edge safe).
 *
 * The app depends on the small `RedisLike` surface below, so tests can inject
 * an in-memory implementation and local dev works without an Upstash account.
 * Production REFUSES to fall back to memory (state would not be shared across
 * isolates, silently weakening rate limits and sessions).
 */
import { Redis } from '@upstash/redis/cloudflare';

export interface RedisLike {
  get<T = string>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts?: { ex?: number; nx?: boolean }): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
}

export class MemoryRedis implements RedisLike {
  private store = new Map<string, { v: unknown; exp: number | null }>();
  private live(key: string) {
    const e = this.store.get(key);
    if (!e) return undefined;
    if (e.exp !== null && e.exp <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return e;
  }
  async get<T>(key: string) {
    return (this.live(key)?.v as T) ?? null;
  }
  async set(key: string, value: unknown, opts: { ex?: number; nx?: boolean } = {}) {
    if (opts.nx && this.live(key)) return null;
    this.store.set(key, { v: value, exp: opts.ex ? Date.now() + opts.ex * 1000 : null });
    return 'OK';
  }
  async del(...keys: string[]) {
    let n = 0;
    for (const k of keys) if (this.store.delete(k)) n++;
    return n;
  }
  async incr(key: string) {
    const e = this.live(key);
    const v = (typeof e?.v === 'number' ? e.v : Number(e?.v ?? 0)) + 1;
    this.store.set(key, { v, exp: e?.exp ?? null });
    return v;
  }
  async expire(key: string, seconds: number) {
    const e = this.live(key);
    if (!e) return 0;
    e.exp = Date.now() + seconds * 1000;
    return 1;
  }
  async ttl(key: string) {
    const e = this.live(key);
    if (!e) return -2;
    if (e.exp === null) return -1;
    return Math.ceil((e.exp - Date.now()) / 1000);
  }
}

let devFallback: MemoryRedis | undefined;

export function createRedis(env: Pick<CloudflareEnv, 'UPSTASH_REDIS_REST_URL' | 'UPSTASH_REDIS_REST_TOKEN' | 'ENVIRONMENT'>): RedisLike {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    return new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
      automaticDeserialization: true,
    }) as unknown as RedisLike;
  }
  if (env.ENVIRONMENT === 'production') {
    throw new Error('UPSTASH_REDIS_REST_URL/TOKEN are required in production');
  }
  devFallback ??= new MemoryRedis();
  return devFallback;
}
