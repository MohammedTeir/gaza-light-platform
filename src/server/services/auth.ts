/**
 * Admin authentication with mandatory TOTP 2FA.
 *
 *  password ✓ ─┬─ MFA enrolled ──► pending-MFA record (Redis, 5 min, 5 attempts) ──► code ✓ ──► full session (mfa: true)
 *              └─ not enrolled ──► enrollment-only session (mfa: false): can ONLY call /auth/mfa/* and /auth/me
 *
 * - Every admin role must enrol; there is no MFA-less path to privileged routes.
 * - Opaque tokens; Redis stores only SHA-256(token).
 * - TOTP code reuse within its step is blocked (SET NX), window ±1 step.
 * - Recovery codes: 10 single-use codes, stored as peppered hashes.
 * - `session_version` is bumped on MFA enable/reset, password change and deactivation, killing all prior sessions.
 */
import { eq } from 'drizzle-orm';
import { adminUsers, type AdminRole, type AdminUser } from '../db/schema';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../security/password';
import { base32Encode, generateTotpSecret, otpauthUri, verifyTotp } from '../security/totp';
import { open, seal } from '../security/secretbox';
import { pepperedHash, randomToken, sha256Hex } from '../security/hash';
import type { AppContext } from '../context';

export const SESSION_TTL_SECONDS = 8 * 3600;
export const PENDING_MFA_TTL_SECONDS = 300;
export const MAX_MFA_ATTEMPTS = 5;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
export const RECOVERY_CODE_COUNT = 10;

export type Session = { userId: string; email: string; name: string; role: AdminRole; createdAt: string; mfa: boolean; v: number };
type Pending = { userId: string; attempts: number };

export function sessionCookieName(env: CloudflareEnv) {
  return env.ENVIRONMENT === 'production' ? '__Host-gl_session' : 'gl_session';
}
export function mfaCookieName(env: CloudflareEnv) {
  return env.ENVIRONMENT === 'production' ? '__Host-gl_mfa' : 'gl_mfa';
}

/** Replay key: one use per (user, secret, step). A new secret after a reset starts clean. */
async function markCodeUsed(ctx: AppContext, userId: string, secret: string, step: number): Promise<boolean> {
  const fp = (await sha256Hex(`totp-fp:${secret}`)).slice(0, 16);
  return !!(await ctx.redis.set(`totp:used:${userId}:${fp}:${step}`, '1', { ex: 120, nx: true }));
}

const parse = <T>(raw: unknown): T | null => (raw == null ? null : typeof raw === 'string' ? (JSON.parse(raw) as T) : (raw as T));

async function createSession(ctx: AppContext, user: AdminUser, mfa: boolean) {
  const token = randomToken(32);
  const session: Session = { userId: user.id, email: user.email, name: user.name, role: user.role, createdAt: new Date().toISOString(), mfa, v: user.sessionVersion };
  await ctx.redis.set(`sess:${await sha256Hex(token)}`, JSON.stringify(session), { ex: mfa ? SESSION_TTL_SECONDS : PENDING_MFA_TTL_SECONDS * 2 });
  return { token, session };
}

export type LoginResult =
  | { kind: 'mfa_required'; pendingToken: string }
  | { kind: 'enrollment_required'; token: string; session: Session }
  | { kind: 'error'; error: 'invalid' | 'locked' };

export async function login(ctx: AppContext, email: string, password: string): Promise<LoginResult> {
  const user = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.email, email)).limit(1))[0];
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH); // uniform timing
  if (!user || !user.active) return { kind: 'error', error: 'invalid' };
  if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) return { kind: 'error', error: 'locked' };
  if (!ok) {
    await registerFailure(ctx, user);
    return { kind: 'error', error: user.failedLogins + 1 >= MAX_FAILED_LOGINS ? 'locked' : 'invalid' };
  }
  if (user.totpEnabled) {
    const pendingToken = randomToken(32);
    await ctx.redis.set(`mfa:pending:${await sha256Hex(pendingToken)}`, JSON.stringify({ userId: user.id, attempts: 0 } satisfies Pending), { ex: PENDING_MFA_TTL_SECONDS });
    return { kind: 'mfa_required', pendingToken };
  }
  const { token, session } = await createSession(ctx, user, false);
  return { kind: 'enrollment_required', token, session };
}

async function registerFailure(ctx: AppContext, user: AdminUser) {
  const failed = user.failedLogins + 1;
  const lock = failed >= MAX_FAILED_LOGINS;
  await ctx.db
    .update(adminUsers)
    .set({ failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000).toISOString() : null })
    .where(eq(adminUsers.id, user.id));
}

/** Check a TOTP code (with replay protection) or consume a recovery code. */
async function checkSecondFactor(ctx: AppContext, user: AdminUser, code: string, nowMs = Date.now()): Promise<'totp' | 'recovery' | null> {
  const c = code.trim().replace(/\s/g, '');
  if (/^\d{6}$/.test(c) && user.totpSecretEnc) {
    const secret = await open(ctx.env.MFA_ENCRYPTION_KEY, user.totpSecretEnc);
    const step = await verifyTotp(secret, c, nowMs);
    if (step === null) return null;
    return (await markCodeUsed(ctx, user.id, secret, step)) ? 'totp' : null; // a replayed code is rejected
  }
  const normalized = c.toUpperCase().replace(/-/g, '');
  if (/^[A-Z2-7]{10}$/.test(normalized)) {
    const hash = await pepperedHash(ctx.env.HASH_PEPPER, `recovery:${user.id}:${normalized}`);
    const codes = JSON.parse(user.recoveryCodes) as string[];
    if (!codes.includes(hash)) return null;
    await ctx.db.update(adminUsers).set({ recoveryCodes: JSON.stringify(codes.filter((h) => h !== hash)) }).where(eq(adminUsers.id, user.id));
    return 'recovery';
  }
  return null;
}

export type MfaResult = { kind: 'ok'; token: string; session: Session; method: 'totp' | 'recovery'; remainingRecovery: number } | { kind: 'error'; error: 'expired' | 'invalid' | 'too_many' };

export async function completeMfa(ctx: AppContext, pendingToken: string | undefined, code: string): Promise<MfaResult> {
  if (!pendingToken || !/^[0-9a-f]{64}$/.test(pendingToken)) return { kind: 'error', error: 'expired' };
  const key = `mfa:pending:${await sha256Hex(pendingToken)}`;
  const pending = parse<Pending>(await ctx.redis.get(key));
  if (!pending) return { kind: 'error', error: 'expired' };
  const user = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.id, pending.userId)).limit(1))[0];
  if (!user?.active || !user.totpEnabled) {
    await ctx.redis.del(key);
    return { kind: 'error', error: 'expired' };
  }
  const method = await checkSecondFactor(ctx, user, code);
  if (!method) {
    const attempts = pending.attempts + 1;
    if (attempts >= MAX_MFA_ATTEMPTS) {
      await ctx.redis.del(key);
      return { kind: 'error', error: 'too_many' };
    }
    await ctx.redis.set(key, JSON.stringify({ ...pending, attempts }), { ex: PENDING_MFA_TTL_SECONDS });
    return { kind: 'error', error: 'invalid' };
  }
  await ctx.redis.del(key);
  await ctx.db.update(adminUsers).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date().toISOString() }).where(eq(adminUsers.id, user.id));
  const fresh = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.id, user.id)).limit(1))[0]!;
  const { token, session } = await createSession(ctx, fresh, true);
  return { kind: 'ok', token, session, method, remainingRecovery: (JSON.parse(fresh.recoveryCodes) as string[]).length };
}

/* ---------------- Enrollment ---------------- */

export async function beginEnrollment(ctx: AppContext, s: Session) {
  const secret = generateTotpSecret();
  await ctx.redis.set(`mfa:enroll:${s.userId}`, await seal(ctx.env.MFA_ENCRYPTION_KEY, secret), { ex: 600 });
  return { secret, otpauthUri: otpauthUri(secret, s.email) };
}

function newRecoveryCode(): string {
  const b = new Uint8Array(7);
  crypto.getRandomValues(b);
  return base32Encode(b).slice(0, 10); // 50 bits
}

async function issueRecoveryCodes(ctx: AppContext, userId: string) {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
  const hashes = await Promise.all(codes.map((c) => pepperedHash(ctx.env.HASH_PEPPER, `recovery:${userId}:${c}`)));
  return { display: codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`), hashes };
}

export async function confirmEnrollment(ctx: AppContext, s: Session, code: string) {
  const sealed = await ctx.redis.get<string>(`mfa:enroll:${s.userId}`);
  if (!sealed) return { kind: 'error' as const, error: 'expired' as const };
  const secret = await open(ctx.env.MFA_ENCRYPTION_KEY, sealed);
  const step = await verifyTotp(secret, code.trim());
  if (step === null || !(await markCodeUsed(ctx, s.userId, secret, step))) {
    return { kind: 'error' as const, error: 'invalid' as const };
  }
  const user = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.id, s.userId)).limit(1))[0];
  if (!user?.active) return { kind: 'error' as const, error: 'expired' as const };
  const recovery = await issueRecoveryCodes(ctx, s.userId);
  await ctx.db
    .update(adminUsers)
    .set({ totpSecretEnc: await seal(ctx.env.MFA_ENCRYPTION_KEY, secret), totpEnabled: true, recoveryCodes: JSON.stringify(recovery.hashes), sessionVersion: user.sessionVersion + 1, lastLoginAt: new Date().toISOString() })
    .where(eq(adminUsers.id, s.userId));
  await ctx.redis.del(`mfa:enroll:${s.userId}`);
  const fresh = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.id, s.userId)).limit(1))[0]!;
  const { token, session } = await createSession(ctx, fresh, true);
  return { kind: 'ok' as const, token, session, recoveryCodes: recovery.display };
}

/** New recovery codes (invalidates old ones). Requires a fresh TOTP code. */
export async function regenerateRecoveryCodes(ctx: AppContext, s: Session, code: string) {
  const user = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.id, s.userId)).limit(1))[0];
  if (!user?.totpEnabled || (await checkSecondFactor(ctx, user, code)) !== 'totp') return null;
  const recovery = await issueRecoveryCodes(ctx, s.userId);
  await ctx.db.update(adminUsers).set({ recoveryCodes: JSON.stringify(recovery.hashes) }).where(eq(adminUsers.id, s.userId));
  return recovery.display;
}

export type PasswordChangeResult = { kind: 'ok'; token: string; session: Session } | { kind: 'error'; error: 'wrong_password' | 'locked' | 'invalid_code' | 'same_password' };

/**
 * Self-service password change. Needs the current password AND a fresh authenticator code, so a
 * hijacked session alone cannot take over the account. A wrong current password counts towards the
 * login lockout. Success bumps `session_version` (every other device is signed out) and returns a
 * fresh session for this device.
 */
export async function changePassword(ctx: AppContext, s: Session, currentPassword: string, newPassword: string, code: string): Promise<PasswordChangeResult> {
  const user = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.id, s.userId)).limit(1))[0];
  if (!user?.active || !user.totpEnabled) return { kind: 'error', error: 'invalid_code' };
  if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) return { kind: 'error', error: 'locked' };
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    await registerFailure(ctx, user);
    return { kind: 'error', error: user.failedLogins + 1 >= MAX_FAILED_LOGINS ? 'locked' : 'wrong_password' };
  }
  if (await verifyPassword(newPassword, user.passwordHash)) return { kind: 'error', error: 'same_password' };
  if ((await checkSecondFactor(ctx, user, code)) !== 'totp') return { kind: 'error', error: 'invalid_code' };
  await ctx.db
    .update(adminUsers)
    .set({ passwordHash: await hashPassword(newPassword), sessionVersion: user.sessionVersion + 1, failedLogins: 0, lockedUntil: null })
    .where(eq(adminUsers.id, user.id));
  const fresh = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.id, user.id)).limit(1))[0]!;
  const { token, session } = await createSession(ctx, fresh, true);
  return { kind: 'ok', token, session };
}

/** Admin-initiated reset (lost device). Kills all of that user's sessions. */
export async function resetMfa(ctx: AppContext, userId: string) {
  const user = (await ctx.db.select().from(adminUsers).where(eq(adminUsers.id, userId)).limit(1))[0];
  if (!user) return false;
  await ctx.db.update(adminUsers).set({ totpSecretEnc: null, totpEnabled: false, recoveryCodes: '[]', sessionVersion: user.sessionVersion + 1 }).where(eq(adminUsers.id, userId));
  return true;
}

/* ---------------- Sessions ---------------- */

export async function getSession(ctx: AppContext, token: string | undefined | null): Promise<Session | null> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const s = parse<Session>(await ctx.redis.get(`sess:${await sha256Hex(token)}`));
  if (!s) return null;
  // Re-check on each request: deactivation, role change and MFA reset apply immediately.
  const u = (await ctx.db.select({ active: adminUsers.active, role: adminUsers.role, v: adminUsers.sessionVersion }).from(adminUsers).where(eq(adminUsers.id, s.userId)).limit(1))[0];
  if (!u?.active || u.v !== s.v) return null;
  return { ...s, role: u.role };
}

export async function logout(ctx: AppContext, token: string | undefined | null) {
  if (token) await ctx.redis.del(`sess:${await sha256Hex(token)}`);
}
