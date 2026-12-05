/**
 * Dump the StoneCraft database to ./backups.
 *
 * Exists because a world is hundreds of edits of irreplaceable work and this
 * project had no backups at all until one was lost. Keeps the last 20.
 */
import { execFileSync } from 'node:child_process';
import { openSync } from 'node:fs';
import { mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'backups';
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join(dir, `stonecraft-${stamp}.sql`);

execFileSync('docker', ['exec', 'stonecraft-db', 'pg_dump', '-U', 'stonecraft', '-d', 'stonecraft'],
  { stdio: ['ignore', openSync(file, 'w'), 'inherit'] });

const kept = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
for (const old of kept.slice(0, Math.max(0, kept.length - 20))) unlinkSync(join(dir, old));
console.log(`[stonecraft] wrote ${file}`);
