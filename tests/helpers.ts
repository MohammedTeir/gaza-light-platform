import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Miniflare } from 'miniflare';
import { createApp } from '@/server/api/app';
import { MemoryRedis } from '@/server/cache/redis';
import { hashPassword } from '@/server/security/password';
import { timeStep, totpAt } from '@/server/security/totp';

export const ORIGIN = 'http://localhost:3000';

export async function setup(envOverrides: Partial<CloudflareEnv> = {}, opts: { noRedis?: boolean; fetch?: typeof fetch } = {}) {
  const mf = new Miniflare({ modules: true, script: 'export default { fetch: () => new Response("") }', d1Databases: ['DB'], kvNamespaces: ['CACHE'], r2Buckets: ['MEDIA'] });
  const DB = (await mf.getD1Database('DB')) as unknown as D1Database;
  const CACHE = (await mf.getKVNamespace('CACHE')) as unknown as KVNamespace;
  const MEDIA = (await mf.getR2Bucket('MEDIA')) as unknown as R2Bucket;
  const dir = join(process.cwd(), 'migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    for (const stmt of readFileSync(join(dir, f), 'utf8').split('--> statement-breakpoint')) {
      const sql = stmt.replace(/^\s*--.*$/gm, '').trim();
      if (sql) await DB.prepare(sql).run();
    }
  }
  const env = {
    DB,
    CACHE,
    MEDIA,
    ENVIRONMENT: 'development',
    SITE_URL: ORIGIN,
    DONATIONS_ENABLED: 'false',
    HASH_PEPPER: 'test-pepper-0123456789abcdef0123456789',
    MFA_ENCRYPTION_KEY: 'ZGV2LW9ubHktbWZhLWtleS1jaGFuZ2UtbWUtMDAwMDA=',
    ...envOverrides,
  } as CloudflareEnv;
  const redis = new MemoryRedis();
  const app = createApp({ ...(opts.noRedis ? {} : { redis }), ...(opts.fetch ? { fetch: opts.fetch } : {}) });
  const jar = new Map<string, string>();
  const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.fetch(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7', ...(jar.size ? { cookie: cookieHeader() } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split(';');
      const [k, v = ''] = pair!.split('=');
      if (!v || attrs.some((a) => /max-age=0/i.test(a.trim()))) jar.delete(k!.trim());
      else jar.set(k!.trim(), v);
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json, headers: res.headers };
  };
  /** Raw request (binary body / binary response), sharing the cookie jar. */
  const raw = async (method: string, path: string, body?: Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) =>
    app.fetch(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: {
          origin: ORIGIN,
          'cf-connecting-ip': '203.0.113.7',
          ...(body ? { 'content-type': 'application/octet-stream', 'content-length': String(body.length) } : {}),
          ...(jar.size ? { cookie: cookieHeader() } : {}),
          ...headers,
        },
        body,
      }),
      env,
    );
  const createUser = async (email: string, role: string, password = 'correct horse battery staple') => {
    await DB.prepare('INSERT INTO admin_users (id, email, name, role, password_hash) VALUES (?, ?, ?, ?, ?)')
      .bind(`usr_${role}_${Math.random().toString(36).slice(2)}`, email, role, role, await hashPassword(password))
      .run();
  };
  const recovery = new Map<string, string[]>();
  const secrets = new Map<string, string>();
  /** Full login incl. 2FA: enrols on first login (TOTP), then uses recovery codes (avoids same-step replay). */
  const loginAs = async (email: string, password = 'correct horse battery staple') => {
    jar.clear();
    const r = await call('POST', '/api/admin/auth/login', { email, password });
    if (r.status !== 200) return r;
    if (r.json.mfaSetupRequired) {
      const setup = await call('POST', '/api/admin/auth/mfa/setup');
      secrets.set(email, setup.json.secret);
      const enabled = await call('POST', '/api/admin/auth/mfa/enable', { code: await totpAt(setup.json.secret, timeStep()) });
      recovery.set(email, enabled.json.recoveryCodes);
      return enabled;
    }
    const code = recovery.get(email)!.pop()!;
    return call('POST', '/api/admin/auth/mfa/verify', { code });
  };
  return { mf, env, DB, CACHE, MEDIA, redis, app, call, raw, createUser, loginAs, secrets, recovery, clearCookie: () => jar.clear(),
    snapshot: () => new Map(jar),
    restore: (m: Map<string, string>) => { jar.clear(); for (const [k, v] of m) jar.set(k, v); } };
}
