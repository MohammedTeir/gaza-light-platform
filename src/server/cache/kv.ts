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
/**
 * Bump CACHE_VERSION in the same change as any D1 migration that alters public
 * content or the shape of cached rows. Migrations run outside the app and cannot
 * clear KV, so a new prefix is the only way to stop stale edge copies at deploy.
 * (v2: migrations 0002–0003; v3: 0004; v4: 0005 media; v5: 0006 English only, Arabic columns dropped; v6: 0007 social links; v7: 0008 board and contact.)
 */
export const CACHE_VERSION = 'v7';
const k = (name: string) => `pub:${CACHE_VERSION}:${name}`;
export const CACHE_KEYS = {
  status: k('status'),
  pillars: k('pillars'),
  projects: k('projects'),
  updates: k('updates'),
  reports: k('reports'),
  networks: k('networks'),
  board: k('board'),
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
  media_assets: [CACHE_KEYS.projects, CACHE_KEYS.updates],
  board_members: [CACHE_KEYS.board],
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
