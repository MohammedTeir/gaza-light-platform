/**
 * Append-only, hash-chained audit log.
 * hash_n = SHA-256(prevHash | at | actorId | action | entityType | entityId | diff)
 */
import { asc, desc } from 'drizzle-orm';
import { auditLog } from '../db/schema';
import { sha256Hex } from '../security/hash';
import type { AppContext } from '../context';

export const GENESIS_HASH = '0'.repeat(64);
const REDACT_KEYS = new Set(['password', 'passwordHash', 'emailHash', 'unsubscribeTokenHash', 'token', 'secret', 'secretKey', 'apiKey', 'totpSecretEnc', 'recoveryCodes', 'code']);

export type Actor = { id: string; email: string } | null;
export type AuditMeta = { ipHash?: string | null; userAgent?: string | null };

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, REDACT_KEYS.has(k) ? '[redacted]' : redact(v)]),
    );
  }
  return value;
}

/** Keep only changed fields so the log stays readable and small. */
export function diffObjects(before: Record<string, unknown> | null | undefined, after: Record<string, unknown> | null | undefined) {
  if (!before || !after) return { before: redact(before ?? null), after: redact(after ?? null) };
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (k === 'updatedAt') continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      b[k] = before[k];
      a[k] = after[k];
    }
  }
  return { before: redact(b), after: redact(a) };
}

export async function computeHash(row: { prevHash: string; at: string; actorId: string | null; action: string; entityType: string; entityId: string | null; diff: string }) {
  return sha256Hex([row.prevHash, row.at, row.actorId ?? '', row.action, row.entityType, row.entityId ?? '', row.diff].join('|'));
}

export async function writeAudit(
  ctx: AppContext,
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string | null,
  diff: unknown,
  meta: AuditMeta = {},
) {
  const diffStr = JSON.stringify(redact(diff) ?? {});
  // Retry on the rare race where two writers pick the same predecessor (prev_hash is UNIQUE-indexed, so the chain can never fork).
  for (let attempt = 0; attempt < 3; attempt++) {
    const last = await ctx.db.select({ hash: auditLog.hash }).from(auditLog).orderBy(desc(auditLog.id)).limit(1);
    const prevHash = last[0]?.hash ?? GENESIS_HASH;
    const at = new Date().toISOString();
    const base = { prevHash, at, actorId: actor?.id ?? null, action, entityType, entityId, diff: diffStr };
    const hash = await computeHash(base);
    try {
      await ctx.db.insert(auditLog).values({
        ...base,
        actorEmail: actor?.email ?? null,
        ipHash: meta.ipHash ?? null,
        userAgent: meta.userAgent?.slice(0, 200) ?? null,
        hash,
      });
      return hash;
    } catch (e) {
      if (attempt === 2) throw e;
    }
  }
  return null;
}

/** Walk the whole chain; returns the first broken id, if any. */
export async function verifyAuditChain(ctx: AppContext): Promise<{ ok: boolean; count: number; brokenAt?: number }> {
  const rows = await ctx.db.select().from(auditLog).orderBy(asc(auditLog.id));
  let prev = GENESIS_HASH;
  for (const r of rows) {
    if (r.prevHash !== prev || (await computeHash(r)) !== r.hash) return { ok: false, count: rows.length, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, count: rows.length };
}
