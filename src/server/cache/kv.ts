/**
 * L1 edge cache on Cloudflare KV for rarely-changing public reads.
 *
 * - Read-through: one KV read on hit; on miss, load from D1 and write once.
 * - Explicit invalidation: admin mutations delete only the affected keys
 *   (no version-bump writes on every read), which keeps KV write quotas low.
 * - KV is eventually consistent (~60s globally). Legal-status changes that must
 *   be immediate (the donation gate) are re-checked against D1 server-side
 *   before any money-moving action — see services/donations.ts.
 */
export const CACHE_KEYS = {
  status: 'pub:v1:status',
  pillars: 'pub:v1:pillars',
  projects: 'pub:v1:projects',
  updates: 'pub:v1:updates',
  reports: 'pub:v1:reports',
  networks: 'pub:v1:networks',
} as const;
export type CacheKey = (typeof CACHE_KEYS)[keyof typeof CACHE_KEYS];

/** Which public caches each admin-managed entity affects. */
export const INVALIDATES: Record<string, CacheKey[]> = {
  organization_status: [CACHE_KEYS.status, CACHE_KEYS.networks],
  pillars: [CACHE_KEYS.pillars, CACHE_KEYS.projects],
  projects: [CACHE_KEYS.projects],
  field_updates: [CACHE_KEYS.updates],
  financial_reports: [CACHE_KEYS.reports],
  crypto_networks: [CACHE_KEYS.networks],
};

export async function cached<T>(kv: KVNamespace | undefined, key: CacheKey, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  if (kv) {
    try {
      const hit = await kv.get<T>(key, 'json');
      if (hit !== null) return hit;
    } catch {
      /* cache is best-effort; fall through to origin */
    }
  }
  const fresh = await load();
  if (kv) {
    // KV minimum TTL is 60s.
    await kv.put(key, JSON.stringify(fresh), { expirationTtl: Math.max(60, ttlSeconds) }).catch(() => undefined);
  }
  return fresh;
}

export async function invalidate(kv: KVNamespace | undefined, entity: string): Promise<CacheKey[]> {
  const keys = INVALIDATES[entity] ?? [];
  if (kv) await Promise.all(keys.map((k) => kv.delete(k).catch(() => undefined)));
  return keys;
}
