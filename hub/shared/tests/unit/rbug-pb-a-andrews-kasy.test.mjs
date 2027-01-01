// HTA publication-bias panel, Andrews-Kasy step selection model (shared/andrews-kasy.js through
// HTA/src/engine/frontierMeta.js) against the fault classes found in publication-bias R packages
// (weightr 2.0.2 weightfunct, puniform, PublicationBias). PINS of what is avoided on fresh inputs;
// "avoided" = does not show these specific faults on the tested inputs.
//
//   P1  unit of the data (weightr: errors at 1e-2, wrong tau2 at 1e3)     avoided: 6e-10 relative, 1e-4 .. 1e6
//   P2  row order                                                          avoided
//   P4  cutpoints: unsorted, duplicated, 0 or 1, more cells than studies, z exactly on a cutoff
//       (weightr: user weights not reordered with unsorted steps)          avoided / refused with a reason
//   P6  mirrored data, symmetric model                                     avoided (5e-11; log-lik. exact)
//       (the sign-dependent model refused negative-side data: fixed in the draft "HTA Andrews-Kasy: ... negative")
//   P7  likelihood-ratio test: statistic not negative, df = number of cells beside the reference
//       (weightr: abs() of the difference, heterogeneity df = k)           avoided
//   P8  starts: the estimate equals an independent multi-start maximum     avoided (4e-9; log-lik. 2e-14)
//   P9  k too small, zero SE, none / all significant refused with a reason; SE 1e-6, |z| = 141, k = 2000 finite
//   P10 CI level honoured
//
// Reference: rbug-pb-a-ak-reference.json = an independent likelihood (plain pnorm differences) maximised by
// Nelder-Mead from 60 random starts (rbug-pb-a-ak-reference.gen.js), and metafor 4.8-0
// selmodel(type = "stepfun") for the sign-dependent fits (rbug-pb-a-ak-reference.R, R 4.5.1 in webR).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const AK = require(path.join(here, '../../../../shared/andrews-kasy.js'));
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const ref = JSON.parse(readFileSync(path.join(here, 'rbug-pb-a-ak-reference.json'), 'utf8'));
const pb = new F.AdvancedPublicationBias();
const run = (d, o) => pb.andrewsKasy(d.y.map((y, i) => ({ effect: y, se: d.se[i] })), o);
const P = ref.probe, base = run(P, {});
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

test('P8: mean, tau, log-likelihood and LRT equal an independent multi-start maximum (11 fits)', () => {
  let n = 0;
  for (const r of ref.fits) {
    if (r.refused) continue;
    const f = run(ref.data[r.seed], { symmetric: r.sym }); n++;
    assert.ok(Math.abs(f.adjustedEstimate - r.ref_mu) < 2e-8, `seed ${r.seed} ${r.sym}: ${f.adjustedEstimate} vs ${r.ref_mu}`);
    assert.ok(Math.abs(f.tau - r.ref_tau) < 2e-7, `seed ${r.seed} tau`);
    assert.ok(Math.abs(f.logLik - r.ref_ll) < 1e-10, `seed ${r.seed} log-likelihood`);
    assert.ok(Math.abs(f.selectionTest.statistic - r.ref_lrt) < 1e-9, `seed ${r.seed} LRT`);
    assert.equal(f.otherMaxima, 0); assert.equal(f.converged, true);
  }
  assert.equal(n, 11);
});

test('P8/P7: the sign-dependent fits against metafor::selmodel (stepfun): log-likelihood never below, LRT df equal', () => {
  for (const seed of Object.keys(ref.metafor)) {
    const f = run(ref.data[seed], { symmetric: false }), m = ref.metafor[seed];
    assert.ok(f.logLik >= m.ll - 1e-6, `seed ${seed}: ${f.logLik} vs metafor ${m.ll}`);
    assert.ok(Math.abs(f.adjustedEstimate - m.mu) < 1e-4, `seed ${seed} mean`);
    assert.ok(Math.abs(f.selectionTest.statistic - m.LRT) < 5e-4, `seed ${seed} LRT`);
    assert.equal(f.selectionTest.df, 3);
    if (m.se) assert.ok(rel(f.fit.seModel.mu, m.se) < 1e-4, `seed ${seed} model SE`);
  }
});

test('P7: the likelihood-ratio statistic is not negative and its df is the number of cells beside the reference', () => {
  for (const r of ref.fits) {
    if (r.refused) continue;
    const f = run(ref.data[r.seed], { symmetric: r.sym });
    assert.ok(f.selectionTest.statistic >= 0);
    assert.equal(f.selectionTest.df, f.relativePublicationProbabilities.length - 1);
    assert.ok(f.selectionTest.p > 0 && f.selectionTest.p <= 1);
  }
});

test('P1: the unit of the data does not move the fit', () => {
  for (const sym of [true, false]) {
    const one = run(P, { symmetric: sym });
    for (const c of [1e-4, 1e-2, 10, 1e3, 1e6]) {
      const f = run({ y: P.y.map(x => x * c), se: P.se.map(x => x * c) }, { symmetric: sym });
      assert.ok(rel(f.adjustedEstimate / c, one.adjustedEstimate) < 1e-8, `c = ${c} mean`);
      assert.ok(rel(f.adjustedSE / c, one.adjustedSE) < 1e-6, `c = ${c} SE`);
      assert.ok(rel(f.tau / c, one.tau) < 1e-6, `c = ${c} tau`);
      assert.ok(Math.abs(f.selectionTest.statistic - one.selectionTest.statistic) < 1e-8, `c = ${c} LRT`);
      f.relativePublicationProbabilities.forEach((cell, i) =>
        assert.ok(Math.abs(cell.relativeWeight - one.relativePublicationProbabilities[i].relativeWeight) < 1e-6, `c = ${c} cell ${i}`));
      assert.equal(f.converged, true);
    }
  }
});

test('P2 and P6: row order does not matter; the symmetric model mirrors exactly', () => {
  const idx = P.y.map((_, i) => i).reverse();
  const s = run({ y: idx.map(i => P.y[i]), se: idx.map(i => P.se[i]) }, {});
  // the Newton iteration stops within about 1e-9 of the maximum, and summation order moves the last step
  assert.ok(Math.abs(s.adjustedEstimate - base.adjustedEstimate) < 1e-7 && Math.abs(s.adjustedSE - base.adjustedSE) < 1e-7);
  assert.ok(Math.abs(s.logLik - base.logLik) < 1e-12);
  const m = run({ y: P.y.map(x => -x), se: P.se }, {});
  const near = (x, y, what) => assert.ok(Math.abs(x - y) < 1e-8, `${what}: ${x} vs ${y}`);     // observed 5e-11
  near(m.adjustedEstimate, -base.adjustedEstimate, 'mean'); near(m.adjustedSE, base.adjustedSE, 'SE');
  near(m.adjustedCI[0], -base.adjustedCI[1], 'CI'); near(m.tau, base.tau, 'tau');
  near(m.selectionTest.p, base.selectionTest.p, 'LRT p');
  near(m.relativePublicationProbabilities[0].relativeWeight, base.relativePublicationProbabilities[0].relativeWeight, 'weight');
  assert.ok(Math.abs(m.logLik - base.logLik) < 1e-12);
});

test('P4: cutoffs', () => {
  const a = run(P, { cutoffs: [0.05, 0.10] }), b = run(P, { cutoffs: [0.10, 0.05] });
  assert.equal(b.adjustedEstimate, a.adjustedEstimate, 'unsorted cutoffs give the sorted fit');
  assert.equal(JSON.stringify(b.relativePublicationProbabilities), JSON.stringify(a.relativePublicationProbabilities));
  assert.equal(run(P, { cutoffs: [0.05, 0.05] }).adjustedEstimate, base.adjustedEstimate, 'a duplicated cutoff is one cutoff');
  for (const bad of [[0], [1], [1.5], [-0.05], [NaN], []]) {
    const r = run(P, { cutoffs: bad }); assert.equal(r.refused, true, JSON.stringify(bad)); assert.equal(r.adjustedEstimate, undefined);
  }
  const many = run(P, { cutoffs: [0.001, 0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.97, 0.98, 0.99, 0.995, 0.999] });
  assert.equal(many.refused, true); assert.match(many.message, /20 parameters; at least 21 studies/);
  // a study exactly on the cutoff is in the cell labelled "at or above"
  const zc = 1.959963984540054;
  assert.equal(AK.cellOf(zc, [zc], true), 1); assert.equal(AK.cellOf(-zc, [zc], true), 1);
  assert.equal(AK.cellOf(zc - 1e-12, [zc], true), 0);
  assert.match(base.relativePublicationProbabilities[1].label, /at or above 1\.96/);
});

test('P9: extreme inputs are refused with a reason or give finite output', () => {
  const ref3 = run({ y: [0.5, 0.1, 0.3], se: [0.1, 0.2, 0.1] }, {});
  assert.equal(ref3.refused, true); assert.match(ref3.message, /at least 4 studies/);
  assert.equal(run({ y: P.y, se: P.se.map((s, i) => (i === 2 ? 0 : s)) }, {}).refused, true);
  assert.match(run({ y: P.se.map(s => 3 * s), se: P.se }, {}).message, /Every study falls in the reference cell/);
  assert.match(run({ y: P.se.map(s => 0.5 * s), se: P.se }, {}).message, /No study falls in the reference cell/);
  const fin = r => assert.ok(!r.refused && [r.adjustedEstimate, r.adjustedSE, r.adjustedCI[0], r.adjustedCI[1], r.tau, r.selectionTest.p].every(Number.isFinite));
  fin(run({ y: P.y, se: P.se.map((s, i) => (i === 0 ? 1e-6 : s)) }, {}));
  fin(run({ y: P.y.map((x, i) => (i === 0 ? 50 : x)), se: P.se }, {}));
  fin(run({ y: P.se.map(() => 0.3), se: P.se }, {}));
});

test('P10: the CI level is honoured', () => {
  for (const lv of [0.9, 0.99]) {
    const f = run(P, { level: lv });
    assert.equal(f.adjustedEstimate, base.adjustedEstimate);
    const half = (f.adjustedCI[1] - f.adjustedCI[0]) / 2, zq = half / f.adjustedSE;
    assert.ok(Math.abs(zq - (lv === 0.9 ? 1.6448536269514722 : 2.5758293035489004)) < 1e-9, String(zq));
  }
});
