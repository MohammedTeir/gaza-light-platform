/**
 * Admin & governance API. Every mutating route:
 *   1. requires an authenticated session + RBAC permission,
 *   2. validates input with Zod,
 *   3. writes an append-only audit entry (who / what / before→after),
 *   4. invalidates only the affected KV keys.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { and, asc, count, desc, eq, lt, ne } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppEnv } from '../../types';
import { json } from '../../validate';
import {
  adminUserInput,
  adminUserPatch,
  cryptoReviewInput,
  donationToggleInput,
  fieldUpdateInput,
  financialReportInput,
  loginInput,
  mediaCompleteInput,
  mediaCreateInput,
  mediaPatchInput,
  mfaCodeInput,
  passwordChangeInput,
  networkConfigInput,
  pillarInput,
  projectInput,
  boardMemberInput,
  contactInput,
  socialLinksInput,
  statusInput,
} from '../../../validation';
import {
  adminUsers,
  auditLog,
  boardMembers,
  cryptoNetworks,
  cryptoTransactions,
  fieldUpdates,
  financialReports,
  mediaAssets,
  organizationStatus,
  pillars,
  projectMilestones,
  projects,
  waitlistSubscribers,
} from '../../../db/schema';
import { can, type Permission } from '../../../security/rbac';
import { rateLimit } from '../../../security/ratelimit';
import { hashPassword } from '../../../security/password';
import { newId } from '../../../security/hash';
import { publicationBlockers, scanPii } from '../../../security/pii';
import {
  beginEnrollment,
  changePassword,
  completeMfa,
  confirmEnrollment,
  getSession,
  login,
  logout,
  mfaCookieName,
  PENDING_MFA_TTL_SECONDS,
  regenerateRecoveryCodes,
  resetMfa,
  sessionCookieName,
  SESSION_TTL_SECONDS,
} from '../../../services/auth';
import { diffObjects, verifyAuditChain, writeAudit } from '../../../services/audit';
import { invalidate } from '../../../cache/kv';
import { loadStatus, prerequisiteGaps } from '../../../services/status';
import { getNetwork } from '../../../services/crypto/registry';
import { ADDRESS_VALIDATORS } from '../../../services/crypto/validate';
import { verifyOnChain } from '../../../services/crypto/verify';
import { toCsv } from '../../../services/waitlist';
import { NoticeError, noticeProgress, sendNoticeBatch } from '../../../services/notice';
import { isProduction } from '../../../context';
import { sanitizeJpeg } from '../../../media/jpeg';
import { bucket, deleteMediaOf, deleteObjects, finalizeVideo, keyFor, MEDIA_LIMITS, serveObject, VARIANTS, variantKey, variantMime, type Variant } from '../../../services/media';

type C = Context<AppEnv>;

/** Any valid session (including enrollment-only). Used by /auth/me and /auth/mfa/*. */
const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const s = await getSession(c.var.ctx, getCookie(c, sessionCookieName(c.env)));
  if (!s) return c.json({ error: 'UNAUTHENTICATED' }, 401);
  c.set('session', s);
  await next();
};

/** Fully authenticated: password AND second factor. Required for every non-auth admin route. */
const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const s = await getSession(c.var.ctx, getCookie(c, sessionCookieName(c.env)));
  if (!s) return c.json({ error: 'UNAUTHENTICATED' }, 401);
  if (!s.mfa) return c.json({ error: 'MFA_REQUIRED' }, 403);
  c.set('session', s);
  await next();
};

const cookieOpts = (c: C, maxAge: number) => ({
  httpOnly: true,
  secure: isProduction(c.env) || c.env.SITE_URL.startsWith('https://'),
  sameSite: 'Strict' as const,
  path: '/',
  maxAge,
});

const requirePerm =
  (perm: Permission): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const s = c.var.session;
    if (!s || !can(s.role, perm)) return c.json({ error: 'FORBIDDEN', permission: perm }, 403);
    await next();
  };

const actor = (c: C) => (c.var.session ? { id: c.var.session.userId, email: c.var.session.email } : null);
const meta = (c: C) => ({ ipHash: c.var.ipHash, userAgent: c.req.header('user-agent') ?? null });
const nowIso = () => new Date().toISOString();

async function audit(c: C, action: string, entityType: string, entityId: string | null, before: unknown, after: unknown) {
  await writeAudit(c.var.ctx, actor(c), action, entityType, entityId, diffObjects(before as Record<string, unknown> | null, after as Record<string, unknown> | null), meta(c));
  await invalidate(c.var.ctx.kv, entityType);
}

/* ------------------------------------------------------------------ */
/* Auth                                                                 */
/* ------------------------------------------------------------------ */
const auth = new Hono<AppEnv>()
  .post('/login', json(loginInput), async (c) => {
    const { ctx } = c.var;
    const { email, password } = c.req.valid('json');
    const failClosed = isProduction(c.env);
    const [byIp, byEmail] = await Promise.all([
      rateLimit(ctx.redis, 'login-ip', c.var.ipHash ?? 'anon', 10, 900, { failClosed }),
      rateLimit(ctx.redis, 'login-email', email, 10, 3600, { failClosed }),
    ]);
    if (!byIp.ok || !byEmail.ok) return c.json({ error: 'RATE_LIMITED' }, 429);
    const r = await login(ctx, email, password);
    if (r.kind === 'error') {
      await writeAudit(ctx, null, 'auth.login_failed', 'admin_users', null, { email, reason: r.error }, meta(c));
      return c.json({ error: r.error === 'locked' ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS' }, 401);
    }
    if (r.kind === 'mfa_required') {
      setCookie(c, mfaCookieName(c.env), r.pendingToken, cookieOpts(c, PENDING_MFA_TTL_SECONDS));
      return c.json({ mfaRequired: true });
    }
    setCookie(c, sessionCookieName(c.env), r.token, cookieOpts(c, PENDING_MFA_TTL_SECONDS * 2));
    await writeAudit(ctx, { id: r.session.userId, email: r.session.email }, 'auth.login_enrollment_required', 'admin_users', r.session.userId, {}, meta(c));
    return c.json({ user: r.session, mfaSetupRequired: true });
  })
  .post('/mfa/verify', json(mfaCodeInput), async (c) => {
    const { ctx } = c.var;
    const rl = await rateLimit(ctx.redis, 'mfa-ip', c.var.ipHash ?? 'anon', 20, 900, { failClosed: isProduction(c.env) });
    if (!rl.ok) return c.json({ error: 'RATE_LIMITED' }, 429);
    const r = await completeMfa(ctx, getCookie(c, mfaCookieName(c.env)), c.req.valid('json').code);
    if (r.kind === 'error') {
      if (r.error !== 'invalid') deleteCookie(c, mfaCookieName(c.env), { path: '/', secure: isProduction(c.env) });
      await writeAudit(ctx, null, 'auth.mfa_failed', 'admin_users', null, { reason: r.error }, meta(c));
      return c.json({ error: r.error === 'invalid' ? 'INVALID_CODE' : r.error === 'too_many' ? 'TOO_MANY_ATTEMPTS' : 'MFA_EXPIRED' }, 401);
    }
    deleteCookie(c, mfaCookieName(c.env), { path: '/', secure: isProduction(c.env) });
    setCookie(c, sessionCookieName(c.env), r.token, cookieOpts(c, SESSION_TTL_SECONDS));
    const actorRef = { id: r.session.userId, email: r.session.email };
    await writeAudit(ctx, actorRef, r.method === 'recovery' ? 'auth.login_recovery_code' : 'auth.login', 'admin_users', r.session.userId, { remainingRecovery: r.remainingRecovery }, meta(c));
    return c.json({ user: r.session, remainingRecovery: r.remainingRecovery });
  })
  .post('/mfa/setup', requireSession, async (c) => {
    const s = c.var.session!;
    if (s.mfa) return c.json({ error: 'MFA_ALREADY_ENABLED' }, 409);
    return c.json(await beginEnrollment(c.var.ctx, s));
  })
  .post('/mfa/enable', requireSession, json(mfaCodeInput), async (c) => {
    const s = c.var.session!;
    if (s.mfa) return c.json({ error: 'MFA_ALREADY_ENABLED' }, 409);
    const rl = await rateLimit(c.var.ctx.redis, 'mfa-enroll', s.userId, 10, 900, { failClosed: isProduction(c.env) });
    if (!rl.ok) return c.json({ error: 'RATE_LIMITED' }, 429);
    const r = await confirmEnrollment(c.var.ctx, s, c.req.valid('json').code);
    if (r.kind === 'error') return c.json({ error: r.error === 'invalid' ? 'INVALID_CODE' : 'MFA_EXPIRED' }, 400);
    await logout(c.var.ctx, getCookie(c, sessionCookieName(c.env)));
    setCookie(c, sessionCookieName(c.env), r.token, cookieOpts(c, SESSION_TTL_SECONDS));
    await writeAudit(c.var.ctx, { id: s.userId, email: s.email }, 'auth.mfa_enabled', 'admin_users', s.userId, {}, meta(c));
    return c.json({ user: r.session, recoveryCodes: r.recoveryCodes });
  })
  .post('/mfa/recovery-codes', requireAuth, json(mfaCodeInput), async (c) => {
    const s = c.var.session!;
    const codes = await regenerateRecoveryCodes(c.var.ctx, s, c.req.valid('json').code);
    if (!codes) return c.json({ error: 'INVALID_CODE' }, 400);
    await writeAudit(c.var.ctx, { id: s.userId, email: s.email }, 'auth.recovery_codes_regenerated', 'admin_users', s.userId, {}, meta(c));
    return c.json({ recoveryCodes: codes });
  })
  .post('/password', requireAuth, json(passwordChangeInput), async (c) => {
    const s = c.var.session!;
    const { ctx } = c.var;
    const rl = await rateLimit(ctx.redis, 'password-change', s.userId, 5, 900, { failClosed: isProduction(c.env) });
    if (!rl.ok) return c.json({ error: 'RATE_LIMITED' }, 429);
    const { currentPassword, newPassword, code } = c.req.valid('json');
    const r = await changePassword(ctx, s, currentPassword, newPassword, code);
    const who = { id: s.userId, email: s.email };
    if (r.kind === 'error') {
      await writeAudit(ctx, who, 'auth.password_change_failed', 'admin_users', s.userId, { reason: r.error }, meta(c));
      const error = { wrong_password: 'WRONG_PASSWORD', locked: 'ACCOUNT_LOCKED', invalid_code: 'INVALID_CODE', same_password: 'SAME_PASSWORD' }[r.error];
      return c.json({ error }, r.error === 'locked' ? 423 : 400);
    }
    // Every other device is signed out (session_version bumped); this one moves to a fresh session.
    await logout(ctx, getCookie(c, sessionCookieName(c.env)));
    setCookie(c, sessionCookieName(c.env), r.token, cookieOpts(c, SESSION_TTL_SECONDS));
    await writeAudit(ctx, who, 'auth.password_changed', 'admin_users', s.userId, {}, meta(c));
    return c.json({ ok: true, user: r.session });
  })
  .post('/logout', async (c) => {
    const name = sessionCookieName(c.env);
    const token = getCookie(c, name);
    const s = await getSession(c.var.ctx, token);
    await logout(c.var.ctx, token);
    deleteCookie(c, name, { path: '/', secure: isProduction(c.env) });
    if (s) await writeAudit(c.var.ctx, { id: s.userId, email: s.email }, 'auth.logout', 'admin_users', s.userId, {}, meta(c));
    return c.json({ ok: true });
  })
  .get('/me', requireSession, (c) => c.json({ user: c.var.session, mfaSetupRequired: !c.var.session!.mfa }));

/* ------------------------------------------------------------------ */
/* Organization status & the donation gate                              */
/* ------------------------------------------------------------------ */
const status = new Hono<AppEnv>()
  .get('/', requirePerm('content:read'), async (c) => {
    const s = await loadStatus(c.var.ctx);
    return c.json({ status: s, envDonationsEnabled: c.env.DONATIONS_ENABLED === 'true', gaps: s ? prerequisiteGaps(s) : [] });
  })
  .put('/', requirePerm('status:write'), json(statusInput), async (c) => {
    const before = await loadStatus(c.var.ctx);
    if (!before) return c.json({ error: 'STATUS_MISSING' }, 500);
    const patch = c.req.valid('json');
    const next = { ...before, ...patch };
    if (next.einStatus === 'issued' && (!next.einIssuedAt || !next.einPublic)) return c.json({ error: 'EIN_DETAILS_REQUIRED' }, 400);
    if (next.exemptStatus === 'approved' && !next.irsDeterminationAt) return c.json({ error: 'IRS_DETERMINATION_DATE_REQUIRED' }, 400);
    // Sequence from the vetting packet: bank account opens only after the EIN is issued.
    if (next.bankAccountOpen && next.einStatus !== 'issued') return c.json({ error: 'BANK_REQUIRES_EIN' }, 400);
    if (next.bankAccountOpen && !next.bankAccountOpenedAt) return c.json({ error: 'BANK_OPEN_DATE_REQUIRED' }, 400);
    // Any regression of a prerequisite automatically closes donations (fail safe).
    const autoClose = next.donationsEnabled && prerequisiteGaps(next).length > 0;
    const values = { ...patch, ...(autoClose ? { donationsEnabled: false, donationsEnabledAt: null } : {}), updatedAt: nowIso(), updatedBy: c.var.session!.email };
    const [after] = await c.var.ctx.db.update(organizationStatus).set(values).where(eq(organizationStatus.id, 1)).returning();
    await audit(c, autoClose ? 'status.update+donations_auto_closed' : 'status.update', 'organization_status', '1', before, after);
    return c.json({ status: after });
  })
  .put('/social', requirePerm('status:write'), json(socialLinksInput), async (c) => {
    // Footer social accounts. Kept apart from the legal milestones: `updatedAt` (shown in the
    // footer as the date of the legal status) is not touched.
    const before = await loadStatus(c.var.ctx);
    if (!before) return c.json({ error: 'STATUS_MISSING' }, 500);
    const input = c.req.valid('json');
    const links = Object.fromEntries(Object.entries(input).filter(([, v]) => typeof v === 'string' && v));
    const [after] = await c.var.ctx.db.update(organizationStatus).set({ socialLinks: JSON.stringify(links) }).where(eq(organizationStatus.id, 1)).returning();
    await audit(c, 'status.social', 'organization_status', '1', { socialLinks: before.socialLinks }, { socialLinks: after!.socialLinks });
    return c.json({ status: after });
  })
  .put('/contact', requirePerm('status:write'), json(contactInput), async (c) => {
    // Public contact points (site, email footer, JSON-LD). Not a legal milestone: `updatedAt` is left alone.
    const before = await loadStatus(c.var.ctx);
    if (!before) return c.json({ error: 'STATUS_MISSING' }, 500);
    const v = c.req.valid('json');
    const [after] = await c.var.ctx.db.update(organizationStatus).set(v).where(eq(organizationStatus.id, 1)).returning();
    const pickC = (s: typeof before) => ({ phoneDisplay: s.phoneDisplay, phoneTel: s.phoneTel, emailGeneral: s.emailGeneral, emailPresident: s.emailPresident, mailingAddress: s.mailingAddress });
    await audit(c, 'status.contact', 'organization_status', '1', pickC(before), pickC(after!));
    return c.json({ status: after });
  })
  .put('/donations', requirePerm('donations:toggle'), json(donationToggleInput), async (c) => {
    const { enabled, confirm } = c.req.valid('json');
    const before = await loadStatus(c.var.ctx);
    if (!before) return c.json({ error: 'STATUS_MISSING' }, 500);
    if (enabled) {
      if (!confirm) return c.json({ error: 'CONFIRMATION_REQUIRED' }, 400);
      if (c.env.DONATIONS_ENABLED !== 'true') return c.json({ error: 'ENV_CEILING_OFF', message: 'Set DONATIONS_ENABLED=true in the deployment first.' }, 409);
      const gaps = prerequisiteGaps(before);
      if (gaps.length) return c.json({ error: 'LEGAL_PREREQUISITES_UNMET', gaps }, 409);
    }
    const [after] = await c.var.ctx.db
      .update(organizationStatus)
      .set({ donationsEnabled: enabled, donationsEnabledAt: enabled ? nowIso() : null, updatedAt: nowIso(), updatedBy: c.var.session!.email })
      .where(eq(organizationStatus.id, 1))
      .returning();
    await audit(c, enabled ? 'donations.enable' : 'donations.disable', 'organization_status', '1', before, after);
    return c.json({ status: after });
  });

/* ------------------------------------------------------------------ */
/* Pillars                                                              */
/* ------------------------------------------------------------------ */
const pillarRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('content:read'), async (c) => c.json(await c.var.ctx.db.select().from(pillars).orderBy(pillars.sortOrder)))
  .post('/', requirePerm('content:write'), json(pillarInput), async (c) => {
    const v = c.req.valid('json');
    const [row] = await c.var.ctx.db.insert(pillars).values({ id: newId('pil'), ...v }).returning();
    await audit(c, 'pillar.create', 'pillars', row!.id, null, row);
    return c.json(row, 201);
  })
  .put('/:id', requirePerm('content:write'), json(pillarInput), async (c) => {
    const id = c.req.param('id');
    const before = (await c.var.ctx.db.select().from(pillars).where(eq(pillars.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    const [after] = await c.var.ctx.db.update(pillars).set({ ...c.req.valid('json'), updatedAt: nowIso() }).where(eq(pillars.id, id)).returning();
    await audit(c, 'pillar.update', 'pillars', id, before, after);
    return c.json(after);
  });

/* ------------------------------------------------------------------ */
/* Board of directors (governance list: super admins only)              */
/* ------------------------------------------------------------------ */
const boardRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('content:read'), async (c) => c.json(await c.var.ctx.db.select().from(boardMembers).orderBy(boardMembers.sortOrder, boardMembers.name)))
  .post('/', requirePerm('status:write'), json(boardMemberInput), async (c) => {
    const [row] = await c.var.ctx.db.insert(boardMembers).values({ id: newId('brd'), ...c.req.valid('json') }).returning();
    await audit(c, 'board.create', 'board_members', row!.id, null, row);
    return c.json(row, 201);
  })
  .put('/:id', requirePerm('status:write'), json(boardMemberInput), async (c) => {
    const id = c.req.param('id');
    const before = (await c.var.ctx.db.select().from(boardMembers).where(eq(boardMembers.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    const [after] = await c.var.ctx.db.update(boardMembers).set({ ...c.req.valid('json'), updatedAt: nowIso() }).where(eq(boardMembers.id, id)).returning();
    await audit(c, 'board.update', 'board_members', id, before, after);
    return c.json(after);
  })
  .delete('/:id', requirePerm('status:write'), async (c) => {
    const id = c.req.param('id');
    const before = (await c.var.ctx.db.select().from(boardMembers).where(eq(boardMembers.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    await c.var.ctx.db.delete(boardMembers).where(eq(boardMembers.id, id));
    await audit(c, 'board.delete', 'board_members', id, before, null);
    return c.json({ ok: true });
  });

/* ------------------------------------------------------------------ */
/* Projects (+ milestones, replaced atomically)                         */
/* ------------------------------------------------------------------ */
const projectRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('content:read'), async (c) => {
    const [rows, ms] = await Promise.all([
      c.var.ctx.db.select().from(projects).orderBy(desc(projects.updatedAt)),
      c.var.ctx.db.select().from(projectMilestones).orderBy(projectMilestones.sortOrder),
    ]);
    return c.json(rows.map((p) => ({ ...p, milestones: ms.filter((m) => m.projectId === p.id) })));
  })
  .post('/', requirePerm('content:write'), json(projectInput), async (c) => saveProject(c, null, c.req.valid('json')))
  .put('/:id', requirePerm('content:write'), json(projectInput), async (c) => saveProject(c, c.req.param('id'), c.req.valid('json')))
  .delete('/:id', requirePerm('content:write'), async (c) => {
    const id = c.req.param('id');
    const before = (await c.var.ctx.db.select().from(projects).where(eq(projects.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    if (before.published) return c.json({ error: 'UNPUBLISH_FIRST' }, 409);
    await removeMediaOf(c, 'project', id);
    await c.var.ctx.db.delete(projects).where(eq(projects.id, id));
    await audit(c, 'project.delete', 'projects', id, before, null);
    return c.json({ ok: true });
  });

async function saveProject(c: C, id: string | null, input: z.infer<typeof projectInput>) {
  const { milestones, objectivesEn, ...v } = input;
  const db = c.var.ctx.db;
  const pillar = (await db.select({ id: pillars.id }).from(pillars).where(eq(pillars.id, v.pillarId)).limit(1))[0];
  if (!pillar) return c.json({ error: 'UNKNOWN_PILLAR' }, 400);
  const before = id ? (await db.select().from(projects).where(eq(projects.id, id)).limit(1))[0] : null;
  if (id && !before) return c.json({ error: 'NOT_FOUND' }, 404);
  const projectId = id ?? newId('prj');
  const row = {
    ...v,
    objectivesEn: JSON.stringify(objectivesEn),
    verifiedAt: v.verified ? (before?.verified ? before.verifiedAt : nowIso()) : null,
    updatedAt: nowIso(),
  };
  const msRows = milestones.map((m, i) => ({ id: newId('ms'), projectId, sortOrder: i, ...m, completedAt: m.status === 'done' ? nowIso() : null }));
  await db.batch([
    id ? db.update(projects).set(row).where(eq(projects.id, id)) : db.insert(projects).values({ id: projectId, ...row }),
    db.delete(projectMilestones).where(eq(projectMilestones.projectId, projectId)),
    ...msRows.map((m) => db.insert(projectMilestones).values(m)),
  ] as unknown as Parameters<typeof db.batch>[0]);
  const after = (await db.select().from(projects).where(eq(projects.id, projectId)).limit(1))[0];
  await audit(c, id ? 'project.update' : 'project.create', 'projects', projectId, before, { ...after, milestones: msRows.length });
  return c.json(after, id ? 200 : 201);
}

/* ------------------------------------------------------------------ */
/* Field updates (PII-guarded)                                          */
/* ------------------------------------------------------------------ */
const updateRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('content:read'), async (c) => c.json(await c.var.ctx.db.select().from(fieldUpdates).orderBy(desc(fieldUpdates.eventDate)).limit(500)))
  .post('/scan', requirePerm('content:write'), async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as Record<string, string | undefined>;
    return c.json({ findings: scanPii(b.titleEn, b.bodyEn, b.itemsSummaryEn) });
  })
  .post('/', requirePerm('content:write'), json(fieldUpdateInput), async (c) => saveUpdate(c, null, c.req.valid('json')))
  .put('/:id', requirePerm('content:write'), json(fieldUpdateInput), async (c) => saveUpdate(c, c.req.param('id'), c.req.valid('json')))
  .delete('/:id', requirePerm('content:write'), async (c) => {
    const id = c.req.param('id');
    const before = (await c.var.ctx.db.select().from(fieldUpdates).where(eq(fieldUpdates.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    await removeMediaOf(c, 'field_update', id);
    await c.var.ctx.db.delete(fieldUpdates).where(eq(fieldUpdates.id, id));
    await audit(c, 'field_update.delete', 'field_updates', id, before, null);
    return c.json({ ok: true });
  });

async function saveUpdate(c: C, id: string | null, v: z.infer<typeof fieldUpdateInput>) {
  const db = c.var.ctx.db;
  const findings = scanPii(v.titleEn, v.bodyEn, v.itemsSummaryEn);
  if (v.status === 'published') {
    const blockers = publicationBlockers(findings, v.piiReviewed);
    if (blockers.length) return c.json({ error: 'PII_REVIEW_REQUIRED', findings: blockers }, 422);
  }
  const before = id ? (await db.select().from(fieldUpdates).where(eq(fieldUpdates.id, id)).limit(1))[0] : null;
  if (id && !before) return c.json({ error: 'NOT_FOUND' }, 404);
  const row = {
    ...v,
    piiFlags: JSON.stringify(findings),
    publishedAt: v.status === 'published' ? (before?.publishedAt ?? nowIso()) : null,
    updatedAt: nowIso(),
  };
  const [after] = id
    ? await db.update(fieldUpdates).set(row).where(eq(fieldUpdates.id, id)).returning()
    : await db.insert(fieldUpdates).values({ id: newId('fu'), ...row, createdBy: c.var.session!.userId }).returning();
  await audit(c, id ? 'field_update.update' : 'field_update.create', 'field_updates', after!.id, before, after);
  return c.json({ update: after, findings }, id ? 200 : 201);
}

/* ------------------------------------------------------------------ */
/* Financial reports                                                    */
/* ------------------------------------------------------------------ */
const reportRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('content:read'), async (c) => c.json(await c.var.ctx.db.select().from(financialReports).orderBy(desc(financialReports.periodEnd))))
  .post('/', requirePerm('reports:write'), json(financialReportInput), async (c) => {
    const v = c.req.valid('json');
    const [row] = await c.var.ctx.db.insert(financialReports).values({ id: newId('rep'), ...v, publishedAt: v.status === 'published' ? nowIso() : null }).returning();
    await audit(c, 'report.create', 'financial_reports', row!.id, null, row);
    return c.json(row, 201);
  })
  .put('/:id', requirePerm('reports:write'), json(financialReportInput), async (c) => {
    const id = c.req.param('id');
    const v = c.req.valid('json');
    const before = (await c.var.ctx.db.select().from(financialReports).where(eq(financialReports.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    const [after] = await c.var.ctx.db
      .update(financialReports)
      .set({ ...v, publishedAt: v.status === 'published' ? (before.publishedAt ?? nowIso()) : null, updatedAt: nowIso() })
      .where(eq(financialReports.id, id))
      .returning();
    await audit(c, 'report.update', 'financial_reports', id, before, after);
    return c.json(after);
  })
  .delete('/:id', requirePerm('reports:write'), async (c) => {
    const id = c.req.param('id');
    const before = (await c.var.ctx.db.select().from(financialReports).where(eq(financialReports.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    if (before.status === 'published') return c.json({ error: 'UNPUBLISH_FIRST' }, 409);
    await c.var.ctx.db.delete(financialReports).where(eq(financialReports.id, id));
    await audit(c, 'report.delete', 'financial_reports', id, before, null);
    return c.json({ ok: true });
  });

/* ------------------------------------------------------------------ */
/* Crypto networks & transactions                                       */
/* ------------------------------------------------------------------ */
const cryptoRoutes = new Hono<AppEnv>()
  .get('/networks', requirePerm('content:read'), async (c) => {
    const rows = await c.var.ctx.db.select().from(cryptoNetworks);
    return c.json(rows.map((r) => ({ ...r, meta: getNetwork(r.id) ?? null })));
  })
  .put('/networks/:id', requirePerm('networks:write'), json(networkConfigInput), async (c) => {
    const id = c.req.param('id');
    const net = getNetwork(id);
    if (!net) return c.json({ error: 'UNKNOWN_NETWORK' }, 404);
    const v = c.req.valid('json');
    if (v.receivingAddress && !ADDRESS_VALIDATORS[net.kind](v.receivingAddress)) {
      return c.json({ error: 'ADDRESS_NETWORK_MISMATCH', message: `Not a valid ${net.name.en} address.` }, 400);
    }
    if (v.enabled && !v.receivingAddress) return c.json({ error: 'ADDRESS_REQUIRED' }, 400);
    const before = (await c.var.ctx.db.select().from(cryptoNetworks).where(eq(cryptoNetworks.id, id)).limit(1))[0];
    const [after] = await c.var.ctx.db
      .insert(cryptoNetworks)
      .values({ id, ...v, updatedAt: nowIso(), updatedBy: c.var.session!.email })
      .onConflictDoUpdate({ target: cryptoNetworks.id, set: { ...v, updatedAt: nowIso(), updatedBy: c.var.session!.email } })
      .returning();
    await audit(c, 'crypto_network.update', 'crypto_networks', id, before ?? null, after);
    return c.json(after);
  })
  .get('/transactions', requirePerm('content:read'), async (c) => {
    const status = c.req.query('status');
    const q = c.var.ctx.db.select().from(cryptoTransactions);
    const rows = await (status === 'submitted' || status === 'verified' || status === 'rejected' ? q.where(eq(cryptoTransactions.status, status)) : q).orderBy(desc(cryptoTransactions.createdAt)).limit(500);
    return c.json(rows);
  })
  .post('/transactions/:id/verify', requirePerm('crypto:verify'), async (c) => {
    const id = c.req.param('id');
    const db = c.var.ctx.db;
    const tx = (await db.select().from(cryptoTransactions).where(eq(cryptoTransactions.id, id)).limit(1))[0];
    if (!tx) return c.json({ error: 'NOT_FOUND' }, 404);
    const net = getNetwork(tx.networkId);
    const asset = net?.assets.find((a) => a.symbol === tx.asset);
    const cfg = (await db.select().from(cryptoNetworks).where(eq(cryptoNetworks.id, tx.networkId)).limit(1))[0];
    if (!net || !asset || !cfg) return c.json({ error: 'NETWORK_CONFIG_MISSING' }, 409);
    const outcome = await verifyOnChain({ network: net, asset, txHash: tx.txHash, receivingAddress: tx.toAddress, minConfirmations: cfg.minConfirmations, env: c.env });
    if (outcome.status === 'verified' || outcome.status === 'rejected') {
      const [after] = await db
        .update(cryptoTransactions)
        .set({ status: outcome.status, confirmations: 'confirmations' in outcome ? outcome.confirmations : null, verificationNote: outcome.note, verifiedAt: nowIso(), verifiedBy: c.var.session!.email })
        .where(eq(cryptoTransactions.id, id))
        .returning();
      await audit(c, `crypto_tx.${outcome.status}`, 'crypto_transactions', id, tx, after);
    }
    return c.json({ outcome });
  })
  .post('/transactions/:id/review', requirePerm('crypto:verify'), json(cryptoReviewInput), async (c) => {
    const id = c.req.param('id');
    const v = c.req.valid('json');
    const before = (await c.var.ctx.db.select().from(cryptoTransactions).where(eq(cryptoTransactions.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    const [after] = await c.var.ctx.db
      .update(cryptoTransactions)
      .set({ status: v.status, verificationNote: `Manual review: ${v.note}`, verifiedAt: nowIso(), verifiedBy: c.var.session!.email })
      .where(eq(cryptoTransactions.id, id))
      .returning();
    await audit(c, `crypto_tx.manual_${v.status}`, 'crypto_transactions', id, before, after);
    return c.json(after);
  });

/* ------------------------------------------------------------------ */
/* Waitlist (privacy controls)                                          */
/* ------------------------------------------------------------------ */
const maskEmail = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_m, a: string, b: string, d: string) => `${a}${'•'.repeat(Math.min(6, b.length))}${d}`);

const noticeRoutes = new Hono<AppEnv>()
  .get('/donations-open', requirePerm('waitlist:read'), async (c) => c.json(await noticeProgress(c.var.ctx)))
  .post('/donations-open/batch', requirePerm('donations:toggle'), async (c) => {
    try {
      const r = await sendNoticeBatch(c.var.ctx);
      if (r.sent > 0) await writeAudit(c.var.ctx, actor(c), 'notice.donations_open.batch', 'waitlist_subscribers', null, r, meta(c));
      return c.json(r);
    } catch (e) {
      if (e instanceof NoticeError) {
        if (e.code === 'SEND_FAILED') await writeAudit(c.var.ctx, actor(c), 'notice.donations_open.failed', 'waitlist_subscribers', null, { error: e.message }, meta(c));
        return c.json({ error: e.code, message: e.message }, e.code === 'SEND_FAILED' ? 502 : 409);
      }
      throw e;
    }
  });

const waitlistRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('waitlist:read'), async (c) => {
    const rows = await c.var.ctx.db.select().from(waitlistSubscribers).orderBy(desc(waitlistSubscribers.createdAt)).limit(1000);
    const reveal = c.req.query('reveal') === '1';
    if (reveal) await writeAudit(c.var.ctx, actor(c), 'waitlist.reveal', 'waitlist_subscribers', null, { count: rows.length }, meta(c));
    return c.json(
      rows.map(({ emailHash: _h, unsubscribeTokenHash: _t, ...r }) => ({ ...r, email: reveal ? r.email : maskEmail(r.email) })),
    );
  })
  .get('/export.csv', requirePerm('waitlist:export'), async (c) => {
    const rows = await c.var.ctx.db.select().from(waitlistSubscribers).where(eq(waitlistSubscribers.status, 'subscribed'));
    await writeAudit(c.var.ctx, actor(c), 'waitlist.export', 'waitlist_subscribers', null, { count: rows.length }, meta(c));
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="gaza-light-waitlist-${nowIso().slice(0, 10)}.csv"`);
    return c.body(toCsv(rows, ['email', 'locale', 'interests', 'consentVersion', 'consentedAt', 'createdAt']));
  })
  .delete('/:id', requirePerm('waitlist:delete'), async (c) => {
    const id = c.req.param('id');
    const res = await c.var.ctx.db.delete(waitlistSubscribers).where(eq(waitlistSubscribers.id, id)).returning({ id: waitlistSubscribers.id });
    if (!res.length) return c.json({ error: 'NOT_FOUND' }, 404);
    // Erasure: the audit entry records that a deletion happened, never the email.
    await writeAudit(c.var.ctx, actor(c), 'waitlist.erase', 'waitlist_subscribers', id, {}, meta(c));
    return c.json({ ok: true });
  });

/* ------------------------------------------------------------------ */
/* Audit log                                                            */
/* ------------------------------------------------------------------ */
const auditRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('audit:read'), async (c) => {
    const before = Number(c.req.query('before') ?? '0');
    const q = c.var.ctx.db.select().from(auditLog);
    const rows = await (before > 0 ? q.where(lt(auditLog.id, before)) : q).orderBy(desc(auditLog.id)).limit(100);
    return c.json({ entries: rows, nextBefore: rows.length === 100 ? rows[rows.length - 1]!.id : null });
  })
  .get('/verify', requirePerm('audit:read'), async (c) => c.json(await verifyAuditChain(c.var.ctx)));

/* ------------------------------------------------------------------ */
/* Admin users                                                          */
/* ------------------------------------------------------------------ */
const userRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('users:manage'), async (c) =>
    c.json(
      await c.var.ctx.db
        .select({ id: adminUsers.id, email: adminUsers.email, name: adminUsers.name, role: adminUsers.role, active: adminUsers.active, totpEnabled: adminUsers.totpEnabled, lastLoginAt: adminUsers.lastLoginAt, createdAt: adminUsers.createdAt })
        .from(adminUsers),
    ),
  )
  .post('/', requirePerm('users:manage'), json(adminUserInput), async (c) => {
    const { password, ...v } = c.req.valid('json');
    const exists = (await c.var.ctx.db.select({ id: adminUsers.id }).from(adminUsers).where(eq(adminUsers.email, v.email)).limit(1))[0];
    if (exists) return c.json({ error: 'EMAIL_TAKEN' }, 409);
    const [row] = await c.var.ctx.db.insert(adminUsers).values({ id: newId('usr'), ...v, passwordHash: await hashPassword(password) }).returning({ id: adminUsers.id, email: adminUsers.email, role: adminUsers.role });
    await audit(c, 'user.create', 'admin_users', row!.id, null, row);
    return c.json(row, 201);
  })
  .patch('/:id', requirePerm('users:manage'), json(adminUserPatch), async (c) => {
    const id = c.req.param('id');
    if (id === c.var.session!.userId) return c.json({ error: 'CANNOT_MODIFY_SELF' }, 409);
    const before = (await c.var.ctx.db.select({ id: adminUsers.id, role: adminUsers.role, active: adminUsers.active }).from(adminUsers).where(eq(adminUsers.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    const patch = c.req.valid('json');
    const current = (await c.var.ctx.db.select({ v: adminUsers.sessionVersion }).from(adminUsers).where(eq(adminUsers.id, id)).limit(1))[0]!;
    const [after] = await c.var.ctx.db
      .update(adminUsers)
      .set({ ...patch, ...(patch.active === false || patch.role ? { sessionVersion: current.v + 1 } : {}) })
      .where(eq(adminUsers.id, id))
      .returning({ id: adminUsers.id, role: adminUsers.role, active: adminUsers.active });
    await audit(c, 'user.update', 'admin_users', id, before, after);
    return c.json(after);
  })
  .post('/:id/reset-mfa', requirePerm('users:manage'), async (c) => {
    const id = c.req.param('id');
    if (id === c.var.session!.userId) return c.json({ error: 'CANNOT_MODIFY_SELF' }, 409);
    if (!(await resetMfa(c.var.ctx, id))) return c.json({ error: 'NOT_FOUND' }, 404);
    await audit(c, 'user.mfa_reset', 'admin_users', id, null, null);
    return c.json({ ok: true });
  });


/* ------------------------------------------------------------------ */
/* Media: photos and video for projects / field updates                 */
/* ------------------------------------------------------------------ */
/** Admin view of an asset: never exposes storage keys or upload ids. */
const adminMedia = (a: typeof mediaAssets.$inferSelect) => {
  const { mainKey, thumbKey, posterKey, uploadId, uploadKey, ...rest } = a;
  void uploadId;
  void uploadKey;
  return { ...rest, hasMain: !!mainKey, hasThumb: !!thumbKey, hasPoster: !!posterKey };
};

async function removeMediaOf(c: C, by: 'project' | 'field_update', parentId: string) {
  for (const a of await deleteMediaOf(c.var.ctx, by, parentId)) await audit(c, 'media.delete', 'media_assets', a.id, adminMedia(a), null);
}

async function loadAsset(c: C) {
  return (await c.var.ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, c.req.param('id')!)).limit(1))[0] ?? null;
}

/** Reads a raw request body, refusing anything larger than `max` (checked before and after reading). */
async function rawBody(c: C, max: number): Promise<Uint8Array | null> {
  const declared = Number(c.req.header('content-length') ?? 'NaN');
  if (!Number.isFinite(declared) || declared <= 0 || declared > max) return null;
  const buf = new Uint8Array(await c.req.arrayBuffer());
  return buf.length > 0 && buf.length <= max ? buf : null;
}

async function rejectUpload(c: C, a: typeof mediaAssets.$inferSelect, error: string, detail?: string) {
  await audit(c, 'media.rejected', 'media_assets', a.id, null, { kind: a.kind, error, detail: detail ?? null });
  return c.json({ error, detail }, 422);
}

const mediaRoutes = new Hono<AppEnv>()
  .get('/', requirePerm('content:read'), async (c) => {
    const type = c.req.query('parentType');
    const pid = c.req.query('parentId') ?? '';
    const col = type === 'project' ? mediaAssets.projectId : type === 'field_update' ? mediaAssets.fieldUpdateId : null;
    if (!col || !pid) return c.json({ error: 'BAD_REQUEST' }, 400);
    const rows = await c.var.ctx.db.select().from(mediaAssets).where(eq(col, pid)).orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.createdAt));
    return c.json({ items: rows.map(adminMedia), limits: MEDIA_LIMITS, available: !!bucket(c.var.ctx) });
  })
  .post('/', requirePerm('content:write'), json(mediaCreateInput), async (c) => {
    const b = bucket(c.var.ctx);
    if (!b) return c.json({ error: 'MEDIA_UNAVAILABLE' }, 503);
    const v = c.req.valid('json');
    const db = c.var.ctx.db;
    const parent =
      v.parentType === 'project'
        ? (await db.select({ id: projects.id }).from(projects).where(eq(projects.id, v.parentId)).limit(1))[0]
        : (await db.select({ id: fieldUpdates.id }).from(fieldUpdates).where(eq(fieldUpdates.id, v.parentId)).limit(1))[0];
    if (!parent) return c.json({ error: 'NOT_FOUND' }, 404);
    const col = v.parentType === 'project' ? mediaAssets.projectId : mediaAssets.fieldUpdateId;
    const [{ n }] = (await db.select({ n: count() }).from(mediaAssets).where(eq(col, v.parentId))) as [{ n: number }];
    if (n >= MEDIA_LIMITS.maxPerParent) return c.json({ error: 'MEDIA_LIMIT_REACHED', max: MEDIA_LIMITS.maxPerParent }, 409);
    if (v.kind === 'image' && v.sizeBytes > MEDIA_LIMITS.imageBytes) return c.json({ error: 'FILE_TOO_LARGE', max: MEDIA_LIMITS.imageBytes }, 413);
    if (v.kind === 'video' && v.sizeBytes > MEDIA_LIMITS.videoBytes) return c.json({ error: 'FILE_TOO_LARGE', max: MEDIA_LIMITS.videoBytes }, 413);

    const id = newId('med');
    let uploadId: string | null = null;
    let uploadKey: string | null = null;
    if (v.kind === 'video') {
      uploadKey = keyFor(id, 'upload');
      uploadId = (await b.createMultipartUpload(uploadKey)).uploadId;
    }
    const [row] = await db
      .insert(mediaAssets)
      .values({
        id,
        projectId: v.parentType === 'project' ? v.parentId : null,
        fieldUpdateId: v.parentType === 'field_update' ? v.parentId : null,
        kind: v.kind,
        mime: v.kind === 'image' ? 'image/jpeg' : 'video/mp4',
        sizeBytes: v.sizeBytes,
        sortOrder: n,
        uploadId,
        uploadKey,
        createdBy: c.var.session!.email,
      })
      .returning();
    await audit(c, 'media.create', 'media_assets', id, null, adminMedia(row!));
    return c.json({ item: adminMedia(row!), partBytes: MEDIA_LIMITS.partBytes }, 201);
  })
  .put('/:id/parts/:n', requirePerm('content:write'), async (c) => {
    const a = await loadAsset(c);
    const b = bucket(c.var.ctx);
    if (!a) return c.json({ error: 'NOT_FOUND' }, 404);
    if (!b) return c.json({ error: 'MEDIA_UNAVAILABLE' }, 503);
    if (a.kind !== 'video' || a.status !== 'uploading' || !a.uploadId || !a.uploadKey) return c.json({ error: 'NOT_UPLOADING' }, 409);
    const n = Number(c.req.param('n'));
    const total = Math.ceil(a.sizeBytes / MEDIA_LIMITS.partBytes);
    if (!Number.isInteger(n) || n < 1 || n > total) return c.json({ error: 'BAD_PART' }, 400);
    const expected = n < total ? MEDIA_LIMITS.partBytes : a.sizeBytes - (total - 1) * MEDIA_LIMITS.partBytes;
    const body = await rawBody(c, expected);
    if (!body || body.length !== expected) return c.json({ error: 'BAD_PART_SIZE', expected }, 400);
    const part = await b.resumeMultipartUpload(a.uploadKey, a.uploadId).uploadPart(n, body);
    return c.json({ partNumber: part.partNumber, etag: part.etag });
  })
  .post('/:id/complete', requirePerm('content:write'), json(mediaCompleteInput), async (c) => {
    const a = await loadAsset(c);
    const b = bucket(c.var.ctx);
    if (!a) return c.json({ error: 'NOT_FOUND' }, 404);
    if (!b) return c.json({ error: 'MEDIA_UNAVAILABLE' }, 503);
    if (a.kind !== 'video' || a.status !== 'uploading' || !a.uploadId || !a.uploadKey) return c.json({ error: 'NOT_UPLOADING' }, 409);
    const { parts } = c.req.valid('json');
    const total = Math.ceil(a.sizeBytes / MEDIA_LIMITS.partBytes);
    const sorted = [...parts].sort((x, y) => x.partNumber - y.partNumber);
    if (sorted.length !== total || sorted.some((p, i) => p.partNumber !== i + 1)) return c.json({ error: 'BAD_PART' }, 400);
    let obj: R2Object;
    try {
      obj = await b.resumeMultipartUpload(a.uploadKey, a.uploadId).complete(sorted);
    } catch {
      return c.json({ error: 'UPLOAD_INCOMPLETE' }, 400);
    }
    if (obj.size !== a.sizeBytes || obj.size > MEDIA_LIMITS.videoBytes) {
      await b.delete(a.uploadKey);
      await c.var.ctx.db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
      return rejectUpload(c, a, 'FILE_TOO_LARGE');
    }
    const r = await finalizeVideo(b, a.id, a.uploadKey, obj.size);
    if (!r.ok) {
      await c.var.ctx.db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
      return rejectUpload(c, a, r.error, r.detail);
    }
    const [after] = await c.var.ctx.db
      .update(mediaAssets)
      .set({
        status: 'ready',
        mime: r.mime,
        mainKey: r.key,
        uploadId: null,
        uploadKey: null,
        sanitizeReport: JSON.stringify({ removed: r.removed, tracks: r.tracks }),
        updatedAt: nowIso(),
      })
      .where(eq(mediaAssets.id, a.id))
      .returning();
    await audit(c, 'media.upload_complete', 'media_assets', a.id, adminMedia(a), adminMedia(after!));
    return c.json({ item: adminMedia(after!) });
  })
  .put('/:id/file/:variant', requirePerm('content:write'), async (c) => {
    const a = await loadAsset(c);
    const b = bucket(c.var.ctx);
    const variant = c.req.param('variant') as Variant;
    if (!a) return c.json({ error: 'NOT_FOUND' }, 404);
    if (!b) return c.json({ error: 'MEDIA_UNAVAILABLE' }, 503);
    const allowed = a.kind === 'image' ? variant === 'main' || variant === 'thumb' : variant === 'poster';
    if (!VARIANTS.includes(variant) || !allowed) return c.json({ error: 'BAD_VARIANT' }, 400);
    // A ready file is never replaced in place: delete it and upload again (so nothing skips review).
    if (variant === 'main' && a.status !== 'uploading') return c.json({ error: 'ALREADY_UPLOADED' }, 409);
    if (variant === 'thumb' && !a.mainKey) return c.json({ error: 'MAIN_FIRST' }, 409);
    if (a.kind === 'video' && a.status !== 'ready') return c.json({ error: 'NOT_READY' }, 409);
    const max = variant === 'main' ? MEDIA_LIMITS.imageBytes : MEDIA_LIMITS.thumbBytes;
    const body = await rawBody(c, max);
    if (!body) return c.json({ error: 'FILE_TOO_LARGE', max }, 413);
    const r = sanitizeJpeg(body);
    if (!r.ok) {
      if (variant === 'main') await c.var.ctx.db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
      return rejectUpload(c, a, r.error);
    }
    const maxDim = variant === 'main' ? MEDIA_LIMITS.maxDimension : 1600;
    if (r.width > maxDim || r.height > maxDim) {
      if (variant === 'main') await c.var.ctx.db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
      return rejectUpload(c, a, 'IMAGE_TOO_LARGE', `${r.width}x${r.height}`);
    }
    const key = keyFor(a.id, variant);
    await b.put(key, r.bytes, { httpMetadata: { contentType: 'image/jpeg' } });
    const report = { removed: r.removed, trailingBytes: r.trailingBytes };
    const set =
      variant === 'main'
        ? { mainKey: key, status: 'ready' as const, width: r.width, height: r.height, sizeBytes: r.bytes.length, sanitizeReport: JSON.stringify(report) }
        : variant === 'thumb'
          ? { thumbKey: key }
          : { posterKey: key, width: a.width ?? r.width, height: a.height ?? r.height };
    // New public bytes (thumbnail / poster) need a fresh privacy check.
    const review = variant === 'main' ? {} : { privacyConfirmed: false, privacyConfirmedBy: null, privacyConfirmedAt: null };
    const [after] = await c.var.ctx.db.update(mediaAssets).set({ ...set, ...review, updatedAt: nowIso() }).where(eq(mediaAssets.id, a.id)).returning();
    await audit(c, variant === 'main' ? 'media.upload_complete' : 'media.upload_variant', 'media_assets', a.id, adminMedia(a), adminMedia(after!));
    return c.json({ item: adminMedia(after!), removed: r.removed });
  })
  .patch('/:id', requirePerm('content:write'), json(mediaPatchInput), async (c) => {
    const a = await loadAsset(c);
    if (!a) return c.json({ error: 'NOT_FOUND' }, 404);
    const v = c.req.valid('json');
    const next = { ...a, ...v };
    if (v.role === 'cover' && (!a.projectId || a.kind !== 'image')) return c.json({ error: 'COVER_PROJECT_IMAGE_ONLY' }, 400);
    const confirming = v.privacyConfirmed === true && !a.privacyConfirmed;
    if (next.privacyConfirmed) {
      if (a.status !== 'ready') return c.json({ error: 'NOT_READY' }, 409);
      if (!next.altEn.trim()) return c.json({ error: 'ALT_TEXT_REQUIRED' }, 422);
      const blockers = publicationBlockers(scanPii(next.altEn, next.captionEn), false);
      if (blockers.length) return c.json({ error: 'PII_REVIEW_REQUIRED', findings: blockers }, 422);
    }
    const db = c.var.ctx.db;
    if (v.role === 'cover') {
      await db.update(mediaAssets).set({ role: 'gallery', updatedAt: nowIso() }).where(and(eq(mediaAssets.projectId, a.projectId!), eq(mediaAssets.role, 'cover'), ne(mediaAssets.id, a.id)));
    }
    const privacy =
      v.privacyConfirmed === undefined
        ? {}
        : v.privacyConfirmed
          ? confirming
            ? { privacyConfirmedBy: c.var.session!.email, privacyConfirmedAt: nowIso() }
            : {}
          : { privacyConfirmedBy: null, privacyConfirmedAt: null };
    const [after] = await db.update(mediaAssets).set({ ...v, ...privacy, updatedAt: nowIso() }).where(eq(mediaAssets.id, a.id)).returning();
    const action = confirming ? 'media.privacy_confirm' : v.privacyConfirmed === false && a.privacyConfirmed ? 'media.privacy_revoke' : 'media.update';
    await audit(c, action, 'media_assets', a.id, adminMedia(a), adminMedia(after!));
    return c.json({ item: adminMedia(after!) });
  })
  .delete('/:id', requirePerm('content:write'), async (c) => {
    const a = await loadAsset(c);
    if (!a) return c.json({ error: 'NOT_FOUND' }, 404);
    await deleteObjects(bucket(c.var.ctx), a);
    await c.var.ctx.db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
    await audit(c, 'media.delete', 'media_assets', a.id, adminMedia(a), null);
    return c.json({ ok: true });
  })
  .get('/:id/file/:variant', requirePerm('content:read'), async (c) => {
    const a = await loadAsset(c);
    const b = bucket(c.var.ctx);
    const variant = c.req.param('variant') as Variant;
    if (!a || !b || !VARIANTS.includes(variant)) return c.json({ error: 'NOT_FOUND' }, 404);
    const key = variantKey(a, variant);
    if (!key) return c.json({ error: 'NOT_FOUND' }, 404);
    return serveObject(b, key, variantMime(a, variant), c.req.raw, 'private, no-store');
  });

export const adminRoutes = new Hono<AppEnv>()
  .route('/auth', auth)
  .use('*', async (c, next) => (c.req.path.startsWith('/api/admin/auth/') ? next() : requireAuth(c, next)))
  .route('/status', status)
  .route('/board', boardRoutes)
  .route('/pillars', pillarRoutes)
  .route('/projects', projectRoutes)
  .route('/field-updates', updateRoutes)
  .route('/media', mediaRoutes)
  .route('/reports', reportRoutes)
  .route('/crypto', cryptoRoutes)
  .route('/waitlist', waitlistRoutes)
  .route('/notice', noticeRoutes)
  .route('/audit', auditRoutes)
  .route('/users', userRoutes);
