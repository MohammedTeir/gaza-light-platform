/**
 * Admin & governance API. Every mutating route:
 *   1. requires an authenticated session + RBAC permission,
 *   2. validates input with Zod,
 *   3. writes an append-only audit entry (who / what / before→after),
 *   4. invalidates only the affected KV keys.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { desc, eq, lt } from 'drizzle-orm';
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
  mfaCodeInput,
  networkConfigInput,
  pillarInput,
  projectInput,
  statusInput,
} from '../../../validation';
import {
  adminUsers,
  auditLog,
  cryptoNetworks,
  cryptoTransactions,
  fieldUpdates,
  financialReports,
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
    await c.var.ctx.db.delete(projects).where(eq(projects.id, id));
    await audit(c, 'project.delete', 'projects', id, before, null);
    return c.json({ ok: true });
  });

async function saveProject(c: C, id: string | null, input: z.infer<typeof projectInput>) {
  const { milestones, objectivesEn, objectivesAr, ...v } = input;
  const db = c.var.ctx.db;
  const pillar = (await db.select({ id: pillars.id }).from(pillars).where(eq(pillars.id, v.pillarId)).limit(1))[0];
  if (!pillar) return c.json({ error: 'UNKNOWN_PILLAR' }, 400);
  const before = id ? (await db.select().from(projects).where(eq(projects.id, id)).limit(1))[0] : null;
  if (id && !before) return c.json({ error: 'NOT_FOUND' }, 404);
  const projectId = id ?? newId('prj');
  const row = {
    ...v,
    objectivesEn: JSON.stringify(objectivesEn),
    objectivesAr: JSON.stringify(objectivesAr),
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
    return c.json({ findings: scanPii(b.titleEn, b.titleAr, b.bodyEn, b.bodyAr, b.itemsSummaryEn, b.itemsSummaryAr) });
  })
  .post('/', requirePerm('content:write'), json(fieldUpdateInput), async (c) => saveUpdate(c, null, c.req.valid('json')))
  .put('/:id', requirePerm('content:write'), json(fieldUpdateInput), async (c) => saveUpdate(c, c.req.param('id'), c.req.valid('json')))
  .delete('/:id', requirePerm('content:write'), async (c) => {
    const id = c.req.param('id');
    const before = (await c.var.ctx.db.select().from(fieldUpdates).where(eq(fieldUpdates.id, id)).limit(1))[0];
    if (!before) return c.json({ error: 'NOT_FOUND' }, 404);
    await c.var.ctx.db.delete(fieldUpdates).where(eq(fieldUpdates.id, id));
    await audit(c, 'field_update.delete', 'field_updates', id, before, null);
    return c.json({ ok: true });
  });

async function saveUpdate(c: C, id: string | null, v: z.infer<typeof fieldUpdateInput>) {
  const db = c.var.ctx.db;
  const findings = scanPii(v.titleEn, v.titleAr, v.bodyEn, v.bodyAr, v.itemsSummaryEn, v.itemsSummaryAr);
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

export const adminRoutes = new Hono<AppEnv>()
  .route('/auth', auth)
  .use('*', async (c, next) => (c.req.path.startsWith('/api/admin/auth/') ? next() : requireAuth(c, next)))
  .route('/status', status)
  .route('/pillars', pillarRoutes)
  .route('/projects', projectRoutes)
  .route('/field-updates', updateRoutes)
  .route('/reports', reportRoutes)
  .route('/crypto', cryptoRoutes)
  .route('/waitlist', waitlistRoutes)
  .route('/notice', noticeRoutes)
  .route('/audit', auditRoutes)
  .route('/users', userRoutes);
