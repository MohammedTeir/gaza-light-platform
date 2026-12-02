#!/usr/bin/env node
/**
 * Break-glass MFA reset (lost phone AND lost recovery codes, e.g. the only super_admin).
 * Requires Cloudflare account access to the D1 database — i.e. it is gated by
 * Cloudflare account security, not by the app. Clears the user's TOTP secret and
 * recovery codes and kills all of their sessions; they enrol again at next login.
 *
 *   npm run admin:reset-mfa -- --email board@gazalight.org [--remote]
 *
 * Record the reason in the board minutes: this action bypasses the app's audit log.
 */
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({ options: { email: { type: 'string' }, remote: { type: 'boolean', default: false } } });
const email = String(args.email ?? '').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Usage: --email <admin email> [--remote]');
  process.exit(1);
}
const q = (s) => `'${s.replace(/'/g, "''")}'`;
const sql = `UPDATE admin_users SET totp_secret_enc = NULL, totp_enabled = 0, recovery_codes = '[]', session_version = session_version + 1, failed_logins = 0, locked_until = NULL WHERE email = ${q(email)};`;
execFileSync('npx', ['wrangler', 'd1', 'execute', 'gaza-light-db', args.remote ? '--remote' : '--local', '--command', sql], { stdio: ['ignore', 'inherit', 'inherit'] });
console.log(`MFA reset for ${email}. They must enrol a new authenticator at next sign-in.`);
