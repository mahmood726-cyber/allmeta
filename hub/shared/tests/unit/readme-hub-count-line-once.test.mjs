// README.md states the catalog counts in one sentence ("The hub lists N catalog entries ..."), which
// scripts/drift_sweep.py parses. #1179's merge left that sentence twice; it must appear exactly once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
test('README states the hub catalog counts exactly once', () => {
  const txt = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const n = (txt.match(/^The hub lists \d+ catalog entries/gm) || []).length;
  assert.equal(n, 1, `README has ${n} "The hub lists N catalog entries" lines`);
});
