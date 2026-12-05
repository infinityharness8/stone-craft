/**
 * `npm test`: run every check in `tools/` and say which ones failed.
 *
 * ## Why this exists
 *
 * `tools/` held ninety-odd checks and nothing ran them as a set. They drifted
 * until eight were red and nobody knew (see PR #1). A check that only runs when
 * somebody remembers which one covers a change is not a check.
 *
 * ## What counts as a check
 *
 * Every `tools/*.ts` except files starting with `_`, which are helpers rather
 * than checks (`_where.ts` prints where things are; it asserts nothing). A check
 * passes when it exits 0. That is the whole contract, and every existing check
 * already keeps it.
 *
 * ## Checks that need Psalm Radio
 *
 * A few read files from `../Psalm-Radio`, which is a separate, private repo.
 * Where it is not checked out next to this one, those checks are reported as
 * skipped rather than failed — a clone of this repo cannot fix them, so a red
 * mark would be noise. Whether they belong here at all is issue #4.
 *
 * Usage:
 *   npm test                  run everything
 *   npm test -- folk trade    run only checks whose name contains a word given
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const toolsDir = join(root, 'tools');
const psalmRadio = join(root, '..', 'Psalm-Radio');

const filters = process.argv.slice(2).map((f) => f.toLowerCase());
const checks = readdirSync(toolsDir)
  .filter((f) => f.endsWith('.ts') && !f.startsWith('_'))
  .filter((f) => filters.length === 0 || filters.some((w) => f.toLowerCase().includes(w)))
  .sort();

if (checks.length === 0) {
  console.error(`No checks match: ${filters.join(' ')}`);
  process.exit(1);
}

/**
 * Read from source rather than listed here, so a new check can't be forgotten.
 *
 * Matched on the bare name, not a path: checks spell it both as
 * `'../Psalm-Radio/…'` and as `join(…, '..', 'Psalm-Radio', …)`, and matching
 * only the first let `folkcheck` crash in a clone instead of being skipped.
 */
const needsPsalmRadio = (file) =>
  readFileSync(join(toolsDir, file), 'utf8').includes('Psalm-Radio');

/** The lines worth showing from a failed check: what it said was wrong. */
function failureLines(output) {
  const lines = output.split('\n');
  const flagged = lines.filter((l) => /\bFAIL\b|Error\b|error\b|BAD\b|PROBLEMS:/.test(l));
  // A crash with no FAIL line still needs its message and where it happened.
  return (flagged.length > 0 ? flagged : lines.filter((l) => l.trim()).slice(-8))
    .slice(0, 20)
    .map((l) => `      ${l.trimEnd()}`);
}

function run(file) {
  return new Promise((resolve) => {
    if (needsPsalmRadio(file) && !existsSync(psalmRadio)) {
      resolve({ file, status: 'skip', ms: 0, output: '' });
      return;
    }
    const started = performance.now();
    // Root as the working directory: some checks read `../Psalm-Radio` relative to it.
    const child = spawn(process.execPath, ['--import', 'tsx', join('tools', file)], {
      cwd: root,
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const ms = Math.round(performance.now() - started);
      const status = code === 0 ? 'pass' : 'fail';
      resolve({ file, status, ms, output: signal ? `${output}\nKilled after 120 s (${signal})` : output });
    });
  });
}

async function runAll(files, width) {
  const results = [];
  let next = 0;
  async function worker() {
    while (next < files.length) {
      const file = files[next++];
      const result = await run(file);
      results.push(result);
      if (result.status === 'fail') process.stdout.write('F');
      else if (result.status === 'skip') process.stdout.write('s');
      else process.stdout.write('.');
    }
  }
  await Promise.all(Array.from({ length: Math.min(width, files.length) }, worker));
  process.stdout.write('\n');
  return results.sort((a, b) => a.file.localeCompare(b.file));
}

const started = performance.now();
console.log(`Running ${checks.length} check${checks.length === 1 ? '' : 's'}`);
const results = await runAll(checks, availableParallelism());
const seconds = ((performance.now() - started) / 1000).toFixed(1);

const failed = results.filter((r) => r.status === 'fail');
const skipped = results.filter((r) => r.status === 'skip');
const passed = results.filter((r) => r.status === 'pass');

for (const r of skipped) {
  console.log(`  skip  ${r.file}  (needs ../Psalm-Radio, which isn't here; see issue #4)`);
}
for (const r of failed) {
  console.log(`\n  FAIL  ${r.file}  (${r.ms} ms)`);
  console.log(failureLines(r.output).join('\n'));
  console.log(`      Run it alone: npx tsx tools/${r.file}`);
}

console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped in ${seconds} s`);
process.exit(failed.length > 0 ? 1 : 0);
