// The 1·SEM row said "matches SD in highly reliable measures". SEM = SD x sqrt(1 - ICC): with a high ICC the SEM is
// close to 0; it equals the SD only when the ICC is 0. Run from the repository root:
// node --test hub/shared/tests/unit/mcid-sem-rationale.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../../../mcid/index.html', import.meta.url), 'utf8');

test('the 1·SEM rationale agrees with SEM = SD x sqrt(1 - ICC)', () => {
  const row = html.split('\n').find((l) => l.includes('m: "1·SEM"'));
  assert.doesNotMatch(row, /matches SD/);
  const icc = Number(row.match(/ICC is (0\.\d+)/)[1]), share = Number(row.match(/equal to (0\.\d+)·SD/)[1]);
  assert.equal(Math.sqrt(1 - icc), share);
});
