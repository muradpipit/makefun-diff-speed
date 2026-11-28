// Diff Speed entry: the program the harness runs (`node main.ts`, Node 22).
// It reads every case from /input/cases.json (MAKEFUN_INPUT_DIR outside a
// container), answers each one alone with run() from solve.js, and writes
// /output/answers.json (MAKEFUN_OUTPUT_DIR): a JSON array of the answers, one
// per case and in the cases' order. It writes nothing anywhere else, uses no
// network, and is deterministic: two runs over the same set write
// byte-identical output.

import { readFileSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// V8's incremental marking off, set before solve.js is imported so all of its
// work runs under it (the rules: the house baseline runs with
// --no-incremental-marking, and an entry may tune V8's flags too).
setFlagsFromString('--no-incremental-marking');

/** solve.js, imported by its URL (a .js module carries no types) and typed by its contract. */
const { run } = (await import(new URL('./solve.js', import.meta.url).href)) as { run: (input: unknown) => unknown };

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const cases = JSON.parse(readFileSync(join(INPUT_DIR, 'cases.json'), 'utf8')) as { id: string; input: unknown }[];
const answers: unknown[] = [];
for (const c of cases) answers.push(run(c.input));
mkdirSync(OUTPUT_DIR, { recursive: true });
writeFileSync(join(OUTPUT_DIR, 'answers.json'), JSON.stringify(answers));
// The collector reads the outputs as another user: leave the file readable.
chmodSync(join(OUTPUT_DIR, 'answers.json'), 0o644);
