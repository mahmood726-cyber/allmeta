import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const F = require('../../../../shared/fragility.js');
const { page } = require('../../../../fragility/tests/harness.cjs');
const read = p => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
// Constructed stress input from review #1038; not clinical data.
const large = [
  { e1: 20000, n1: 200000, e0: 180000, n0: 200000 },
  { e1: 180000, n1: 200000, e0: 20000, n0: 200000 },
];

function limited(r) {
  assert.equal(r.FI, null);
  assert.equal(r.FQ, null);
  assert.equal(r.status, 'computation-limit');
  assert.match(r.dir, /computation limit.*100000/i);
  assert.doesNotMatch(r.dir, /cannot be altered/);
}

test('reverse search exhaustion reports a computation limit, not impossibility', () => {
  limited(F.fragility(large, { measure: 'OR' }));
});

test('significant-result search also distinguishes the computation limit', () => {
  const rows = Array.from({ length: 2 }, () => ({ e1: 100000, n1: 1000000, e0: 900000, n0: 1000000 }));
  const r = F.fragility(rows, { measure: 'OR' });
  assert.ok(r.pooled.hi < 0);
  limited(r);
});

test('the page shows a computation limit without an impossible-flip message', () => {
  const { ctx, el } = page();
  ctx.AlmFragility = F;
  el('data').value = large.map(s => [s.e1, s.n1, s.e0, s.n0].join(',')).join('\n');
  ctx.run();
  assert.match(el('tbody').innerHTML, /computation limit/i);
  assert.doesNotMatch(el('mods').innerHTML, /cannot be flipped/);
});

test('genuine exhaustion of possible changes retains its distinct result', () => {
  const r = F.fragility([{ e1: 1, n1: 2, e0: 1, n0: 2 }, { e1: 0, n1: 1, e0: 1, n0: 1 }], { measure: 'OR' });
  assert.equal(r.FI, null);
  assert.equal(r.dir, 'non-significance cannot be altered');
  assert.notEqual(r.status, 'computation-limit');
});

test('the page discloses both observed tiny-study path exceptions, with FI/FQ agreement', () => {
  const ref = JSON.parse(read('hub/shared/tests/unit/fragility-r-validation.json'));
  const html = read('fragility/index.html');
  for (const measure of ['OR', 'RD']) {
    const c = ref.cases.find(c => c.id === 'tiny 2' && c.measure === measure);
    const r = F.fragility(c.e1.map((e1, i) => ({ e1, n1: c.n1[i], e0: c.e0[i], n0: c.n0[i] })), { measure });
    assert.equal(r.FI, c.FI);
    assert.equal(r.FQ, c.FQ);
    assert.notDeepEqual(r.modifications.map(m => m.study), c.sid);
  }
  assert.match(html, /two path exceptions.*tiny 2.*OR.*RD/is);
  assert.match(html, /FI and FQ agree/);
});

test('R-check guidance includes non-significant FI comparisons', () => {
  assert.doesNotMatch(read('fragility/r-check.js'), /Non-significant FI is not compared/);
});
