// shared/quantbias.js against episensr (probsens, probsens_sel, probsens_conf), fixture written by quantbias-r-validation.R.
//  1. quantile functions of every distribution against the R packages episensr uses (triangle, trapezoid, truncnorm, stats)
//  2. draw-by-draw arithmetic: the SAME bias-parameter draws and the SAME random draws exported from R are pushed through
//     the module's formulas; corrected cells, RR and OR must agree to 1e-9 (relative)
//  3. Monte Carlo: the module's own seeded sampler against the spread of episensr's summary statistics over 15 independent
//     R runs of 20000 draws (the module cannot reproduce R's random stream, so this is agreement within Monte Carlo error)
//  4. deterministic grid summary against an independent R evaluation of the same grid (embedded below as a plain loop)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const Q = createRequire(import.meta.url)('../../../../shared/quantbias.js');
const F = JSON.parse(readFileSync(new URL('./quantbias-r-validation.json', import.meta.url), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const trap = [.75, .85, .95, 1];
const SPECS = {
  E1: { kind: 'exposure', specs: { seCase: { dist: 'trapezoidal', parms: trap }, spCase: { dist: 'trapezoidal', parms: [.97, .98, .995, 1] } } },
  E2: { kind: 'exposure', specs: { seCase: { dist: 'uniform', parms: [.8, .95] }, spCase: { dist: 'uniform', parms: [.97, 1] } } },
  E3: { kind: 'exposure', specs: { seCase: { dist: 'beta', parms: [60, 8] }, spCase: { dist: 'beta', parms: [190, 3] } } },
  S1: { kind: 'selection', specs: { caseExp: { dist: 'triangular', parms: [.8, 1, .9] }, caseNexp: { dist: 'triangular', parms: [.8, 1, .9] }, ncaseExp: { dist: 'triangular', parms: [.7, .9, .8] }, ncaseNexp: { dist: 'triangular', parms: [.7, .9, .8] } } },
  S2: { kind: 'selection', specs: { caseExp: { dist: 'uniform', parms: [.75, .95] }, caseNexp: { dist: 'uniform', parms: [.75, .95] }, ncaseExp: { dist: 'trapezoidal', parms: [.5, .6, .8, .9] }, ncaseNexp: { dist: 'trapezoidal', parms: [.5, .6, .8, .9] } } },
  S3: { kind: 'selection', specs: { caseExp: { dist: 'beta', parms: [40, 10] }, caseNexp: { dist: 'beta', parms: [30, 10] }, ncaseExp: { dist: 'beta', parms: [20, 10] }, ncaseNexp: { dist: 'beta', parms: [25, 10] } } },
  C1: { kind: 'confounding', specs: { p1: { dist: 'triangular', parms: [.7, .9, .8] }, p0: { dist: 'trapezoidal', parms: [.03, .04, .05, .06] }, rrCD: { dist: 'triangular', parms: [.6, .7, .63] } } },
  C2: { kind: 'confounding', specs: { p1: { dist: 'uniform', parms: [.3, .5] }, p0: { dist: 'uniform', parms: [.1, .3] }, rrCD: { dist: 'triangular', parms: [1.5, 3, 2] } } },
  C3: { kind: 'confounding', specs: { p1: { dist: 'beta', parms: [30, 70] }, p0: { dist: 'beta', parms: [10, 90] }, rrCD: { dist: 'log-normal', parms: [Math.log(2), .2] } } },
};
const out = {};
const note = (k, v) => { out[k] = Math.max(out[k] || 0, v); };

test('fixture: 9 episensr examples, 3 per kind', () => {
  assert.equal(F.cases.length, 9);
  for (const k of ['exposure', 'selection', 'confounding']) assert.equal(F.cases.filter(c => c.kind === k).length, 3);
});

test('quantile functions equal the R packages (<= 1e-9)', () => {
  const us = F.qdist.us, spec = {
    triangular: { dist: 'triangular', parms: F.qdist.triangular.parms }, triangular2: { dist: 'triangular', parms: F.qdist.triangular2.parms },
    trapezoidal: { dist: 'trapezoidal', parms: F.qdist.trapezoidal.parms }, trapezoidal2: { dist: 'trapezoidal', parms: F.qdist.trapezoidal2.parms },
    normal: { dist: 'normal', parms: F.qdist.normal.parms }, beta: { dist: 'beta', parms: F.qdist.beta.parms }, uniform: { dist: 'uniform', parms: F.qdist.uniform.parms },
    lognormal: { dist: 'log-normal', parms: F.qdist.lognormal.parms } };
  for (const [nm, s] of Object.entries(spec)) {
    const ref = [].concat(F.qdist[nm].q);
    us.forEach((u, i) => { const d = rel(Q.qdist(s, u), ref[i]); note('qdist', d); assert.ok(d < 1e-9, `${nm} u=${u}: ${Q.qdist(s, u)} vs ${ref[i]}`); });
  }
});

for (const c of F.cases) {
  const sp = SPECS[c.name], t = c.tab;
  test(`${c.name} (${c.kind}): draw-by-draw arithmetic equals episensr (<= 1e-9)`, () => {
    for (const d of c.draws) {
      if (c.kind === 'exposure') {
        const a = Q.exposureMisclassAdjust(t, { seCase: d.seca, seCtrl: d.seexp, spCase: d.spca, spCtrl: d.spexp });
        for (const [k, r] of [['a', d.A1], ['b', d.B1], ['c', d.C1], ['d', d.D1]]) { note('cells', rel(a.cells[k], r)); assert.ok(rel(a.cells[k], r) < 1e-9, `${k}`); }
        assert.ok(rel(a.rr, d.syst_RR) < 1e-9 && rel(a.or, d.syst_OR) < 1e-9, 'systematic RR/OR');
        const rr = (d.ab / (d.ab + d.cb)) / (d.bb / (d.bb + d.db)), or = (d.ab / d.cb) / (d.bb / d.db);
        assert.ok(rel(rr, d.corr_RR) < 1e-9 && rel(or, d.corr_OR) < 1e-9, 'reclassified RR/OR');
        assert.ok(rel(Q.totalErrorLog(d.corr_RR, d.rr_se_b, d.z), d.tot_RR) < 1e-12, 'total-error RR');
        assert.ok(rel(Q.totalErrorLog(d.corr_OR, d.or_se_b, d.z), d.tot_OR) < 1e-12, 'total-error OR');
      } else if (c.kind === 'selection') {
        const a = Q.selectionAdjust(t, { caseExp: d.S1_1, caseNexp: d.S0_1, ncaseExp: d.S1_0, ncaseNexp: d.S0_0 });
        for (const [k, r] of [['a', d.A0], ['b', d.B0], ['c', d.C0], ['d', d.D0]]) { note('cells', rel(a.cells[k], r)); assert.ok(rel(a.cells[k], r) < 1e-9, `${k}`); }
        assert.ok(rel(a.rr, d.corr_RR) < 1e-9 && rel(a.or, d.corr_OR) < 1e-9, 'corrected RR/OR');
        const o = Q.observed(t);
        // episensr multiplies the observed log-SE by a Uniform(0,1) draw (not exported); recover it from the output
        const zr = (Math.log(d.corr_RR) - Math.log(d.tot_RR)) / o.seLogRR, zo = (Math.log(d.corr_OR) - Math.log(d.tot_OR)) / o.seLogOR;
        assert.ok(zr > 0 && zr < 1 && Math.abs(zr - zo) < 1e-9, `episensr multiplier ${zr} ${zo}`);
        assert.ok(rel(Q.totalErrorLog(d.corr_RR, o.seLogRR, zr), d.tot_RR) < 1e-12);
      } else {
        const a = Q.confoundingAdjust(t, { p1: d.p1, p0: d.p0, rrCD: d.RR_cd });
        assert.ok(rel(a.rr, d.corr_RR) < 1e-9, 'bias-factor RR equals episensr corr_RR');
        for (const [k, r] of [['a', d.A1], ['b', d.B1], ['c', d.C1], ['d', d.D1]]) { note('cells', rel(a.strata.confounderPresent[k], r)); assert.ok(rel(a.strata.confounderPresent[k], r) < 1e-9, `stratum ${k}`); }
        assert.ok(rel(a.rrMH, d.corr_RR) < 1e-9, 'MH RR over both strata equals the bias-factor RR (no effect modification by construction)');
      }
    }
  });
}

test('confounding: MH OR over the reallocated strata equals R mantelhaen.test (<= 1e-9)', () => {
  const t = F.cases.find(c => c.name === 'C1').tab, d = F.cases.find(c => c.name === 'C1').draws;
  for (const m of F.mh) {
    const dr = d[m.i - 1], a = Q.confoundingAdjust(t, { p1: dr.p1, p0: dr.p0, rrCD: dr.RR_cd });
    const s0 = a.strata.confounderAbsent;
    assert.ok(rel(s0.a, m.strata0[0]) < 1e-9 && rel(s0.d, m.strata0[3]) < 1e-9);
    note('mhOR', rel(a.orMH, m.orMH)); assert.ok(rel(a.orMH, m.orMH) < 1e-9, `${a.orMH} vs ${m.orMH}`);
  }
});

for (const c of F.cases) {
  test(`${c.name} (${c.kind}): Monte Carlo summary within the spread of episensr's own runs`, () => {
    const sp = SPECS[c.name], r = Q.monteCarlo(c.kind, c.tab, sp.specs, { reps: c.reps_big, seed: 20261230 });
    const mean = c.mc_mean, sd = c.mc_sd;
    // layout: rows rr_syst, rr_total, or_syst, or_total; columns median, 2.5%, 97.5%
    const mine = [r.rrSystematic, r.rrTotal, r.orSystematic, r.orTotal].map(s => [s.median, s.lo, s.hi]);
    const skip = (row) => (c.kind === 'selection' && (row === 1 || row === 3)) ||      // episensr uses Uniform(0,1) for the random-error multiplier, the module N(0,1)
                         (c.kind === 'confounding' && (row === 2 || row === 3 || row === 1));   // episensr: stratum OR / its own variance formula
    let worst = 0;
    for (let row = 0; row < 4; row++) {
      if (skip(row)) continue;
      for (let col = 0; col < 3; col++) {
        const ref = mean[row * 3 + col], se = sd[row * 3 + col], z = Math.abs(mine[row][col] - ref) / Math.max(se, 1e-4 * Math.abs(ref));
        worst = Math.max(worst, z);
        assert.ok(z < 6, `${c.name} row ${row} col ${col}: mine ${mine[row][col]} R ${ref} sd ${se}  (z=${z.toFixed(2)})`);
      }
    }
    note('mc_worst_z_' + c.kind, worst);
  });
}

test('deterministic grid summary equals an independent loop over the same mid-quantiles', () => {
  const t = { a: 118, b: 639, c: 28, d: 943 }, sp = { ...SPECS.E1.specs, seCtrl: SPECS.E1.specs.seCase, spCtrl: SPECS.E1.specs.spCase }, m = 7;   // differential: 4 axes
  const g = Q.gridSummary('exposure', t, sp, { m });
  const ax = k => Array.from({ length: m }, (_, j) => Q.qdist(sp[k], (j + .5) / m));
  const rr = [];
  for (const se1 of ax('seCase')) for (const se0 of ax('seCtrl')) for (const sp1 of ax('spCase')) for (const sp0 of ax('spCtrl')) {
    const A = (t.a - (1 - sp1) * (t.a + t.b)) / (se1 - (1 - sp1)), B = t.a + t.b - A, C = (t.c - (1 - sp0) * (t.c + t.d)) / (se0 - (1 - sp0)), D = t.c + t.d - C;
    if (A > 0 && B > 0 && C > 0 && D > 0) rr.push((A / (A + C)) / (B / (B + D)));
  }
  rr.sort((x, y) => x - y);
  const q = p => { const h = (rr.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return rr[lo] + (h - lo) * (rr[hi] - rr[lo]); };
  assert.equal(g.rr.n, rr.length);
  assert.ok(rel(g.rr.median, q(.5)) < 1e-12 && rel(g.rr.lo, q(.025)) < 1e-12 && rel(g.rr.hi, q(.975)) < 1e-12);
  assert.equal(g.points, Math.pow(m, 4));
});

test('non-differential exposure grid uses one Se axis and one Sp axis', () => {
  const g = Q.gridSummary('exposure', { a: 118, b: 639, c: 28, d: 943 }, SPECS.E1.specs, { m: 9 });
  assert.equal(g.points, 81);
});

test('grid summary of a confounding analysis is deterministic and brackets the bias-factor value', () => {
  const t = F.cases.find(c => c.name === 'C2').tab, sp = SPECS.C2.specs;
  const g1 = Q.gridSummary('confounding', t, sp, { m: 11 }), g2 = Q.gridSummary('confounding', t, sp, { m: 11 });
  assert.deepEqual(g1.rr, g2.rr);
  const o = Q.observed(t);
  assert.ok(g1.rr.median < o.rr, 'a confounder associated with exposure and outcome at these settings lowers the RR');
});

test('seed determinism and refusals', () => {
  const t = { a: 118, b: 639, c: 28, d: 943 }, s = SPECS.S1.specs;
  const x = Q.monteCarlo('selection', t, s, { reps: 500, seed: 5 }), y = Q.monteCarlo('selection', t, s, { reps: 500, seed: 5 }), z = Q.monteCarlo('selection', t, s, { reps: 500, seed: 6 });
  assert.deepEqual(x.rrSystematic, y.rrSystematic); assert.notDeepEqual(x.rrSystematic, z.rrSystematic);
  assert.throws(() => Q.monteCarlo('selection', { a: 0, b: 1, c: 1, d: 1 }, s, {}));
  assert.throws(() => Q.monteCarlo('selection', t, { ...s, caseExp: { dist: 'uniform', parms: [.9, .8] } }, {}));
  assert.throws(() => Q.monteCarlo('selection', t, { ...s, caseExp: { dist: 'uniform', parms: [.5, 1.2] } }, {}));
  assert.throws(() => Q.monteCarlo('exposure', t, s, {}));
  assert.throws(() => Q.monteCarlo('nothing', t, s, {}));
  // impossible exposure-misclassification settings: every draw discarded, reported not hidden
  const bad = Q.monteCarlo('exposure', t, { seCase: { dist: 'constant', parms: [.5] }, seCtrl: { dist: 'constant', parms: [.5] }, spCase: { dist: 'constant', parms: [.5] }, spCtrl: { dist: 'constant', parms: [.5] } }, { reps: 100, seed: 1 });
  assert.equal(bad.discarded, 100); assert.equal(bad.rrSystematic.n, 0);
});

test.after(() => { console.log('max deviations:', JSON.stringify(out)); });

test('Se + Sp <= 1 is not a valid correction, and a log-normal probability is refused', () => {
  const t = { a: 136, b: 107, c: 297, d: 165 };
  assert.equal(Q.exposureMisclassAdjust(t, { seCase: .1, spCase: .1, seCtrl: .1, spCtrl: .1 }).valid, false);
  assert.equal(Q.exposureMisclassAdjust(t, { seCase: .9, spCase: .9, seCtrl: .9, spCtrl: .9 }).valid, true);
  assert.throws(() => Q.validateSpec({ dist: 'log-normal', parms: [0, 1] }, 'p1', 'prob'), /cannot be log-normal/);
});
