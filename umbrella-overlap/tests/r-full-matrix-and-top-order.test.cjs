// F13: every displayed cell and the distinct, descending most-shared list must be checked.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const U = require('../../shared/umbrella-overlap-v1.js');
const R = require('../umbrella-r.js');
const harness = require('./page-harness.cjs');
const rscript = process.env.RSCRIPT || 'Rscript';
const available = spawnSync(rscript, ['--version'], {encoding:'utf8'});
const skip = available.error || available.status !== 0 ? 'Rscript unavailable' : false;
function run(text, mutate = () => {}) {
  const result = U.overlap(U.parseReviews(text));
  mutate(result);
  const p = spawnSync(rscript, ['--vanilla', '-'], {
    input:R.buildScript(text, result), encoding:'utf8', timeout:120000,
  });
  assert.equal(p.status, 0, p.stdout + p.stderr);
  return p.stdout;
}
function example() {
  const h = harness();
  h.nodes['btn-example'].handlers.click();
  return h.nodes['f-data'].value;
}
test('F13 built-in example checks all 16 cells and both list requirements', {skip}, () => {
  const out = run(example());
  assert.match(out, /MATCH 34\/34\s*$/);
  assert.equal((out.match(/shared studies \[/g) || []).length, 16);
});
test('F13 lower triangle corruption fails independently', {skip}, () => {
  const out = run(example(), r => {r.matrix[1][0] = 99;});
  assert.match(out, /MISMATCH 33\/34\s*$/);
  assert.match(out, /shared studies \[2,1\].*DIFF/);
});
test('F13 duplicated top ID fails even when omitted IDs tie', {skip}, () => {
  const out = run('A: a, b\nB: a, b', r => {r.mostShared = ['a', 'a'];});
  assert.match(out, /most-shared: distinct, each cited by >1 review.*DIFF/);
  assert.match(out, /MISMATCH/);
});
test('F13 ascending top frequencies fail with correct individual counts', {skip}, () => {
  const out = run(example(), r => {r.mostShared.reverse();});
  assert.match(out, /most-shared: most-cited first.*DIFF/);
  assert.match(out, /MISMATCH 33\/34\s*$/);
});
test('F13 disjoint reviews accept an empty most-shared list', {skip}, () => {
  assert.match(run('A: a\nB: b'), /MATCH 16\/16\s*$/);
});
test('F13 equal-frequency ties remain valid', {skip}, () => {
  assert.match(run('A: a, b\nB: a, b', r => r.mostShared.reverse()), /MATCH 18\/18\s*$/);
});
