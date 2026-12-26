// nma-pro-v2: the direct estimate of a comparison must not depend on which arm each trial was entered first.
//
// Class: row / arm-order dependence of a pooled estimate (reported for BUGSnet pma() in the 23 Dec 2026 audit of NMA
// packages, row B01). On the page, until this test, two panels grouped the rows of a comparison by the SORTED pair of
// treatment names but pooled each row as entered:
//   - Mantel-Haenszel panel (MantelHaenszelNMA.analyze): a trial typed as (P, A) among trials typed as (A, P) had its
//     arms swapped in the sums, so the pooled A vs P odds ratio 0.588 became 0.959;
//   - Composite-likelihood panel (CompositeLikelihoodNMA.analyze, directEstimates): the row's log OR entered with the
//     wrong sign (A vs P -0.530 became -0.045).
// The network estimates of the page (FrequentistNMA) were not affected: its design matrix carries the direction.
//
// Reference for A vs P, three trials 12/100 v 20/100, 15/120 v 25/118, 13/90 v 18/95 (R 4.5.1, meta 8.3-0):
//   metabin(ea, na, ep, np, sm = sm, method = "MH")$TE.common / $seTE.common; method = "Inverse" for the IV line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, countsRow } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const F = get('FrequentistNMA'), MH = get('MantelHaenszelNMA'), CL = get('CompositeLikelihoodNMA'), AppState = get('AppState');

const BASE = [
  countsRow('s1', 'A', 12, 100, 'P', 20, 100), countsRow('s2', 'A', 15, 120, 'P', 25, 118), countsRow('s11', 'A', 13, 90, 'P', 18, 95),
  countsRow('s3', 'B', 9, 100, 'P', 21, 100), countsRow('s4', 'B', 14, 150, 'P', 30, 150),
  countsRow('s5', 'C', 8, 100, 'P', 19, 100), countsRow('s6', 'C', 10, 110, 'A', 14, 112), countsRow('s7', 'B', 11, 100, 'A', 13, 100),
  countsRow('s10', 'B', 10, 100, 'C', 9, 100),
];
const flip = s => ({ ...s, treatment1: s.treatment2, events1: s.events2, n1: s.n2, treatment2: s.treatment1, events2: s.events1, n2: s.n1 });
const VARIANTS = {
  'every second row entered the other way': BASE.map((s, i) => (i % 2 ? flip(s) : s)),
  'every row entered the other way': BASE.map(flip),
  'rows in reverse order': BASE.slice().reverse(),
  'one A vs P trial entered the other way': BASE.map((s, i) => (i === 1 ? flip(s) : s)),
};
const O = { reference: 'P', estimator: 'DL', smallStudyCorrection: 'none' };

// every comparison as "first name alphabetically vs second", on the analysis scale (log for ratios)
function mh(studies, sm) {
  AppState.results = F.analyze(studies, { ...O, effectMeasure: sm });
  const r = MH.analyze(studies, { ...O, effectMeasure: sm });
  assert.equal(r.applicable, true);
  const out = {};
  for (const m of r.mhResults) {
    const sorted = [m.t1, m.t2].sort(), sign = m.t1 === sorted[0] ? 1 : -1;
    out[sorted.join('|')] = { est: sign * m.logEstimate, se: m.se, n: m.nStudies, divergent: m.divergent };
  }
  return out;
}

const R_MH = { OR: [-0.530578458335813, 0.220299268762825], RR: [-0.444241559199765, 0.185492403006131], RD: [-0.0722432905484247, 0.0296121919947133] };

for (const sm of ['OR', 'RR', 'RD']) {
  test(`nma-pro-v2 Mantel-Haenszel panel (${sm}): A vs P equals meta::metabin(method = "MH")`, () => {
    const a = mh(BASE, sm)['A|P'];
    assert.ok(Math.abs(a.est - R_MH[sm][0]) < 1e-10 && Math.abs(a.se - R_MH[sm][1]) < 1e-10, `${a.est} (${a.se}) vs R ${R_MH[sm]}`);
  });
  for (const [name, studies] of Object.entries(VARIANTS)) {
    test(`nma-pro-v2 Mantel-Haenszel panel (${sm}): same pooled estimates with ${name}`, () => {
      const base = mh(BASE, sm), v = mh(studies, sm);
      assert.deepEqual(Object.keys(v).sort(), Object.keys(base).sort());
      for (const k of Object.keys(base)) {
        assert.ok(Math.abs(v[k].est - base[k].est) < 1e-12, `${k}: ${base[k].est} as entered, ${v[k].est} with ${name}`);
        assert.ok(Math.abs(v[k].se - base[k].se) < 1e-12, `${k}: SE ${base[k].se} as entered, ${v[k].se} with ${name}`);
        assert.equal(v[k].divergent, base[k].divergent, `${k}: divergence flag`);
      }
    });
  }
}

test('nma-pro-v2 Mantel-Haenszel panel: the comparison label names the arms in the order of the estimate', () => {
  AppState.results = F.analyze(VARIANTS['every row entered the other way'], { ...O, effectMeasure: 'OR' });
  for (const m of MH.analyze(VARIANTS['every row entered the other way'], { ...O, effectMeasure: 'OR' }).mhResults) assert.equal(m.comparison, `${m.t1} vs ${m.t2}`);
});

function direct(studies) {
  const r = CL.analyze(studies, { ...O, effectMeasure: 'OR' });
  assert.equal(r.applicable, true);
  return r.directEstimates;
}
test('nma-pro-v2 composite-likelihood panel: the direct A vs P log OR equals the inverse-variance pooled value (meta::metabin)', () => {
  const d = direct(BASE)['A|P'];
  assert.equal(d.estimate, (-0.529913185236434).toFixed(4));
  assert.equal(d.se, (0.220594090248865).toFixed(4));
});
for (const [name, studies] of Object.entries(VARIANTS)) {
  test(`nma-pro-v2 composite-likelihood panel: same direct estimates with ${name}`, () => {
    const base = direct(BASE), v = direct(studies);
    for (const k of Object.keys(base)) assert.deepEqual({ ...v[k] }, { ...base[k] }, k);
  });
}
