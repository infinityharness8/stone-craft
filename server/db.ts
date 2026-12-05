import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Which database to use.
 *
 * Tests must never point at this one. Automated runs set DATABASE_URL to a
 * separate `stonecraft_test` database, because a test that wants clean state
 * reaches for TRUNCATE, and TRUNCATE against the player's live database
 * destroys their world with no way back. Keeping them apart is the only
 * reliable guard — remembering not to run the wrong command is not one.
 */
export const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgres://stonecraft:stonecraft@127.0.0.1:5433/stonecraft';

/** Refuses to run destructive test setup against a non-test database. */
export function assertTestDatabase(): void {
  if (!/stonecraft_test/.test(DATABASE_URL)) {
    throw new Error(
      `Refusing to run test setup against ${DATABASE_URL}. ` +
      'Set DATABASE_URL to a database whose name contains "stonecraft_test".',
    );
  }
}

export const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
});

/** Apply the schema. Every statement is IF NOT EXISTS, so this is idempotent. */
export async function migrate(): Promise<void> {
  const sql = await readFile(join(here, 'schema.sql'), 'utf8');
  await pool.query(sql);
}

/** Retry the initial connection — the container may still be starting. */
export async function waitForDatabase(attempts = 30): Promise<void> {
  for (let i = 1; i <= attempts; i++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      if (i === attempts) throw err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
