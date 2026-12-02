import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '@/server/security/password';
import { publicationBlockers, scanPii } from '@/server/security/pii';
import { evaluateDonationGate } from '@/server/services/status';
import { verifyStripeSignature } from '@/server/services/stripe';
import { hmacSha256, toHex } from '@/server/security/hash';
import { toCsv } from '@/server/services/waitlist';
import { can } from '@/server/security/rbac';
import { rateLimit } from '@/server/security/ratelimit';
import { MemoryRedis } from '@/server/cache/redis';
import type { OrganizationStatus } from '@/server/db/schema';

describe('password hashing', () => {
  it('verifies and rejects', async () => {
    const h = await hashPassword('a long passphrase here', 20_000);
    expect(await verifyPassword('a long passphrase here', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });
});

describe('PII scanner', () => {
  it('blocks phones, emails, coordinates, IDs (incl. Arabic-Indic digits)', () => {
    const f = scanPii('Call +970 59 123 4567 or mail a.b@example.com at 31.5017, 34.4668', 'رقم الهوية ٤٠٠١٢٣٤٥٦');
    const kinds = f.map((x) => x.kind);
    expect(kinds).toEqual(expect.arrayContaining(['phone', 'email', 'coordinates', 'id_number']));
    expect(f.every((x) => !x.sample.includes('example'))).toBe(true); // samples are masked
  });
  it('flags named people for review but allows aggregate counts', () => {
    expect(scanPii('We delivered 1,200 food parcels in 2026.')).toEqual([]);
    const f = scanPii('The child named Ahmad received a blanket', 'الطفلة مريم');
    expect(f.length).toBe(2);
    expect(publicationBlockers(f, false).length).toBe(2);
    expect(publicationBlockers(f, true).length).toBe(0);
  });
});

describe('donation gate', () => {
  const base = { einStatus: 'applied', exemptStatus: 'in_preparation', bankAccountOpen: false, donationsEnabled: false } as OrganizationStatus;
  it('is closed today, for every documented reason', () => {
    const g = evaluateDonationGate(base, 'false');
    expect(g.open).toBe(false);
    expect(g.reasons).toEqual(['env_flag_off', 'admin_flag_off', 'ein_not_issued', 'irs_determination_pending', 'bank_account_not_open']);
  });
  it('fails safe without a status row', () => expect(evaluateDonationGate(null, 'true').open).toBe(false));
  it('opens only when all five keys turn', () => {
    const ready = { ...base, einStatus: 'issued', exemptStatus: 'approved', bankAccountOpen: true, donationsEnabled: true } as OrganizationStatus;
    expect(evaluateDonationGate(ready, 'true').open).toBe(true);
    expect(evaluateDonationGate(ready, 'false').open).toBe(false);
    expect(evaluateDonationGate({ ...ready, exemptStatus: 'submitted' }, 'true').open).toBe(false);
  });
});

describe('stripe webhook signature', () => {
  it('accepts valid, rejects tampered/stale', async () => {
    const secret = 'whsec_test';
    const t = 1_800_000_000;
    const payload = '{"id":"evt_1"}';
    const sig = toHex(await hmacSha256(secret, `${t}.${payload}`));
    expect(await verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, 300, t + 10)).toBe(true);
    expect(await verifyStripeSignature(payload + ' ', `t=${t},v1=${sig}`, secret, 300, t + 10)).toBe(false);
    expect(await verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, 300, t + 1000)).toBe(false);
  });
});

describe('misc', () => {
  it('CSV export neutralises spreadsheet formulas', () => {
    const csv = toCsv([{ email: '=HYPERLINK("x")', locale: 'en' }], ['email', 'locale']);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
  it('RBAC', () => {
    expect(can('super_admin', 'donations:toggle')).toBe(true);
    expect(can('editor', 'donations:toggle')).toBe(false);
    expect(can('finance', 'reports:write')).toBe(true);
    expect(can('viewer', 'content:write')).toBe(false);
  });
  it('rate limiter', async () => {
    const r = new MemoryRedis();
    for (let i = 0; i < 3; i++) expect((await rateLimit(r, 'b', 'x', 3, 60)).ok).toBe(true);
    const blocked = await rateLimit(r, 'b', 'x', 3, 60);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
  });
});

describe('organizational facts', () => {
  it('states no location the vetting packet does not give', async () => {
    const { BOARD } = await import('@/lib/org');
    expect(BOARD.find((m) => m.name === 'Kenneth Baker')?.location).toBeUndefined();
  });
});

describe('donation toggle confirmation phrase', () => {
  it('accepts the exact English or Arabic phrase, nothing else', async () => {
    const { donationToggleInput } = await import('@/server/validation');
    const { CONFIRM_PHRASES } = await import('@/lib/confirm');
    expect(donationToggleInput.safeParse({ enabled: true, confirm: CONFIRM_PHRASES.en }).success).toBe(true);
    expect(donationToggleInput.safeParse({ enabled: true, confirm: CONFIRM_PHRASES.ar }).success).toBe(true);
    expect(donationToggleInput.safeParse({ enabled: true, confirm: 'yes' }).success).toBe(false);
  });
});

describe('admin dictionary', () => {
  it('Arabic covers every server error code the English dictionary maps', async () => {
    const en = (await import('@/i18n/admin/en')).default;
    const ar = (await import('@/i18n/admin/ar')).default;
    expect(Object.keys(ar.errors).sort()).toEqual(Object.keys(en.errors).sort());
    expect(Object.keys(ar.enums.region).sort()).toEqual(Object.keys(en.enums.region).sort());
  });
});

describe('admin translations stay complete', () => {
  const fs = require('node:fs') as typeof import('node:fs');
  it('every fixed verification message has an English and Arabic label', async () => {
    const en = (await import('@/i18n/admin/en')).default;
    const ar = (await import('@/i18n/admin/ar')).default;
    const src = fs.readFileSync('src/server/services/crypto/verify.ts', 'utf8');
    const notes = [...src.matchAll(/note: '([^']+)'/g)].map((m) => m[1]!);
    expect(notes.length).toBeGreaterThan(10);
    for (const n of notes) {
      expect(en.verifyNotes.exact[n], n).toBeTruthy();
      expect(ar.verifyNotes.exact[n], n).toBeTruthy();
    }
  });
  it('every audit action the server writes has a label in both languages', async () => {
    const en = (await import('@/i18n/admin/en')).default;
    const ar = (await import('@/i18n/admin/ar')).default;
    const files = ['src/server/api/routes/admin/index.ts', 'src/server/api/routes/webhooks.ts'];
    const actions = new Set<string>();
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/(?:audit|writeAudit)\([^'`]*?['`]([a-z_]+\.[a-z_.+]+)['`]/g)) actions.add(m[1]!);
      for (const m of src.matchAll(/\? '([a-z_]+\.[a-z_.+]+)' : '([a-z_]+\.[a-z_.+]+)'/g)) { actions.add(m[1]!); actions.add(m[2]!); }
    }
    // template-literal actions
    for (const a of ['crypto_tx.verified', 'crypto_tx.rejected', 'crypto_tx.manual_verified', 'crypto_tx.manual_rejected']) actions.add(a);
    expect(actions.size).toBeGreaterThan(20);
    for (const a of actions) {
      expect(en.auditActions[a], a).toBeTruthy();
      expect(ar.auditActions[a], a).toBeTruthy();
    }
  });
});
