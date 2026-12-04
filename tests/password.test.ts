import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers';
import { timeStep, totpAt } from '@/server/security/totp';

const OLD = 'correct horse battery staple';
const NEW = 'lantern harbour olive morning';
const BOARD = 'board@gazalight.org';

describe('self-service password change', () => {
  let s: Awaited<ReturnType<typeof setup>>;
  const change = (body: Record<string, unknown>) => s.call('POST', '/api/admin/auth/password', body);
  const nextCode = () => totpAt(s.secrets.get(BOARD)!, timeStep() + 1);

  beforeAll(async () => {
    s = await setup();
    await s.createUser(BOARD, 'super_admin');
    await s.createUser('viewer@gazalight.org', 'viewer');
  });
  afterAll(() => s.mf.dispose());

  it('is closed to signed-out and password-only (not yet 2FA) sessions', async () => {
    expect((await change({ currentPassword: OLD, newPassword: NEW, code: '123456' })).status).toBe(401);
    await s.call('POST', '/api/admin/auth/login', { email: BOARD, password: OLD });
    expect((await change({ currentPassword: OLD, newPassword: NEW, code: '123456' })).json.error).toBe('MFA_REQUIRED');
  });

  it('validates input: 14+ characters and a 6-digit code (recovery codes are refused)', async () => {
    await s.loginAs(BOARD); // enrols
    expect((await change({ currentPassword: OLD, newPassword: 'short', code: '123456' })).status).toBe(400);
    const recovery = s.recovery.get(BOARD)![0]!;
    expect((await change({ currentPassword: OLD, newPassword: NEW, code: recovery })).status).toBe(400);
  });

  it('refuses a wrong current password, a wrong code and an unchanged password', async () => {
    expect((await change({ currentPassword: 'not my password at all', newPassword: NEW, code: '000000' })).json.error).toBe('WRONG_PASSWORD');
    expect((await change({ currentPassword: OLD, newPassword: NEW, code: '000000' })).json.error).toBe('INVALID_CODE');
    expect((await change({ currentPassword: OLD, newPassword: OLD, code: await nextCode() })).json.error).toBe('SAME_PASSWORD');
    const row = (await s.DB.prepare('SELECT failed_logins FROM admin_users WHERE email = ?').bind(BOARD).first()) as any;
    expect(row.failed_logins).toBe(1); // the wrong current password counts towards the lockout
  });

  it('changes the password, keeps this device signed in and signs out every other device', async () => {
    const other = s.snapshot(); // the same account signed in elsewhere
    const before = (await s.DB.prepare('SELECT password_hash, session_version FROM admin_users WHERE email = ?').bind(BOARD).first()) as any;
    const r = await change({ currentPassword: OLD, newPassword: NEW, code: await nextCode() });
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
    const after = (await s.DB.prepare('SELECT password_hash, session_version, failed_logins FROM admin_users WHERE email = ?').bind(BOARD).first()) as any;
    expect(after.password_hash).not.toBe(before.password_hash);
    expect(after.session_version).toBe(before.session_version + 1);
    expect(after.failed_logins).toBe(0);
    expect((await s.call('GET', '/api/admin/status')).status).toBe(200); // this device
    const here = s.snapshot();
    s.restore(other);
    expect((await s.call('GET', '/api/admin/auth/me')).status).toBe(401); // the other device
    s.restore(here);
  });

  it('only the new password signs in afterwards, and the audit log never holds a password', async () => {
    s.clearCookie();
    expect((await s.call('POST', '/api/admin/auth/login', { email: BOARD, password: OLD })).json.error).toBe('INVALID_CREDENTIALS');
    expect((await s.call('POST', '/api/admin/auth/login', { email: BOARD, password: NEW })).json).toEqual({ mfaRequired: true });
    const audit = (await s.DB.prepare("SELECT action, diff FROM audit_log WHERE action LIKE 'auth.password%'").all()).results as any[];
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['auth.password_changed', 'auth.password_change_failed']));
    const all = (await s.DB.prepare('SELECT diff FROM audit_log').all()).results.map((r: any) => r.diff).join('\n');
    expect(all).not.toContain(NEW);
    expect(all).not.toContain(OLD);
  });

  it('five wrong current passwords lock the account', async () => {
    await s.loginAs('viewer@gazalight.org');
    let last: any;
    for (let i = 0; i < 5; i++) last = await change({ currentPassword: `wrong guess number ${i}`, newPassword: NEW, code: '000000' });
    expect(last.status).toBe(423);
    expect(last.json.error).toBe('ACCOUNT_LOCKED');
    s.clearCookie();
    expect((await s.call('POST', '/api/admin/auth/login', { email: 'viewer@gazalight.org', password: OLD })).json.error).toBe('ACCOUNT_LOCKED');
  });
});
