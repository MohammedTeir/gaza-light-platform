import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers';
import { base32Decode, base32Encode, hotp, timeStep, totpAt, verifyTotp } from '@/server/security/totp';
import { open, seal } from '@/server/security/secretbox';

const KEY = 'ZGV2LW9ubHktbWZhLWtleS1jaGFuZ2UtbWUtMDAwMDA=';

describe('TOTP primitives', () => {
  it('matches the RFC 6238 SHA-1 test vector (T=59 → 94287082)', async () => {
    const secret = new TextEncoder().encode('12345678901234567890');
    expect(await hotp(secret, Math.floor(59 / 30), 8)).toBe('94287082');
    expect(await hotp(secret, Math.floor(1111111109 / 30), 8)).toBe('07081804');
  });
  it('base32 round-trips', () => {
    const b = crypto.getRandomValues(new Uint8Array(20));
    expect([...base32Decode(base32Encode(b))]).toEqual([...b]);
  });
  it('accepts ±1 step and rejects older codes', async () => {
    const s = base32Encode(new TextEncoder().encode('12345678901234567890'));
    const now = 1_800_000_000_000;
    const step = timeStep(now);
    expect(await verifyTotp(s, await totpAt(s, step - 1), now)).toBe(step - 1);
    expect(await verifyTotp(s, await totpAt(s, step - 3), now)).toBeNull();
  });
  it('AES-GCM secret box round-trips and detects tampering', async () => {
    const sealed = await seal(KEY, 'JBSWY3DPEHPK3PXP');
    expect(sealed).not.toContain('JBSWY3DPEHPK3PXP');
    expect(await open(KEY, sealed)).toBe('JBSWY3DPEHPK3PXP');
    const [v, iv, ct] = sealed.split('.');
    const flipped = `${v}.${iv}.${ct!.slice(0, -2)}${ct!.slice(-2) === 'AA' ? 'AB' : 'AA'}`;
    await expect(open(KEY, flipped)).rejects.toThrow();
  });
});

describe('admin 2FA flow', () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => {
    s = await setup();
    await s.createUser('board@gazalight.org', 'super_admin');
    await s.createUser('viewer@gazalight.org', 'viewer');
  });
  afterAll(() => s.mf.dispose());

  it('a password-only session can enrol but cannot reach any admin data', async () => {
    const r = await s.call('POST', '/api/admin/auth/login', { email: 'board@gazalight.org', password: 'correct horse battery staple' });
    expect(r.json.mfaSetupRequired).toBe(true);
    expect((await s.call('GET', '/api/admin/status')).json.error).toBe('MFA_REQUIRED');
    expect((await s.call('GET', '/api/admin/audit')).status).toBe(403);
    expect((await s.call('GET', '/api/admin/auth/me')).json.mfaSetupRequired).toBe(true);
  });

  it('enrolment needs a valid code, then yields a full session and 10 recovery codes', async () => {
    const setupRes = await s.call('POST', '/api/admin/auth/mfa/setup');
    expect(setupRes.json.otpauthUri).toMatch(/^otpauth:\/\/totp\/Gaza%20Light%3Aboard%40gazalight\.org\?secret=/);
    expect((await s.call('POST', '/api/admin/auth/mfa/enable', { code: '000000' })).json.error).toBe('INVALID_CODE');
    const ok = await s.call('POST', '/api/admin/auth/mfa/enable', { code: await totpAt(setupRes.json.secret, timeStep()) });
    expect(ok.status).toBe(200);
    expect(ok.json.recoveryCodes).toHaveLength(10);
    s.secrets.set('board@gazalight.org', setupRes.json.secret);
    s.recovery.set('board@gazalight.org', ok.json.recoveryCodes);
    expect((await s.call('GET', '/api/admin/status')).status).toBe(200);
  });

  it('stores the TOTP secret encrypted and never writes secrets to the audit log', async () => {
    const row = (await s.DB.prepare("SELECT totp_secret_enc, recovery_codes FROM admin_users WHERE email = 'board@gazalight.org'").first()) as any;
    const secret = s.secrets.get('board@gazalight.org')!;
    expect(row.totp_secret_enc).toMatch(/^v1\./);
    expect(row.totp_secret_enc).not.toContain(secret);
    expect(row.recovery_codes).not.toContain(s.recovery.get('board@gazalight.org')![0]!.replace('-', ''));
    const audit = (await s.DB.prepare('SELECT diff FROM audit_log').all()).results.map((r: any) => r.diff).join('\n');
    expect(audit).not.toContain(secret);
    expect(audit).not.toContain(row.totp_secret_enc);
  });

  it('password alone now only creates a pending challenge; a code is replay-protected', async () => {
    s.clearCookie();
    const r = await s.call('POST', '/api/admin/auth/login', { email: 'board@gazalight.org', password: 'correct horse battery staple' });
    expect(r.json).toEqual({ mfaRequired: true });
    expect((await s.call('GET', '/api/admin/status')).status).toBe(401);
    // The enrolment already consumed the current step's code: reusing it must fail.
    const code = await totpAt(s.secrets.get('board@gazalight.org')!, timeStep());
    expect((await s.call('POST', '/api/admin/auth/mfa/verify', { code })).json.error).toBe('INVALID_CODE');
    const next = await totpAt(s.secrets.get('board@gazalight.org')!, timeStep() + 1);
    expect((await s.call('POST', '/api/admin/auth/mfa/verify', { code: next })).status).toBe(200);
    expect((await s.call('GET', '/api/admin/status')).status).toBe(200);
  });

  it('recovery codes are single-use', async () => {
    const code = s.recovery.get('board@gazalight.org')!.pop()!;
    s.clearCookie();
    await s.call('POST', '/api/admin/auth/login', { email: 'board@gazalight.org', password: 'correct horse battery staple' });
    const ok = await s.call('POST', '/api/admin/auth/mfa/verify', { code });
    expect(ok.json.remainingRecovery).toBe(9);
    s.clearCookie();
    await s.call('POST', '/api/admin/auth/login', { email: 'board@gazalight.org', password: 'correct horse battery staple' });
    expect((await s.call('POST', '/api/admin/auth/mfa/verify', { code })).json.error).toBe('INVALID_CODE');
  });

  it('caps attempts on a pending challenge', async () => {
    s.clearCookie();
    await s.call('POST', '/api/admin/auth/login', { email: 'board@gazalight.org', password: 'correct horse battery staple' });
    let last: any;
    for (let i = 0; i < 5; i++) last = await s.call('POST', '/api/admin/auth/mfa/verify', { code: '111111' });
    expect(last.json.error).toBe('TOO_MANY_ATTEMPTS');
    expect((await s.call('POST', '/api/admin/auth/mfa/verify', { code: '111111' })).json.error).toBe('MFA_EXPIRED');
  });

  it('an admin MFA reset or deactivation kills that user\'s existing sessions', async () => {
    await s.loginAs('viewer@gazalight.org'); // enrols viewer
    const viewerJar = await s.call('GET', '/api/admin/auth/me');
    expect(viewerJar.json.user.mfa).toBe(true);
    const viewerId = viewerJar.json.user.userId;
    const viewerSession = s.snapshot();
    // board resets viewer's MFA (board session in a fresh login)
    const boardCode = s.recovery.get('board@gazalight.org')!.pop()!;
    s.clearCookie();
    await s.call('POST', '/api/admin/auth/login', { email: 'board@gazalight.org', password: 'correct horse battery staple' });
    await s.call('POST', '/api/admin/auth/mfa/verify', { code: boardCode });
    expect((await s.call('POST', `/api/admin/users/${viewerId}/reset-mfa`)).status).toBe(200);
    const row = (await s.DB.prepare('SELECT totp_enabled, session_version FROM admin_users WHERE id = ?').bind(viewerId).first()) as any;
    expect(row.totp_enabled).toBe(0);
    // the viewer's previously valid session is now dead
    const boardSession = s.snapshot();
    s.restore(viewerSession);
    expect((await s.call('GET', '/api/admin/auth/me')).status).toBe(401);
    // deactivation does the same: re-enrol viewer, then board deactivates them
    const re = await s.loginAs('viewer@gazalight.org');
    const me = await s.call('GET', '/api/admin/auth/me');
    expect(re.status).toBe(200); // re-enrol right after a reset
    expect(me.json.user.mfa).toBe(true);
    const viewerSession2 = s.snapshot();
    s.restore(boardSession);
    expect((await s.call('PATCH', `/api/admin/users/${viewerId}`, { active: false })).status).toBe(200);
    s.restore(viewerSession2);
    expect((await s.call('GET', '/api/admin/auth/me')).status).toBe(401);
    expect((await s.call('POST', '/api/admin/auth/login', { email: 'viewer@gazalight.org', password: 'correct horse battery staple' })).status).toBe(401);
    await s.DB.prepare('UPDATE admin_users SET active = 1 WHERE id = ?').bind(viewerId).run();
    const log = (await s.DB.prepare("SELECT action FROM audit_log WHERE action LIKE 'auth.%' OR action LIKE 'user.%'").all()).results.map((r: any) => r.action);
    expect(log).toEqual(expect.arrayContaining(['auth.mfa_enabled', 'auth.login', 'auth.login_recovery_code', 'auth.mfa_failed', 'user.mfa_reset']));
  });
});
