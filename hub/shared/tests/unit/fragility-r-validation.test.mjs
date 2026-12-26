// fragility page vs the CRAN package itself: fragility::frag.ma (fragility 2.0, defaults:
// DL, z, drop00 = FALSE, alpha 0.05, mod.dir = "both"), every pooled fit by metafor::rma.uni
// (fragility-r-validation.R -> .json; R 4.5.1, metafor 4.8-0; frag.ma.R sourced from CRAN).
// 76 data sets (page example, 11 published, 4 constructed edge cases, 60 simulated) x OR, RR, RD
// = 228 analyses: 146 significant, 82 not significant.
//
// Gap closed here: for a NON-significant pooled result frag.ma reports the number of changes
// that creates significance (both directions searched, the smaller count kept); the page
// reported no index at all ("non-sig FI not computed"). 79 of these 82 analyses have an
// index in R; all 79 failed before the change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const F = require('../../../../shared/fragility.js');
const R = JSON.parse(readFileSync(new URL('./fragility-r-validation.json', import.meta.url), 'utf8'));
const studies = c => c.e1.map((e, i) => ({ e1: e, n1: c.n1[i], e0: c.e0[i], n0: c.n0[i] }));
const pagePath = r => (r.modifications || []).map(m => [m.study, m.arm === 'control' ? m.dir : 0, m.arm === 'treatment' ? m.dir : 0].join(':')).join(' ');
const rPath = c => c.sid.map((s, i) => [s, c.g0[i], c.g1[i]].join(':')).join(' ');
// Two identical studies: which of them a step changes is decided by the last bit of two pooled
// bounds that are equal in exact arithmetic. FI, FQ and direction are compared; the order of the
// two studies in the path is not (the page states this limit of path agreement).
const TIED_PATH = new Set(['tiny 2|OR', 'tiny 2|RD']);

test('reference: frag.ma from CRAN fragility 2.0, 228 analyses', () => {
  assert.match(R._reference, /fragility 2\.0/);
  assert.equal(R.cases.length, 228);
  assert.ok(R.cases.every(c => !c.error));
  const n = d => R.cases.filter(c => c.dir === d).length;
  assert.equal(n('significance altered to non-significance'), 146);
  assert.equal(n('non-significance altered to significance'), 79);
  assert.equal(n('non-significance cannot be altered'), 3);
});

test('pooled estimate and CI = metafor (as frag.ma calls it), all 228', () => {
  for (const c of R.cases) {
    const r = F.fragility(studies(c), { measure: c.measure });
    assert.ok(Math.abs(r.pooled.est - c.est) < 1e-12 && Math.abs(r.pooled.lo - c.ci[0]) < 1e-12 && Math.abs(r.pooled.hi - c.ci[1]) < 1e-12, `${c.id} ${c.measure} pooled`);
  }
});

test('significant results: FI, FQ, direction and the whole modification path = frag.ma (146)', () => {
  let n = 0;
  for (const c of R.cases.filter(c => c.dir.startsWith('significance'))) {
    const r = F.fragility(studies(c), { measure: c.measure }), tag = `${c.id} ${c.measure}`;
    assert.equal(r.FI, c.FI, tag + ' FI'); assert.equal(r.dir, c.dir, tag);
    assert.ok(Math.abs(r.FQ - c.FQ) < 1e-15, tag + ' FQ');
    assert.equal(pagePath(r), rPath(c), tag + ' path');
    n++;
  }
  assert.equal(n, 146);
});

test('non-significant results: FI, FQ and direction = frag.ma (82); paths except tiny 2 OR/RD', () => {
  let withFI = 0, without = 0, below = 0, above = 0;
  for (const c of R.cases.filter(c => c.dir.startsWith('non-significance'))) {
    const r = F.fragility(studies(c), { measure: c.measure }), tag = `${c.id} ${c.measure}`;
    assert.equal(r.dir, c.dir, tag + ' direction');
    assert.equal(r.FI, c.FI, tag + ' FI');
    if (c.FI === null) { without++; assert.equal(r.FQ, null); assert.equal(r.modifications.length, 0); continue; }
    withFI++;
    assert.ok(Math.abs(r.FQ - c.FQ) < 1e-15, tag + ' FQ');
    if (!TIED_PATH.has(`${c.id}|${c.measure}`)) assert.equal(pagePath(r), rPath(c), tag + ' path');
    // direction of the search that won: control +1 / treatment -1 pushes the effect below the null
    const first = r.modifications[0], isBelow = first.arm === 'control' ? first.dir > 0 : first.dir < 0;
    assert.equal(r.toward, isBelow ? 'below the null' : 'above the null', tag);
    assert.ok(r.modifications.every(m => (m.arm === 'control' ? m.dir > 0 : m.dir < 0) === isBelow), tag + ': one direction only');
    isBelow ? below++ : above++;
  }
  assert.equal(withFI, 79); assert.equal(without, 3);
  assert.ok(below > 10 && above > 10, `both directions occur (${below} below, ${above} above)`);
});

test('the MH/Peto page convention is unchanged: no index for a non-significant result', () => {
  const c = R.cases.find(x => x.id === 'symmetric' && x.measure === 'OR');
  const r = F.fragility(studies(c), { measure: 'OR', convention: 'mh-peto-v1' });
  assert.equal(r.FI, null);
  assert.match(r.dir, /not significant/);
});
