#!/usr/bin/env node
/**
 * One SQL file that sets up an EMPTY D1 database: every migration in order, plus the rows
 * `wrangler d1 migrations apply` keeps in its d1_migrations table (same schema), so later
 * migrations still apply normally with Wrangler.
 *
 *   npm run db:setup-sql > gaza-light-d1-setup.sql
 *
 * For a first setup without a terminal: run the file once in the D1 console (or through
 * Cloudflare's agent). Never run it on a database that already has tables.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', 'migrations');
const files = readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
const out = [
  '-- Gaza Light: creates all tables on an EMPTY D1 database. Run once.',
  'CREATE TABLE IF NOT EXISTS d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);',
];
for (const f of files) {
  out.push('', `-- ===== ${f} =====`, readFileSync(join(dir, f), 'utf8').replaceAll('--> statement-breakpoint', ''), `INSERT INTO d1_migrations (name) VALUES ('${f}');`);
}
process.stdout.write(out.join('\n') + '\n');
