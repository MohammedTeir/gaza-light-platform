import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers';

describe('board and contact details (admin-edited)', () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => {
    s = await setup();
    await s.createUser('board@gazalight.org', 'super_admin');
    await s.createUser('editor@gazalight.org', 'editor');
  });
  afterAll(() => s.mf.dispose());

  it('is seeded from the vetting packet', async () => {
    const rows = (await s.DB.prepare('SELECT name, location FROM board_members ORDER BY sort_order').all()).results as { name: string; location: string | null }[];
    expect(rows.map((r) => r.name)).toEqual(['Orren P. Janis Sr.', 'Khdair K. K. Abudaqqa', 'Travis Coy', 'Kenneth Baker']);
    expect(rows[3]!.location).toBeNull(); // no location for Kenneth Baker
    const st = (await s.call('GET', '/api/public/status')).json;
    expect(st.contact).toEqual({ phoneDisplay: '+1 (307) 288-2389', phoneTel: '+13072882389', emailGeneral: 'contact@gazalight.org', emailPresident: 'orren@gazalight.org', mailingAddress: 'PO Box 67, Kinnear, WY 82516, USA' });
  });

  it('an editor can read the board but not change it or the contact details', async () => {
    await s.loginAs('editor@gazalight.org');
    expect((await s.call('GET', '/api/admin/board')).status).toBe(200);
    expect((await s.call('POST', '/api/admin/board', { name: 'X', role: 'Y' })).status).toBe(403);
    expect((await s.call('PUT', '/api/admin/status/contact', { phoneDisplay: '+1 555 0100', phoneTel: '+15550100', emailGeneral: 'a@b.org', emailPresident: 'a@b.org', mailingAddress: 'Somewhere' })).status).toBe(403);
  });

  it('super admins add, edit and remove directors; each change is audited', async () => {
    await s.loginAs('board@gazalight.org');
    const c = await s.call('POST', '/api/admin/board', { name: 'Test Director', role: 'Director', location: null, note: 'Joined December 2026', sortOrder: 5 });
    expect(c.status).toBe(201);
    const u = await s.call('PUT', `/api/admin/board/${c.json.id}`, { name: 'Test Director', role: 'Director at large', sortOrder: 5, published: false });
    expect(u.json.published).toBe(false);
    expect((await s.call('DELETE', `/api/admin/board/${c.json.id}`)).status).toBe(200);
    const actions = (await s.DB.prepare("SELECT action FROM audit_log WHERE entity_type = 'board_members' ORDER BY id").all()).results.map((r: any) => r.action);
    expect(actions).toEqual(['board.create', 'board.update', 'board.delete']);
  });

  it('validates contact details, publishes them at once and keeps the legal-status date', async () => {
    const bad = await s.call('PUT', '/api/admin/status/contact', { phoneDisplay: 'call me', phoneTel: '3072882389', emailGeneral: 'nope', emailPresident: 'orren@gazalight.org', mailingAddress: '' });
    expect(bad.status).toBe(400);
    const before = (await s.call('GET', '/api/public/status')).json;
    const next = { phoneDisplay: '+1 (307) 555-0100', phoneTel: '+13075550100', emailGeneral: 'hello@gazalight.org', emailPresident: 'orren@gazalight.org', mailingAddress: 'PO Box 67, Kinnear, WY 82516, USA' };
    expect((await s.call('PUT', '/api/admin/status/contact', next)).status).toBe(200);
    const after = (await s.call('GET', '/api/public/status')).json;
    expect(after.contact).toEqual(next);
    expect(after.updatedAt).toBe(before.updatedAt);
    expect(await s.DB.prepare("SELECT 1 FROM audit_log WHERE action = 'status.contact'").first()).toBeTruthy();
  });
});
