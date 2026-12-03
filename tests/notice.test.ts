import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, ORIGIN } from './helpers';

type Sent = { from: string; to: string[]; subject: string; text: string; html: string; headers: Record<string, string> };

describe('one-time "donations are open" notice', () => {
  let s: Awaited<ReturnType<typeof setup>>;
  const batches: { key: string; msgs: Sent[] }[] = [];
  let failNext = false;
  const fakeFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    expect(String(url)).toBe('https://api.resend.com/emails/batch');
    if (failNext) {
      failNext = false;
      return new Response('{"message":"provider down"}', { status: 503 });
    }
    batches.push({ key: (init!.headers as Record<string, string>)['idempotency-key']!, msgs: JSON.parse(String(init!.body)) });
    return new Response('{"data":[]}', { status: 200 });
  }) as typeof fetch;

  beforeAll(async () => {
    s = await setup({ DONATIONS_ENABLED: 'true', RESEND_API_KEY: 're_test', EMAIL_FROM: 'Gaza Light <notify@gazalight.org>' } as Partial<CloudflareEnv>, { fetch: fakeFetch });
    await s.createUser('board@gazalight.org', 'super_admin');
    const stmts = [];
    for (let i = 0; i < 60; i++) {
      stmts.push(
        s.DB.prepare(
          "INSERT INTO waitlist_subscribers (id, email, email_hash, locale, consent_version, consented_at, unsubscribe_token_hash, status) VALUES (?, ?, ?, ?, '2026-12-01', '2026-12-01', ?, ?)",
        ).bind(`wl_${i}`, `p${i}@example.org`, `h${i}`, i % 2 ? 'ar' : 'en', `t${i}`, i === 59 ? 'unsubscribed' : 'subscribed'),
      );
    }
    await s.DB.batch(stmts);
    await s.loginAs('board@gazalight.org');
  });
  afterAll(() => s.mf.dispose());

  it('refuses to send while the donation gate is closed', async () => {
    const r = await s.call('POST', '/api/admin/notice/donations-open/batch');
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('GATE_CLOSED');
    expect(batches).toHaveLength(0);
  });

  it('opens the gate (all legal prerequisites recorded)', async () => {
    await s.call('PUT', '/api/admin/status', { einStatus: 'issued', einIssuedAt: '2026-12-05', einPublic: '12-3456789' });
    await s.call('PUT', '/api/admin/status', { bankAccountOpen: true, bankAccountOpenedAt: '2026-12-10', exemptStatus: 'approved', irsDeterminationAt: '2027-03-01' });
    expect((await s.call('PUT', '/api/admin/status/donations', { enabled: true, confirm: 'I CONFIRM THE LEGAL PREREQUISITES ARE MET' })).status).toBe(200);
    expect((await s.call('GET', '/api/admin/notice/donations-open')).json).toMatchObject({ gateOpen: true, emailConfigured: true, subscribed: 59, remaining: 59, notified: 0 });
  });

  it('releases the claim when the provider fails', async () => {
    failNext = true;
    const r = await s.call('POST', '/api/admin/notice/donations-open/batch');
    expect(r.status).toBe(502);
    expect((await s.call('GET', '/api/admin/notice/donations-open')).json.remaining).toBe(59);
  });

  it('sends in batches of 50, each subscriber at most once, never to unsubscribed addresses', async () => {
    const first = await s.call('POST', '/api/admin/notice/donations-open/batch');
    expect(first.json).toEqual({ sent: 50, remaining: 9 });
    const second = await s.call('POST', '/api/admin/notice/donations-open/batch');
    expect(second.json).toEqual({ sent: 9, remaining: 0 });
    const third = await s.call('POST', '/api/admin/notice/donations-open/batch');
    expect(third.json).toEqual({ sent: 0, remaining: 0 });
    const recipients = batches.flatMap((b) => b.msgs.map((m) => m.to[0]));
    expect(recipients).toHaveLength(59);
    expect(new Set(recipients).size).toBe(59);
    expect(recipients).not.toContain('p59@example.org');
    expect(batches[0]!.key).not.toBe(batches[1]!.key);
  });

  it('writes every email in English (also for old rows saved with locale "ar") with unsubscribe headers and the postal address', async () => {
    const all = batches.flatMap((b) => b.msgs);
    const en = all.find((m) => m.to[0] === 'p0@example.org')!;
    const legacy = all.find((m) => m.to[0] === 'p1@example.org')!;
    for (const m of [en, legacy]) {
      expect(m.subject).toBe('Gaza Light is now accepting donations');
      expect(m.html).toContain('lang="en" dir="ltr"');
      expect(m.text).toContain('/en/donate');
      expect(m.text).not.toMatch(/[\u0600-\u06FF]/);
      expect(m.text).toContain('PO Box 67, Kinnear, WY 82516, USA');
      expect(m.text).toContain('2027-03-01');
      expect(m.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      expect(m.headers['List-Unsubscribe']).toMatch(/^<http:\/\/localhost:3000\/api\/waitlist\/unsubscribe\?token=[0-9a-f]{48}>, <mailto:contact@gazalight\.org/);
      expect(m.html).not.toMatch(/<script/i);
    }
  });

  it('one-click unsubscribe works without an Origin header (RFC 8058)', async () => {
    const msg = batches.flatMap((b) => b.msgs).find((m) => m.to[0] === 'p2@example.org')!;
    const url = msg.headers['List-Unsubscribe']!.match(/<(http[^>]+)>/)![1]!;
    const res = await s.app.fetch(
      new Request(url.replace('http://localhost:3000', ORIGIN), {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': '198.51.100.9' },
        body: 'List-Unsubscribe=One-Click',
      }),
      s.env,
    );
    expect(res.status).toBe(200);
    const row = (await s.DB.prepare("SELECT status FROM waitlist_subscribers WHERE id = 'wl_2'").first()) as any;
    expect(row.status).toBe('unsubscribed');
  });

  it('audits each batch', async () => {
    const log = await s.call('GET', '/api/admin/audit');
    const actions = log.json.entries.map((e: any) => e.action);
    expect(actions.filter((a: string) => a === 'notice.donations_open.batch')).toHaveLength(2);
    expect(actions).toContain('notice.donations_open.failed');
  });
});
