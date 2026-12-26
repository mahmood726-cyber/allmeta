// Faults found in the R package rnmamod 0.5.1 that these pages do not have on the same inputs.
// Expected numbers: closed form, or metasens::metamiss run in R (webR). They are not the pages' own output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const close = (a, b, tol, msg) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);

test('nma-inconsistency: node-splitting of a consistent network with a three-arm study gives no difference', () => {
  // d(1) = 0, d(2) = 1, d(3) = 3. rnmamod run_nodesplit gave direct 2.27 and indirect 3.07 for 2 v 3 (both are 2),
  // because the sign of a contrast flips when the baseline of the split has a higher number than another arm.
  const D = { 1: 0, 2: 1, 3: 3 };
  for (const o of ['123', '132', '213', '231', '312', '321']) {
    const [a, b, c] = o, row = (s, x, y, se) => `${x},${y},${D[y] - D[x]},${se},${s}`;
    const text = ['A,B,te,se,study', row('m', a, b, 0.5), row('m', a, c, 0.5), row('m', b, c, 0.5),
      row('s1', '1', '2', 0.4), row('s2', '3', '1', 0.4), row('s3', '2', '3', 0.4)].join('\n');
    const { c: ctx, elements } = harness();
    elements.get('f-model').value = 'FE';
    ctx.__almIncoLoad(text);
    const splits = ctx._almLastInco().nodeSplit;
    assert.equal(splits.length, 3, `arms ${o}`);
    for (const s of splits) {
      close(s.direct.mean, s.indirect.mean, 1e-9, `arms ${o}, ${s.comparison}`);
      const [x, y] = s.comparison.match(/[123]/g);
      close(Math.abs(s.direct.mean), Math.abs(D[y] - D[x]), 1e-9, `arms ${o}, ${s.comparison} direct`);
    }
  }
});

test('missing-outcome-ma: IMOR-adjusted effect equals metasens::metamiss, and is not rounded', () => {
  const M = require('../../../../shared/missing-outcome.js');
  const s = [{ label: 's', ee: 30, ne: 80, me: 20, ec: 20, nc: 90, mc: 10 }];
  const one = M.studyEffects(s, { sm: 'OR', method: 'IMOR', imorE: 1, imorC: 1 })[0];
  close(one.te, 0.7419373447, 1e-6, 'IMOR 1'); close(one.se, 0.3429563, 1e-6, 'IMOR 1 SE');
  const low = M.studyEffects(s, { sm: 'OR', method: 'IMOR', imorE: Math.exp(-1), imorC: Math.exp(-1) })[0];
  close(low.te, 0.6474355, 1e-6, 'IMOR 0.37'); close(low.se, 0.3396939, 1e-6, 'IMOR 0.37 SE');
});

test('nma-meta-reg: the prediction at a covariate value is shifted once and lies in its own interval', () => {
  // Exact data: B v A = 1 + 0.5x, C v A = 2 + 0.25x. At x = 4: 3 and 3. rnmamod league_heatmap applied the shift
  // to effects already evaluated at x = 4 and printed 3.00 (4.60 to 5.40).
  const E = require('../../../../shared/nma-meta-regression.js');
  const rows = [];
  [0, 1, 2, 5].forEach((x, i) => {
    rows.push({ studyId: `b${i}`, trtA: 'A', trtB: 'B', yi: 1 + 0.5 * x, sei: 0.4, covariate: x });
    rows.push({ studyId: `c${i}`, trtA: 'A', trtB: 'C', yi: 2 + 0.25 * x, sei: 0.4, covariate: x });
  });
  const p = E.fit(rows, ['A', 'B', 'C'], { method: 'FE', predictAt: [4] }).predictions[0].perTreatment;
  for (const t of ['B', 'C']) {
    close(p[t].estimate, 3, 1e-9, t);
    // regression SE at x = 4: 0.4 * sqrt(1/4 + (4 - 2)^2 / 14)
    close(p[t].se, 0.4 * Math.sqrt(1 / 4 + 4 / 14), 1e-9, `${t} SE`);
    assert.ok(p[t].ci_lo < p[t].estimate && p[t].estimate < p[t].ci_hi, t);
  }
});

test('grade-sof: RR, OR and RD each use their own formula for the absolute risk', () => {
  // rnmamod league_table_absolute_user puts RR and RD through the odds formula: baseline 200, RR 1 is not 200 there.
  const page = loadPage('grade-sof/index.html', { shared: ['shared/ma-pooled-v1.js'], pick: (s) => s.includes('"grade-sof-v1"') && s.includes('function outcomeFromPooled') });
  const abs = (effectType, effect, ciLo, ciHi) => page.ctx.__almSofAbs({ effectType, effect, ciLo, ciHi, assumed: '200 per 1,000' });
  assert.equal(abs('RR', '1', '0.5', '1.5'), '200 per 1,000 (100 to 300)');
  assert.equal(abs('OR', '0.5', '0.25', '1'), '111 per 1,000 (59 to 200)');     // 0.1/0.9, 0.05/0.85
  assert.equal(abs('RD', '0', '-0.1', '0.1'), '200 per 1,000 (100 to 300)');
});

test('bayesian-nma: the treatment that is best in the chosen direction has the highest SUCRA', () => {
  // rnmamod league_table_absolute_user lists treatments from worst to best where best to worst is documented.
  const B = require('../../../../bayesian-nma/mcmc-engine.js');
  const res = { model: { trts: ['X', 'Y', 'Z'] }, ranksHigh: [[0.8, 0.2, 0], [0.2, 0.7, 0.1], [0, 0.1, 0.9]] };
  const by = d => Object.fromEntries(B.ranking(res, d).map(r => [r.treatment, r.sucra]));
  const hi = by('high'), lo = by('low');
  close(hi.X, 0.9, 1e-12, 'X high'); close(hi.Y, 0.55, 1e-12, 'Y high'); close(hi.Z, 0.05, 1e-12, 'Z high');
  close(lo.X, 0.1, 1e-12, 'X low'); close(lo.Z, 0.95, 1e-12, 'Z low');
});

test('transitivity: the assessment does not depend on the order of the trials', () => {
  // rnmamod comp_clustering attaches dissimilarities to the wrong comparisons unless trials are sorted by comparison.
  const T = require('../../../../shared/transitivity-v1.js');
  const mk = (node, age) => ({ node, mods: { age } });
  const trials = [mk('B-A', 40), mk('C-B', 60), mk('B-A', 50), mk('C-A', 70), mk('C-B', 62)];
  const orders = [trials, [...trials].reverse(), [3, 0, 4, 2, 1].map(i => trials[i])];
  for (const t of orders) {
    const r = T.assessTransitivity({ trials: t, modifiers: [{ id: 'age', name: 'Age' }] }).modifiers[0];
    assert.deepEqual(Object.fromEntries(Object.entries(r.nodeMeans).sort()), { 'B-A': 45, 'C-A': 70, 'C-B': 61 });
  }
});
