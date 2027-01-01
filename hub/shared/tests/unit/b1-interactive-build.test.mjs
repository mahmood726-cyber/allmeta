// The one-file B1 page carries a copy of the shared export script: it must be rebuilt when that script changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n').trim();
test('the interactive B1 page holds the current chart-export-auto.js (run its build.mjs)', () => {
  assert.ok(read('paper-interactive/b1-rosiglitazone/index.html').includes(read('hub/shared/chart-export-auto.js')));
});
