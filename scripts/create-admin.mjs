#!/usr/bin/env node
/**
 * Bootstrap an admin user (there are no default credentials).
 *
 *   GL_ADMIN_PASSWORD='…14+ chars…' npm run admin:create -- --email board@gazalight.org --name "Full Name" --role super_admin [--remote]
 *
 * If GL_ADMIN_PASSWORD is unset a strong random password is generated and
 * printed ONCE. The password is hashed locally (PBKDF2-SHA256, 100k, same
 * format as src/server/security/password.ts) — only the hash reaches D1.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID, webcrypto } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    role: { type: 'string', default: 'super_admin' },
    remote: { type: 'boolean', default: false },
  },
});

const email = String(args.email ?? '').trim().toLowerCase();
const name = String(args.name ?? '').trim();
const role = String(args.role);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) {
  console.error('Usage: --email <email> --name "<name>" [--role super_admin|editor|finance|viewer] [--remote]');
  process.exit(1);
}
if (!['super_admin', 'editor', 'finance', 'viewer'].includes(role)) {
  console.error('Invalid role');
  process.exit(1);
}
const generated = !process.env.GL_ADMIN_PASSWORD;
const password = process.env.GL_ADMIN_PASSWORD ?? randomBytes(18).toString('base64url');
if (password.length < 14) {
  console.error('Password must be at least 14 characters.');
  process.exit(1);
}

const salt = webcrypto.getRandomValues(new Uint8Array(16));
const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const bits = await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
const hex = (b) => Buffer.from(b).toString('hex');
const hash = `pbkdf2$sha256$100000$${hex(salt)}$${hex(bits)}`;

const q = (s) => `'${s.replace(/'/g, "''")}'`;
const id = `usr_${randomUUID().replace(/-/g, '')}`;
const sql = `INSERT INTO admin_users (id, email, name, role, password_hash) VALUES (${q(id)}, ${q(email)}, ${q(name)}, ${q(role)}, ${q(hash)});`;

execFileSync('npx', ['wrangler', 'd1', 'execute', 'gaza-light-db', args.remote ? '--remote' : '--local', '--command', sql], {
  stdio: ['ignore', 'ignore', 'inherit'],
});
console.log(`Created ${role} ${email} (${args.remote ? 'remote' : 'local'} D1).`);
if (generated) console.log(`Generated password (shown once, store it in a password manager): ${password}`);
