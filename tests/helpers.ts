import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Miniflare } from 'miniflare';
import { createApp } from '@/server/api/app';
import { MemoryRedis } from '@/server/cache/redis';
import { hashPassword } from '@/server/security/password';

export const ORIGIN = 'http://localhost:3000';

export async function setup(envOverrides: Partial<CloudflareEnv> = {}, opts: { noRedis?: boolean } = {}) {
  const mf = new Miniflare({ modules: true, script: 'export default { fetch: () => new Response("") }', d1Databases: ['DB'], kvNamespaces: ['CACHE'] });
  const DB = (await mf.getD1Database('DB')) as unknown as D1Database;
  const CACHE = (await mf.getKVNamespace('CACHE')) as unknown as KVNamespace;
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
    ENVIRONMENT: 'development',
    SITE_URL: ORIGIN,
    DONATIONS_ENABLED: 'false',
    HASH_PEPPER: 'test-pepper-0123456789abcdef0123456789',
    ...envOverrides,
  } as CloudflareEnv;
  const redis = new MemoryRedis();
  const app = createApp(opts.noRedis ? {} : { redis });
  let cookie = '';
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.fetch(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7', ...(cookie ? { cookie } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0]!;
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json, headers: res.headers };
  };
  const createUser = async (email: string, role: string, password = 'correct horse battery staple') => {
    await DB.prepare('INSERT INTO admin_users (id, email, name, role, password_hash) VALUES (?, ?, ?, ?, ?)')
      .bind(`usr_${role}_${Math.random().toString(36).slice(2)}`, email, role, role, await hashPassword(password))
      .run();
  };
  const loginAs = async (email: string, password = 'correct horse battery staple') => {
    cookie = '';
    return call('POST', '/api/admin/auth/login', { email, password });
  };
  return { mf, env, DB, CACHE, redis, app, call, createUser, loginAs, clearCookie: () => (cookie = '') };
}
