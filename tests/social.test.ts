import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers';
import { isSocialUrl, parseSocialLinks } from '@/lib/social';

describe('social link validation', () => {
  it('accepts only https links on the network\'s own hosts', () => {
    expect(isSocialUrl('instagram', 'https://www.instagram.com/gazalight')).toBe(true);
    expect(isSocialUrl('x', 'https://x.com/gazalight')).toBe(true);
    expect(isSocialUrl('instagram', 'http://www.instagram.com/gazalight')).toBe(false);
    expect(isSocialUrl('facebook', 'https://facebook.com.evil.example/gazalight')).toBe(false);
    expect(isSocialUrl('facebook', 'https://evil.example/?u=facebook.com')).toBe(false);
    expect(isSocialUrl('facebook', 'https://user:pw@facebook.com/x')).toBe(false);
    expect(isSocialUrl('youtube', 'javascript:alert(1)')).toBe(false);
  });
  it('tolerates a missing or malformed stored value', () => {
    expect(parseSocialLinks(undefined)).toEqual([]);
    expect(parseSocialLinks('not json')).toEqual([]);
    expect(parseSocialLinks('{"facebook":"https://evil.example"}')).toEqual([]);
  });
});

describe('admin social accounts', () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => {
    s = await setup();
    await s.createUser('board@gazalight.org', 'super_admin');
    await s.createUser('editor@gazalight.org', 'editor');
  });
  afterAll(() => s.mf.dispose());

  it('an editor cannot change them', async () => {
    await s.loginAs('editor@gazalight.org');
    expect((await s.call('PUT', '/api/admin/status/social', { instagram: 'https://www.instagram.com/gazalight' })).status).toBe(403);
  });

  it('rejects links to other hosts and plain http', async () => {
    await s.loginAs('board@gazalight.org');
    expect((await s.call('PUT', '/api/admin/status/social', { facebook: 'https://facebook.com.evil.example/x' })).status).toBe(400);
    expect((await s.call('PUT', '/api/admin/status/social', { instagram: 'http://www.instagram.com/gazalight' })).status).toBe(400);
    expect((await s.call('PUT', '/api/admin/status/social', { myspace: 'https://myspace.com/x' })).status).toBe(400);
  });

  it('saves, shows publicly, audits, keeps the legal-status date, and clears', async () => {
    const before = (await s.call('GET', '/api/public/status')).json;
    expect(before.social).toEqual([]);
    const r = await s.call('PUT', '/api/admin/status/social', { instagram: 'https://www.instagram.com/gazalight', x: 'https://x.com/gazalight', facebook: null });
    expect(r.status).toBe(200);
    const after = (await s.call('GET', '/api/public/status')).json; // cache invalidated
    expect(after.social).toEqual([
      { network: 'x', url: 'https://x.com/gazalight' },
      { network: 'instagram', url: 'https://www.instagram.com/gazalight' },
    ].sort((a, b) => ['facebook', 'instagram', 'x'].indexOf(a.network) - ['facebook', 'instagram', 'x'].indexOf(b.network)));
    expect(after.updatedAt).toBe(before.updatedAt);
    const row = await s.DB.prepare("SELECT action FROM audit_log WHERE action = 'status.social'").first();
    expect(row).toBeTruthy();
    await s.call('PUT', '/api/admin/status/social', { instagram: null, x: '' });
    expect((await s.call('GET', '/api/public/status')).json.social).toEqual([]);
  });
});
