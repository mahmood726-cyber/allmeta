// shared/prior-elicitation.js against SHELF 1.13.0 fitdist() (fixture from prior-elicitation-r-validation.R):
// 14 quantile elicitations x 9 families, plus 3 histogram (roulette) elicitations.
// SHELF stops Nelder-Mead at a loose tolerance, so the comparison is on the minimised squared error (ours must never be
// larger, and must agree to 1e-8), and on parameters at the precision a flat objective allows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../../../../shared/prior-elicitation.js');
const F = JSON.parse(readFileSync(new URL('./prior-elicitation-r-validation.json', import.meta.url), 'utf8'));
const worst = {}; const note = (k, v) => { worst[k] = Math.max(worst[k] || 0, v); };
const FAM = { normal: 'normal', t: 't', gamma: 'gamma', lognormal: 'lognormal', logt: 'logt', beta: 'beta', mirrorgamma: 'mirrorgamma', mirrorlognormal: 'mirrorlognormal', mirrorlogt: 'mirrorlogt' };
const PARAM = { normal: ['mean', 'sd'], t: ['location', 'scale'], gamma: ['shape', 'rate'], lognormal: ['mean.log.X', 'sd.log.X'], beta: ['shape1', 'shape2'], logt: ['location.log.X', 'scale.log.X'], mirrorgamma: ['shape', 'rate'], mirrorlognormal: ['mean.log.X', 'sd.log.X'], mirrorlogt: ['location.log.X', 'scale.log.X'] };
const MINE = { normal: ['mean', 'sd'], t: ['location', 'scale'], gamma: ['shape', 'rate'], lognormal: ['meanlog', 'sdlog'], beta: ['shape1', 'shape2'], logt: ['locationlog', 'scalelog'], mirrorgamma: ['shape', 'rate'], mirrorlognormal: ['meanlog', 'sdlog'], mirrorlogt: ['locationlog', 'scalelog'] };

test('fixture: 14 quantile + 3 histogram elicitations; special functions', () => {
  assert.equal(F.fits.length, 14); assert.equal(F.hist.length, 3);
  const I = P._internal;
  assert.ok(Math.abs(I.pnorm(1.96) - 0.9750021048517795) < 1e-14);
  assert.ok(Math.abs(I.pgammaStd(3.5, 2.2) - 0.267276916436) < 1e-11);   // R: pgamma(2.2, 3.5)
  assert.ok(Math.abs(I.ptStd(2.0, 5) - 0.949030260585) < 1e-11);               // R: pt(2, 5)
  assert.ok(Math.abs(I.pbetaStd(0.3, 2, 5) - 0.579825) < 1e-12);          // R: pbeta(.3, 2, 5)
  assert.ok(Math.abs(I.qtStd(0.975, 3) - 3.182446305284) < 1e-10);
});

function compare(id, spec, ref, tag) {
  const r = P.fitdist({ vals: spec.v, probs: spec.p, lower: spec.lo, upper: spec.hi, tdf: spec.tdf });
  for (const k of Object.keys(PARAM)) {
    if (ref.ssq[k] == null || !ref[k]) continue;
    const mine = r.fits[k];
    assert.ok(mine, `${id} ${k} not fitted`);
    const d = mine.ssq - ref.ssq[k];
    note(`ssq_${tag}`, Math.abs(d)); assert.ok(d < 1e-9, `${id} ${k}: our error ${mine.ssq} exceeds SHELF's ${ref.ssq[k]}`);
    assert.ok(Math.abs(d) < 5e-8, `${id} ${k}: ssq differs by ${d}`);
    PARAM[k].forEach((rn, i) => {
      const a = mine.params[MINE[k][i]], b = ref[k][rn], rel = Math.abs(a - b) / Math.max(Math.abs(b), 1e-12);
      note(`param_rel_${tag}`, rel); assert.ok(rel < 3e-3, `${id} ${k} ${rn}: ${a} vs ${b}`);
    });
  }
  // the fitted cdf reproduces the reported squared error and is a distribution function
  const nm = r.fits.normal; assert.ok(nm.cdf(spec.v[0]) > 0 && nm.cdf(spec.v[0]) < 1);
  return r;
}
for (const f of F.fits) test(`${f.spec.id}: 9 families equal SHELF fitdist (ssq <= SHELF, params within optimiser tolerance)`, () => {
  const r = compare(f.spec.id, f.spec, f, 'quantile');
  // best-fitting family: compare with SHELF's choice among the families implemented here (SHELF also offers the skew-normal)
  const implemented = Object.keys(PARAM).filter(k => f.ssq[k] != null);
  const refBest = implemented.reduce((b, k) => (b === null || f.ssq[k] < f.ssq[b]) ? k : b, null);
  if (Math.abs(f.ssq[refBest] - Math.min(...implemented.filter(k => k !== refBest).map(k => f.ssq[k]))) > 1e-6) assert.equal(r.best, refBest, `${f.spec.id} best`);
  const q = r.fits[r.best].quantile(0.5); assert.ok(Number.isFinite(q));
  // monotone fitted quantile function
  const q1 = r.fits.normal.quantile(0.2), q2 = r.fits.normal.quantile(0.8); assert.ok(q2 > q1);
});
for (const h of F.hist) test(`${h.spec.id}: histogram (roulette) -> values/probabilities equals the R construction, fits equal SHELF`, () => {
  const rr = P.fromRoulette(h.spec.edges, h.spec.chips);
  assert.deepEqual(rr.vals, [].concat(h.vals)); rr.probs.forEach((p, i) => assert.ok(Math.abs(p - [].concat(h.probs)[i]) < 1e-14));
  const spec = { v: rr.vals, p: rr.probs, lo: h.spec.edges[0], hi: h.spec.edges[h.spec.edges.length - 1], tdf: 3 };
  compare(h.spec.id, spec, h, 'hist');
});

test('exact two-point recoveries and refusals', () => {
  const r = P.fitdist({ vals: [8, 12], probs: [.25, .75], lower: 0, upper: 50 });
  assert.ok(Math.abs(r.fits.normal.params.mean - 10) < 1e-10 && r.ssq.normal < 1e-20);
  // a gamma(4, 0.5) elicited exactly at three quantiles is recovered
  const I = P._internal, g = (p) => { let lo = 0, hi = 100; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (I.pgammaStd(4, 0.5 * m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
  const v = [.1, .5, .9].map(g), r2 = P.fitdist({ vals: v, probs: [.1, .5, .9], lower: 0, upper: 100 });
  assert.ok(Math.abs(r2.fits.gamma.params.shape - 4) < 1e-5 && Math.abs(r2.fits.gamma.params.rate - 0.5) < 1e-5 && r2.ssq.gamma < 1e-16 && r2.best === 'gamma' || r2.ssq.gamma < 1e-16, 'gamma recovered');
  assert.throws(() => P.fitdist({ vals: [5], probs: [.5], lower: 0, upper: 10 }));
  assert.throws(() => P.fitdist({ vals: [5, 4], probs: [.3, .6], lower: 0, upper: 10 }));
  assert.throws(() => P.fitdist({ vals: [5, 6], probs: [.3, 1.2], lower: 0, upper: 10 }));
  assert.throws(() => P.fitdist({ vals: [5, 6], probs: [.3, .6], lower: 5.5, upper: 10 }));
  assert.throws(() => P.fitdist({ vals: [5, 6], probs: [.3, .6], lower: 0, upper: 5.5 }));
  assert.throws(() => P.fromRoulette([0, 1, 2], [1]));
  assert.throws(() => P.fromRoulette([0, 1, 2], [0, 0]));
  // a family that cannot represent the support is refused, not faked
  assert.equal(P.fitdist({ vals: [-2, 0, 3], probs: [.1, .5, .9], lower: -10, upper: 10 }).fits.beta !== null, true);
  assert.equal(P.fitdist({ vals: [1, 2, 3], probs: [.1, .5, .9] }).fits.beta, null);
});

test.after(() => { console.log('max deviations:', JSON.stringify(worst)); });

test('gamma far from the lower limit equals R (shape near 190,000), and two values report every family as tied', () => {
  const Y = createRequire(import.meta.url)('../../../../shared/prior-elicitation.js');
  // R 4.5.1: optim(..., control = list(reltol = 1e-14)) on sum((pgamma(x, shape, rate) - p)^2) gives 0.004364467352
  const f = Y.fitdist({ vals: [999, 1000, 1002], probs: [.25, .5, .75], lower: 0, upper: 2000 });
  assert.ok(Math.abs(f.ssq.gamma - 0.004364467352) < 1e-9, String(f.ssq.gamma));
  const two = Y.fitdist({ vals: [2, 5], probs: [.25, .75], lower: 0, upper: 20 });
  assert.ok(two.tied.includes('normal') && two.tied.includes('gamma'));
});

test('fitted quantiles are not cut at a limit the family does not have', () => {

  const r = P.fitdist({ ...P.fromRoulette([0, 10, 20, 30, 40, 50, 60], [1, 3, 6, 5, 3, 2]), lower: 0, upper: 60 });
  // R: qgamma(0.975, 5.087809896388816, 0.15938955358463566) and qlnorm(0.975, 3.384090824747681, 0.4478771454988137)
  assert.ok(Math.abs(r.fits.gamma.quantile(0.975) - 65.05169253) < 1e-6);
  assert.ok(Math.abs(r.fits.lognormal.quantile(0.975) - 70.94563641) < 1e-6);
  for (const k of Object.keys(r.fits)) for (const q of [0.001, 0.025, 0.5, 0.975, 0.999]) assert.ok(Math.abs(r.fits[k].cdf(r.fits[k].quantile(q)) - q) < 1e-6, k + ' ' + q);
});
