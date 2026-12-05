#!/usr/bin/env node
/**
 * Can anything but a validated program reach a viewer's GPU?
 *
 * ## What this protects
 *
 * Skeeter's cube runs JavaScript its agent writes. The Neural Lattice must not:
 * its agent reads a world anybody can write words into, and every Member who
 * looks at a lattice would run whatever it produced in their own session. So
 * the lattice takes a program — data — and this holds the line:
 *
 *   - nothing in the lattice code compiles or evaluates a string
 *   - nothing puts the agent's words into markup
 *   - whatever the server sends is passed through `validateProgram` before it
 *     is drawn, even though the server already validated it
 *
 *   node scripts/latticecheck.mjs
 */
import { readFile } from 'node:fs/promises';

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
const files = ['src/game/lattice.ts', 'src/render/lattice.ts', 'src/entity/lattices.ts', 'src/ui/lattice-panel.ts'];
const failures = [];

for (const f of files) {
  const src = strip(await readFile(f, 'utf8'));
  for (const [re, what] of [
    [/new Function\s*\(/, 'compiles a string as code'],
    [/\beval\s*\(/, 'evaluates a string'],
    [/innerHTML|insertAdjacentHTML|outerHTML/, 'writes markup'],
    [/setTimeout\s*\(\s*['"`]/, 'schedules a string as code'],
  ]) {
    if (re.test(src)) failures.push(`${f} ${what}`);
  }
}

const manager = strip(await readFile('src/entity/lattices.ts', 'utf8'));
// The server's program is validated before it is kept, and nothing else of the
// server's is ever handed to a view: `body.program` appears exactly once.
if (!/const \{ program \} = validateProgram\(body\.program\);\s*this\.worldProgram = program;/.test(manager)) {
  failures.push('a program from the server is kept without validateProgram');
}
if ((manager.match(/body\.program/g) ?? []).length !== 2) {
  failures.push('the server\'s program is used somewhere other than the validated path');
}
// And the agent's note reaches the panel only as text.
const panel = strip(await readFile('src/ui/lattice-panel.ts', 'utf8'));
if (!/el\('span', 'lattice-note', this\.note\)/.test(panel) || !/e\.textContent = text/.test(panel)) {
  failures.push("the lattice agent's note is not written to the panel as plain text");
}

if (failures.length) {
  for (const f of failures) console.error(`  FAIL  ${f}`);
  process.exit(1);
}
console.log('  ok    the lattice draws validated data and runs no code');
