/**
 * Admin authentication: opaque session tokens in Redis (8h, server-side
 * revocable). The cookie carries the raw token; Redis keys use its hash so a
 * Redis dump cannot be replayed as cookies.
 */
import { eq } from 'drizzle-orm';
import { adminUsers, type AdminRole } from '../db/schema';
import { DUMMY_HASH, verifyPassword } from '../security/password';
import { randomToken, sha256Hex } from '../security/hash';
import type { AppContext } from '../context';

export const SESSION_TTL_SECONDS = 8 * 3600;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export type Session = { userId: string; email: string; name: string; role: AdminRole; createdAt: string };

export function sessionCookieName(env: CloudflareEnv) {
  return env.ENVIRONMENT === 'production' ? '__Host-gl_session' : 'gl_session';
}

export async function login(ctx: AppContext, email: string, password: string): Promise<{ token: string; session: Session } | { error: 'invalid' | 'locked' }> {
  const user = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.email, email)).limit(1))[0];
  // Always run a PBKDF2 verification to keep timing uniform.
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.active) return { error: 'invalid' };
  if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) return { error: 'locked' };
  if (!ok) {
    const failed = user.failedLogins + 1;
    await ctx.db
      .update(adminUsers)
      .set({ failedLogins: failed >= MAX_FAILED_LOGINS ? 0 : failed, lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000).toISOString() : null })
      .where(eq(adminUsers.id, user.id));
    return { error: failed >= MAX_FAILED_LOGINS ? 'locked' : 'invalid' };
  }
  await ctx.db.update(adminUsers).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date().toISOString() }).where(eq(adminUsers.id, user.id));
  const token = randomToken(32);
  const session: Session = { userId: user.id, email: user.email, name: user.name, role: user.role, createdAt: new Date().toISOString() };
  await ctx.redis.set(`sess:${await sha256Hex(token)}`, JSON.stringify(session), { ex: SESSION_TTL_SECONDS });
  return { token, session };
}

export async function getSession(ctx: AppContext, token: string | undefined | null): Promise<Session | null> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const raw = await ctx.redis.get<string | Session>(`sess:${await sha256Hex(token)}`);
  if (!raw) return null;
  const s = typeof raw === 'string' ? (JSON.parse(raw) as Session) : raw;
  // Re-check the account on each request so deactivation/role changes apply immediately.
  const u = (await ctx.db.select({ active: adminUsers.active, role: adminUsers.role }).from(adminUsers).where(eq(adminUsers.id, s.userId)).limit(1))[0];
  if (!u?.active) return null;
  return { ...s, role: u.role };
}

export async function logout(ctx: AppContext, token: string | undefined | null) {
  if (token) await ctx.redis.del(`sess:${await sha256Hex(token)}`);
}
