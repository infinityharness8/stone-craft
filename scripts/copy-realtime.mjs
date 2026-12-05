import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Copy the realtime server into Psalm Radio.
 *
 * The socket protocol is spoken by two halves that live in different repos —
 * the client here, the production server there — and the one way to guarantee
 * they agree is for there to be exactly one copy of the server. This is that
 * copy, stamped with a header so nobody edits the wrong end of it.
 *
 * Runs as part of `build:realm`, alongside the world bundle, so a deploy can
 * never ship a new client against an old server.
 */

const here = dirname(fileURLToPath(import.meta.url));
const from = join(here, '..', 'server', 'realtime.ts');
const to = join(here, '..', '..', 'Psalm-Radio', 'socket', 'realtime.ts');

const banner = `/*
 * GENERATED — do not edit here.
 *
 * Copied from the StoneCraft repo (server/realtime.ts) by \`npm run build:realm\`.
 * Edit it there; this copy is overwritten on every build.
 */
`;

const source = await readFile(from, 'utf8');
await writeFile(to, banner + source);
console.log(`copied realtime.ts -> ${to}`);
