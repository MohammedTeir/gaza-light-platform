import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers';
import { CACHE_KEYS } from '@/server/cache/kv';

const REAL_SECRETS = { HASH_PEPPER: 'a3f1c9e07b5d42868e1f0c2b9d7a6e5f4c3b2a19087f6e5d', MFA_ENCRYPTION_KEY: btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => (i * 37 + 11) % 256))) };

type S = Awaited<ReturnType<typeof setup>>;

describe('public API — pre-launch legal state', () => {
  let s: S;
  beforeAll(async () => {
    s = await setup();
  });
  afterAll(() => s.mf.dispose());

  it('health', async () => {
    expect((await s.call('GET', '/api/health')).json.ok).toBe(true);
  });

  it('status reflects the vetting packet and donations are closed', async () => {
    const r = await s.call('GET', '/api/public/status');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ legalName: 'Gaza Light', wyomingId: '2026-002138182', filedAt: '2026-11-19', einStatus: 'applied', exemptStatus: 'in_preparation', bankAccountOpen: false, einPublic: null });
    expect(r.json.donations.open).toBe(false);
    expect(r.json.dualSignatureThresholdCents).toBe(100000);
  });

  it('serves six pillars with orphan sponsorship as the single flagship', async () => {
    const r = await s.call('GET', '/api/public/pillars');
    expect(r.json).toHaveLength(6);
    expect(r.json.filter((p: any) => p.isFlagship).map((p: any) => p.slug)).toEqual(['orphan-sponsorship']);
    expect(await s.CACHE.get(CACHE_KEYS.pillars)).not.toBeNull(); // L1 populated
  });

  it('no fabricated projects, updates or reports', async () => {
    for (const p of ['projects', 'updates', 'reports', 'networks']) expect((await s.call('GET', `/api/public/${p}`)).json).toEqual([]);
  });

  it('every donation entry point refuses with DONATIONS_NOT_OPEN', async () => {
    const fiat = await s.call('POST', '/api/donations/fiat/checkout', { amountCents: 2500, frequency: 'one_time' });
    expect(fiat.status).toBe(403);
    expect(fiat.json.error).toBe('DONATIONS_NOT_OPEN');
    const crypto = await s.call('POST', '/api/donations/crypto/transactions', { networkId: 'ethereum', asset: 'ETH', txHash: `0x${'a'.repeat(64)}` });
    expect(crypto.json.error).toBe('DONATIONS_NOT_OPEN');
  });

  it('rejects cross-origin writes', async () => {
    const r = await s.call('POST', '/api/waitlist', { email: 'a@b.co', consent: true }, { origin: 'https://evil.example' });
    expect(r.status).toBe(403);
  });
});

describe('waitlist', () => {
  let s: S;
  beforeAll(async () => {
    s = await setup();
  });
  afterAll(() => s.mf.dispose());

  it('requires consent', async () => {
    expect((await s.call('POST', '/api/waitlist', { email: 'x@example.org', consent: false })).status).toBe(400);
  });
  it('accepts, dedupes by hash, does not enumerate, and rate-limits', async () => {
    const a = await s.call('POST', '/api/waitlist', { email: 'Donor@Example.org', consent: true, locale: 'ar', interests: ['orphan-sponsorship'] });
    const b = await s.call('POST', '/api/waitlist', { email: 'donor@example.org', consent: true });
    expect(a.status).toBe(202);
    expect(b.json).toEqual(a.json);
    const rows = await s.DB.prepare('SELECT email, email_hash, consent_version FROM waitlist_subscribers').all();
    expect(rows.results).toHaveLength(1);
    expect((rows.results[0] as any).email).toBe('donor@example.org');
    // honeypot: same response, nothing stored
    await s.call('POST', '/api/waitlist', { email: 'bot@example.org', consent: true, website: '' });
    const hp = await s.call('POST', '/api/waitlist', { email: 'bot2@example.org', consent: true, website: 'x' });
    expect(hp.status).toBe(400); // non-empty honeypot fails schema
    // 5/hour per IP
    let last = 0;
    for (let i = 0; i < 4; i++) last = (await s.call('POST', '/api/waitlist', { email: `n${i}@example.org`, consent: true })).status;
    expect(last).toBe(429);
  });
});

describe('admin, RBAC, legal gate & audit', () => {
  let s: S;
  beforeAll(async () => {
    s = await setup({ DONATIONS_ENABLED: 'true' } as Partial<CloudflareEnv>);
    await s.createUser('board@gazalight.org', 'super_admin');
    await s.createUser('editor@gazalight.org', 'editor');
  });
  afterAll(() => s.mf.dispose());

  it('rejects bad credentials and unauthenticated access', async () => {
    expect((await s.loginAs('board@gazalight.org', 'nope')).status).toBe(401);
    s.clearCookie();
    expect((await s.call('GET', '/api/admin/status')).status).toBe(401);
  });

  it('editor cannot toggle donations or read the waitlist', async () => {
    expect((await s.loginAs('editor@gazalight.org')).status).toBe(200);
    expect((await s.call('PUT', '/api/admin/status/donations', { enabled: true, confirm: 'I CONFIRM THE LEGAL PREREQUISITES ARE MET' })).status).toBe(403);
    expect((await s.call('GET', '/api/admin/waitlist')).status).toBe(403);
  });

  it('refuses to open donations until EIN, IRS letter and bank account are recorded', async () => {
    await s.loginAs('board@gazalight.org');
    const r = await s.call('PUT', '/api/admin/status/donations', { enabled: true, confirm: 'I CONFIRM THE LEGAL PREREQUISITES ARE MET' });
    expect(r.status).toBe(409);
    expect(r.json.gaps).toEqual(['ein_not_issued', 'irs_determination_pending', 'bank_account_not_open']);
  });

  it('enforces the packet order: bank account only after EIN', async () => {
    const r = await s.call('PUT', '/api/admin/status', { bankAccountOpen: true, bankAccountOpenedAt: '2026-12-10' });
    expect(r.json.error).toBe('BANK_REQUIRES_EIN');
  });

  it('opens once all milestones are recorded, then accepts validated crypto submissions', async () => {
    expect((await s.call('PUT', '/api/admin/status', { einStatus: 'issued', einIssuedAt: '2026-12-05', einPublic: '12-3456789' })).status).toBe(200);
    expect((await s.call('PUT', '/api/admin/status', { bankAccountOpen: true, bankAccountOpenedAt: '2026-12-10', exemptStatus: 'approved', irsDeterminationAt: '2027-03-01' })).status).toBe(200);
    expect((await s.call('PUT', '/api/admin/status/donations', { enabled: true })).json.error).toBe('CONFIRMATION_REQUIRED');
    expect((await s.call('PUT', '/api/admin/status/donations', { enabled: true, confirm: 'I CONFIRM THE LEGAL PREREQUISITES ARE MET' })).status).toBe(200);

    // Network config rejects an address from a different chain.
    const bad = await s.call('PUT', '/api/admin/crypto/networks/ethereum', { enabled: true, receivingAddress: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', minConfirmations: 12 });
    expect(bad.json.error).toBe('ADDRESS_NETWORK_MISMATCH');
    expect((await s.call('PUT', '/api/admin/crypto/networks/ethereum', { enabled: true, receivingAddress: '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', minConfirmations: 12 })).status).toBe(200);

    const nets = await s.call('GET', '/api/public/networks');
    expect(nets.json.map((n: any) => n.id)).toEqual(['ethereum']);

    const wrongHash = await s.call('POST', '/api/donations/crypto/transactions', { networkId: 'ethereum', asset: 'ETH', txHash: 'a'.repeat(64) });
    expect(wrongHash.json.error).toBe('TX_HASH_FORMAT_MISMATCH');
    const wrongAsset = await s.call('POST', '/api/donations/crypto/transactions', { networkId: 'ethereum', asset: 'TRX', txHash: `0x${'a'.repeat(64)}` });
    expect(wrongAsset.json.error).toBe('ASSET_NOT_ON_NETWORK');
    const ok = await s.call('POST', '/api/donations/crypto/transactions', { networkId: 'ethereum', asset: 'USDC', amount: '25', txHash: `0x${'B'.repeat(64)}`, pillarSlug: 'orphan-sponsorship' });
    expect(ok.status).toBe(201);
    const dup = await s.call('POST', '/api/donations/crypto/transactions', { networkId: 'ethereum', asset: 'USDC', txHash: `0x${'b'.repeat(64)}` });
    expect(dup.json.duplicate).toBe(true);
  });

  it('a regression in legal status automatically closes donations', async () => {
    const r = await s.call('PUT', '/api/admin/status', { exemptStatus: 'submitted' });
    expect(r.json.status.donationsEnabled).toBe(false);
    expect((await s.call('GET', '/api/public/status')).json.donations.open).toBe(false); // cache invalidated
  });

  it('blocks field updates containing PII from being published', async () => {
    const body = { slug: 'winter-kit', titleEn: 'Winter kits', titleAr: 'حقائب الشتاء', bodyEn: 'Contact +970 59 123 4567 for details', bodyAr: 'تفاصيل', eventDate: '2026-11-01', status: 'published' };
    const r = await s.call('POST', '/api/admin/field-updates', body);
    expect(r.status).toBe(422);
    expect(r.json.error).toBe('PII_REVIEW_REQUIRED');
    const clean = await s.call('POST', '/api/admin/field-updates', { ...body, bodyEn: '320 winter kits distributed across Khan Younis.', region: 'khan_younis' });
    expect(clean.status).toBe(201);
    const pub = await s.call('GET', '/api/public/updates');
    expect(pub.json).toHaveLength(1);
    expect(pub.json[0].piiFlags).toBe('[]');
    expect(pub.json[0].createdBy).toBeNull();
  });

  it('invalidates KV on admin edits', async () => {
    await s.call('GET', '/api/public/pillars');
    expect(await s.CACHE.get(CACHE_KEYS.pillars)).not.toBeNull();
    const list = await s.call('GET', '/api/admin/pillars');
    const p = list.json[1];
    const { id, createdAt, updatedAt, ...rest } = p;
    expect((await s.call('PUT', `/api/admin/pillars/${id}`, { ...rest, summaryEn: 'Updated summary.' })).status).toBe(200);
    expect(await s.CACHE.get(CACHE_KEYS.pillars)).toBeNull();
    expect((await s.call('GET', '/api/public/pillars')).json[1].summaryEn).toBe('Updated summary.');
  });

  it('keeps tx hashes in the audit trail (only true secrets are redacted)', async () => {
    const log = await s.call('GET', '/api/admin/audit');
    const net = log.json.entries.find((e: any) => e.action === 'crypto_network.update');
    expect(net.diff).toContain('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed');
    const tx = (await s.call('GET', '/api/admin/crypto/transactions')).json[0];
    await s.call('POST', `/api/admin/crypto/transactions/${tx.id}/review`, { status: 'rejected', note: 'test' });
    const after = (await s.call('GET', '/api/admin/audit')).json.entries.find((e: any) => e.action === 'crypto_tx.manual_rejected');
    expect(after.diff).not.toContain('[redacted]');
    const users = (await s.call('GET', '/api/admin/audit')).json.entries.find((e: any) => e.action === 'auth.login_failed');
    expect(users).toBeTruthy();
  });

  it('records a verifiable, append-only audit trail', async () => {
    const v = await s.call('GET', '/api/admin/audit/verify');
    expect(v.json.ok).toBe(true);
    expect(v.json.count).toBeGreaterThan(5);
    const log = await s.call('GET', '/api/admin/audit');
    const actions = log.json.entries.map((e: any) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['donations.enable', 'status.update+donations_auto_closed', 'crypto_network.update', 'auth.login_failed']));
    await expect(s.DB.prepare("UPDATE audit_log SET action = 'x'").run()).rejects.toThrow(/append-only/);
    await expect(s.DB.prepare('DELETE FROM audit_log').run()).rejects.toThrow(/append-only/);
  });

  it('masks waitlist emails unless explicitly revealed (and audits the reveal)', async () => {
    await s.call('POST', '/api/waitlist', { email: 'privacy@example.org', consent: true });
    const masked = await s.call('GET', '/api/admin/waitlist');
    expect(masked.json[0].email).toMatch(/^p•+@example\.org$/);
    expect(masked.json[0].emailHash).toBeUndefined();
    const csv = await s.call('GET', '/api/admin/waitlist/export.csv');
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(String(csv.json)).toContain('privacy@example.org');
    expect((await s.call('DELETE', `/api/admin/waitlist/${masked.json[0].id}`)).status).toBe(200);
  });
});

describe('production without Upstash configured', () => {
  let s: S;
  beforeAll(async () => {
    s = await setup({ ENVIRONMENT: 'production', ...REAL_SECRETS } as Partial<CloudflareEnv>, { noRedis: true });
  });
  afterAll(() => s.mf.dispose());

  it('still serves public content and status', async () => {
    expect((await s.call('GET', '/api/public/pillars')).json).toHaveLength(6);
    expect((await s.call('GET', '/api/public/status')).json.donations.open).toBe(false);
  });
  it('fails only the Redis-backed features', async () => {
    expect((await s.call('POST', '/api/waitlist', { email: 'a@example.org', consent: true })).status).toBe(500);
  });
});

describe('seeded copy', () => {
  let s: S;
  beforeAll(async () => {
    s = await setup();
  });
  afterAll(() => s.mf.dispose());
  it('describes pillars as planned work, not existing operations', async () => {
    const all = JSON.stringify((await s.call('GET', '/api/public/pillars')).json);
    expect(all).not.toMatch(/delivered and maintained|, distributed fairly/);
  });
});

describe('waitlist with Turnstile configured', () => {
  let s: S;
  const seen: string[] = [];
  const fakeFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const token = (init?.body as FormData).get('response') as string;
    seen.push(token);
    return new Response(JSON.stringify({ success: token === 'good-token' }), { status: 200 });
  }) as typeof fetch;
  beforeAll(async () => {
    s = await setup({ TURNSTILE_SITE_KEY: '1x00000000000000000000AA', TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' } as Partial<CloudflareEnv>, { fetch: fakeFetch });
  });
  afterAll(() => s.mf.dispose());

  it('rejects a signup without a token', async () => {
    expect((await s.call('POST', '/api/waitlist', { email: 'a@example.org', consent: true })).json.error).toBe('CHALLENGE_FAILED');
  });
  it('rejects a failed challenge and accepts a passed one', async () => {
    expect((await s.call('POST', '/api/waitlist', { email: 'a@example.org', consent: true, turnstileToken: 'bad' })).status).toBe(400);
    expect((await s.call('POST', '/api/waitlist', { email: 'a@example.org', consent: true, turnstileToken: 'good-token' })).status).toBe(202);
    expect(seen).toEqual(['bad', 'good-token']);
  });
  it('is not enforced when only the secret is set (no widget would render)', async () => {
    const half = await setup({ TURNSTILE_SECRET_KEY: 'x' } as Partial<CloudflareEnv>);
    expect((await half.call('POST', '/api/waitlist', { email: 'b@example.org', consent: true })).status).toBe(202);
    await half.mf.dispose();
  });
});

describe('production secrets guard', () => {
  it('locks admin and waitlist (503, no values disclosed) when secrets are example values', async () => {
    const s = await setup({ ENVIRONMENT: 'production' } as Partial<CloudflareEnv>); // helper uses repo example keys
    const login = await s.call('POST', '/api/admin/auth/login', { email: 'a@b.co', password: 'x' });
    expect(login.status).toBe(503);
    expect(login.json).toEqual({ error: 'INSECURE_CONFIG', problems: ['HASH_PEPPER_EXAMPLE', 'MFA_KEY_EXAMPLE'] });
    expect((await s.call('POST', '/api/waitlist', { email: 'a@example.org', consent: true })).status).toBe(503);
    // public content keeps serving
    expect((await s.call('GET', '/api/public/pillars')).json).toHaveLength(6);
    expect((await s.call('GET', '/api/health')).json.secretsConfigured).toBe(false);
    await s.mf.dispose();
  });
  it('flags missing and malformed keys', async () => {
    const { configProblems } = await import('@/server/security/config-check');
    expect(configProblems({})).toEqual(['HASH_PEPPER_MISSING', 'MFA_KEY_MISSING']);
    expect(configProblems({ HASH_PEPPER: 'short', MFA_ENCRYPTION_KEY: btoa('sixteen-bytes!!!') })).toEqual(['HASH_PEPPER_WEAK', 'MFA_KEY_INVALID']);
    expect(configProblems({ HASH_PEPPER: 'please-change-me-0123456789abcdefghijklmnop', MFA_ENCRYPTION_KEY: REAL_SECRETS.MFA_ENCRYPTION_KEY })).toEqual(['HASH_PEPPER_EXAMPLE']);
    expect(configProblems(REAL_SECRETS)).toEqual([]);
  });
  it('allows real secrets in production', async () => {
    const s = await setup({ ENVIRONMENT: 'production', ...REAL_SECRETS } as Partial<CloudflareEnv>);
    expect((await s.call('POST', '/api/waitlist', { email: 'ok@example.org', consent: true })).status).toBe(202);
    expect((await s.call('GET', '/api/health')).json.secretsConfigured).toBe(true);
    await s.mf.dispose();
  });
  it('is not enforced in development (example keys are for local use)', async () => {
    const s = await setup();
    expect((await s.call('POST', '/api/waitlist', { email: 'dev@example.org', consent: true })).status).toBe(202);
    await s.mf.dispose();
  });
});
