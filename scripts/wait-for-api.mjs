/**
 * Block until the API answers, so `npm run dev` does not open Vite onto a
 * server that is still starting.
 *
 * Times out rather than hanging: with no database running the API never comes
 * up, and the client is designed to play offline in that case. Refusing to
 * start the dev server would be worse than starting it with a warning.
 */

const url = process.env.API_HEALTH_URL ?? 'http://127.0.0.1:8787/api/health';
const timeoutMs = Number(process.env.API_WAIT_MS ?? 20_000);
const started = Date.now();

while (Date.now() - started < timeoutMs) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      console.log(`[stonecraft] API ready after ${Date.now() - started}ms`);
      process.exit(0);
    }
  } catch {
    // Not up yet.
  }
  await new Promise((r) => setTimeout(r, 250));
}

console.warn(
  `[stonecraft] API did not respond within ${timeoutMs}ms — starting the client anyway.\n` +
  '            It will play offline (no saving). Is the database up? Try: npm run db:up',
);
process.exit(0);
