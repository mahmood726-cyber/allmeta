// R zcurve 2.6.0 reads the printed value "p = .000" as exactly zero (z = Inf): in a noise-free sample with true mean z = 3 the
// ERR came out .70 where .85 is right. The p-curve page must not take a printed zero as an exact p-value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../p-curve/index.html', import.meta.url), 'utf8');
const i = html.indexOf('const NUM_RE ='), j = html.indexOf('function analyze(', i);
assert.ok(i > 0 && j > i);
const ctx = {};
vm.runInNewContext(html.slice(i, j) + ';this.readInput=readInput', ctx);

test('p = .000 is left out and counted as excluded, not analysed as an exact zero', () => {
  const r = ctx.readInput('0.000 .000 0 0.012 0.03 0.001');
  assert.deepEqual([...r.used], [0.012, 0.03, 0.001]);
  assert.equal(r.n_numeric_excluded, 3);
});
test('a printed .05 is not significant and is counted as excluded', () => {
  const r = ctx.readInput('0.05 .05 0.049');
  assert.deepEqual([...r.used], [0.049]);
  assert.equal(r.n_numeric_excluded, 2);
});
test('inequalities such as "<.001" are listed as unread, not turned into the cut-off', () => {
  const r = ctx.readInput('<.001 p<.05 0.02');
  assert.deepEqual([...r.used], [0.02]);
  assert.equal(r.invalid.length, 2);
});
test('the number left out is shown to the reader', () => {
  assert.match(html, /\$\{inp\.n_numeric_excluded\} excluded/);
});
