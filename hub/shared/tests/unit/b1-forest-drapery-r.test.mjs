// forest-plot drapery plot (forest-plot/drapery.js) against meta 8.3 drapery() and metagen().
// Fixture: forest-plot/validate/drapery-reference.json, written by drapery-reference.R (+ -build.mjs): 14 datasets x 5
// pooling settings; for each the curves that meta::drapery() itself computed (y.common, y.random, y.predict on its
// grid, for the z-value, p-value and surprisal plots, with and without study curves) and metagen's own intervals at
// the 99.9%, 99%, 95% and 90% levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
const P = require('../../../../forest-plot/pooling-options.js');
const D = require('../../../../forest-plot/drapery.js');
const fx = JSON.parse(read('forest-plot/validate/drapery-reference.json'));
const studies = (id) => fx.data[id].yi.map((y, i) => ({ label: 'S' + (i + 1), est: y, se: fx.data[id].se[i] }));
const ITER = new Set(['REML', 'ML', 'PM', 'EB']);
// Tolerances, fixed before comparing: |page - R| / max(1, |R|). Closed-form tau^2 (DL, SJ): 1e-9; iterative (REML, PM):
// 1e-6 (R stops its tau^2 iteration at a threshold; same rule as b1-forest-pooling-options). Curve values far in the
// tail are compared on the plotted scale, where R's own p-values carry about 1e-16 / p of relative rounding.
const tol = (c) => (ITER.has(c.method) ? 1e-6 : 1e-9);
const stats = {};
function near(a, b, t, what, field) {
  if (b === null || b === undefined) return;
  assert.ok(Number.isFinite(a), `${what}: page gives ${a}, R gives ${b}`);
  const d = Math.abs(a - b) / Math.max(1, Math.abs(b));
  const s = stats[field] || (stats[field] = { n: 0, max: 0, where: '' });
  s.n++; if (d > s.max) { s.max = d; s.where = what; }
  assert.ok(d <= t, `${what}: page ${a} vs R ${b} (diff ${d})`);
}

test('the fixture is the output of the committed R script', () => {
  const md5 = crypto.createHash('md5').update(read('forest-plot/validate/drapery-reference.R').replace(/\r\n/g, '\n')).digest('hex');
  assert.equal(fx.provenance.script_md5, md5);
  assert.equal(fx.errors.length, 0);
  assert.equal(fx.cases.length, 70);
  assert.equal(fx.provenance.meta, '8.3.0');
});

test('curves equal those meta::drapery() computes (normal curves, the default)', () => {
  for (const c of fx.cases) {
    const d = D.build(studies(c.id), { method: c.method, ci: c.ci, pi: c.pi, dist: 'normal' }), t = tol(c);
    const w = `${c.id} ${c.method} ${c.ci} ${c.pi}`;
    near(d.curves.common.est, c.TE_common, 1e-12, w + ' TE.common', 'pooled values');
    near(d.curves.common.se, c.seTE_common, 1e-12, w + ' seTE.common', 'pooled values');
    near(d.curves.random.est, c.TE_random, t, w + ' TE.random', 'pooled values');
    near(d.curves.random.se, c.seTE_random, t, w + ' seTE.random', 'pooled values');
    assert.equal(d.curves.random.df, null);
    assert.equal(d.curves.predict === null, c.seTE_predict === null, w + ' prediction range present');
    if (d.curves.predict) assert.equal(d.curves.predict.df, null);
    for (const cv of c.curves) {
      const L = D.layout(d, { type: cv.type, studies: cv.studies });
      const ww = `${w} ${cv.type} studies=${cv.studies}`;
      assert.deepEqual(L.ylim.map((v) => +v.toFixed(9)), cv.ylim.map((v) => +v.toFixed(9)), ww + ' ylim');
      if (cv.studies || cv.type !== 'zvalue') {
        near(L.xlim[0], cv.xlim[0], 1e-12, ww + ' xlim', 'x range'); near(L.xlim[1], cv.xlim[1], 1e-12, ww + ' xlim', 'x range');
      } else {
        // Without study curves drapery takes the outermost points of its own grid at which the curves are inside the
        // plot. The grid holds the exact end points of the common and random effects curves but not of the prediction
        // curve, so R's range can stop short of where that curve reaches the bottom; the page uses the exact end points.
        assert.ok(L.xlim[0] <= cv.xlim[0] + 1e-9 && L.xlim[1] >= cv.xlim[1] - 1e-9, ww + ' page range contains R range');
        if (!cv.predict) { near(L.xlim[0], cv.xlim[0], 1e-9, ww + ' xlim', 'x range (no studies, no prediction)'); near(L.xlim[1], cv.xlim[1], 1e-9, ww + ' xlim', 'x range (no studies, no prediction)'); }
        else { const c0 = Math.min(d.curves.common.est - 3.2905267314919255 * d.curves.common.se, d.curves.predict.est - 3.2905267314919255 * d.curves.predict.se); near(L.xlim[0], c0, 1e-12, ww + ' exact end', 'x range (exact end points)'); }
      }
      cv.x.forEach((x, i) => {
        // Beyond 1000 bits the p-value is a subnormal double (below 1e-301) and neither side has digits left; the
        // plot ends at 12 bits.
        if (cv.type === 'surprisal' && [cv.common[i], cv.random[i], cv.predict ? cv.predict[i] : 0].some((v) => v === null || v > 1000)) return;
        // drapery reaches the z-value as qnorm(p / 2): beyond |z| = 37 that p is subnormal and R's own number is off in
        // the 6th digit (the page computes -|estimate - x| / se directly). Those points are checked against R's
        // estimate and SE instead; they lie far below the plot, which ends at z = -3.29.
        if (cv.type === 'zvalue' && [cv.common[i], cv.random[i], cv.predict ? cv.predict[i] : 0].some((v) => v === null || v < -37)) {
          near(D.value(d.curves.common, x, cv.type), -Math.abs(c.TE_common - x) / c.seTE_common, 1e-9, ww + ' common @' + x, 'curve zvalue beyond |z| = 37 (from R estimate and SE)');
          near(D.value(d.curves.random, x, cv.type), -Math.abs(c.TE_random - x) / c.seTE_random, t * 100, ww + ' random @' + x, 'curve zvalue beyond |z| = 37 (from R estimate and SE)');
          return;
        }
        near(D.value(d.curves.common, x, cv.type), cv.common[i], 1e-9, ww + ' common @' + x, 'curve ' + cv.type);
        near(D.value(d.curves.random, x, cv.type), cv.random[i], t * 100, ww + ' random @' + x, 'curve ' + cv.type);
        if (cv.predict) near(D.value(d.curves.predict, x, cv.type), cv.predict[i], t * 100, ww + ' predict @' + x, 'curve ' + cv.type);
      });
      if (cv.type !== 'surprisal') L.alphas.forEach((a, i) => near(cv.type === 'pvalue' ? a : D.qnorm(a / 2), cv.y_alpha[i], 1e-9, ww + ' level line', 'level lines'));
    }
  }
});

test('intervals read from the curves: common effect at every level equals metagen; classic random effects too', () => {
  for (const c of fx.cases) {
    const d = D.build(studies(c.id), { method: c.method, ci: c.ci, pi: c.pi, dist: 'normal' }), t = tol(c), iv = c.intervals;
    iv.alpha.forEach((a, i) => {
      const w = `${c.id} ${c.method} ${c.ci} level ${1 - a}`;
      const co = D.interval(d.curves.common, a);
      near(co.lo, iv.common_lo[i], 1e-9, w + ' common', 'common interval'); near(co.hi, iv.common_hi[i], 1e-9, w + ' common', 'common interval');
      if (c.ci === 'classic') {
        const ra = D.interval(d.curves.random, a);
        near(ra.lo, iv.random_lo[i], t, w + ' random', 'random interval (classic)'); near(ra.hi, iv.random_hi[i], t, w + ' random', 'random interval (classic)');
      }
      // The prediction curve of drapery is scaled to the 95% prediction interval: it meets it at alpha = 0.05.
      if (d.curves.predict && Math.abs(a - 0.05) < 1e-12) {
        const pr = D.interval(d.curves.predict, a);
        near(pr.lo, iv.predict_lo[i], t, w + ' predict', 'prediction interval at 95% (normal curve)'); near(pr.hi, iv.predict_hi[i], t, w + ' predict', 'prediction interval at 95% (normal curve)');
      }
    });
  }
});

test('"reported" curves give the Hartung-Knapp and prediction intervals of metagen at every level; drapery\'s normal curves do not', () => {
  let hk = 0, differs = 0, pdiff = 0;
  for (const c of fx.cases) {
    const st = studies(c.id), t = tol(c), iv = c.intervals;
    const d = D.build(st, { method: c.method, ci: c.ci, pi: c.pi, dist: 'reported' }), n = D.build(st, { method: c.method, ci: c.ci, pi: c.pi, dist: 'normal' });
    const isT = c.df_random !== null;
    assert.equal(d.curves.random.df, isT ? c.df_random : null, c.id + ' df of the random effects curve');
    if (d.curves.predict) assert.equal(d.curves.predict.df, c.df_predict);
    iv.alpha.forEach((a, i) => {
      const w = `${c.id} ${c.method} ${c.ci} ${c.pi} level ${1 - a}`;
      const ra = D.interval(d.curves.random, a);
      near(ra.lo, iv.random_lo[i], t, w + ' random', 'random interval (reported curves)'); near(ra.hi, iv.random_hi[i], t, w + ' random', 'random interval (reported curves)');
      if (d.curves.predict) {
        const pr = D.interval(d.curves.predict, a);
        near(pr.lo, iv.predict_lo[i], t, w + ' predict', 'prediction interval (reported curves)'); near(pr.hi, iv.predict_hi[i], t, w + ' predict', 'prediction interval (reported curves)');
        if (Math.abs(a - 0.05) > 1e-12 && Math.abs(D.interval(n.curves.predict, a).lo - iv.predict_lo[i]) > 1e-6 * Math.max(1, Math.abs(iv.predict_lo[i]))) pdiff++;
      }
      if (isT) { hk++; if (Math.abs(D.interval(n.curves.random, a).lo - iv.random_lo[i]) > 1e-6 * Math.max(1, Math.abs(iv.random_lo[i]))) differs++; }
    });
    // The curve itself: p at the null value is metagen's p-value of the random effects estimate.
    near(D.pval(d.curves.random, 0), c.pval_random, t * 100, c.id + ' p at null', 'p-value at the null (reported curves)');
    near(D.pval(d.curves.common, 0), c.pval_common, 1e-9, c.id + ' p at null', 'p-value at the null (common)');
  }
  assert.ok(hk > 0 && differs === hk, `normal curves miss every Hartung-Knapp interval (${differs} of ${hk})`);
  assert.ok(pdiff > 0, 'normal prediction curves miss the prediction interval away from 95%');
  console.log(`# Hartung-Knapp intervals at 4 levels: ${hk}; missed by drapery's normal curve: ${differs}; prediction intervals off 95% missed: ${pdiff}`);
});

test('refusals, exports and the drawing', () => {
  const st = studies('bcg');
  assert.throws(() => D.build(st, { dist: 'x' }), /Unknown curve distribution/);
  assert.throws(() => D.layout(D.build(st, {}), { type: 'cvalue' }), /Unknown drapery type/);
  assert.throws(() => D.build(st.slice(0, 1), {}), /at least 2/);
  const d = D.build(st, { method: 'REML', ci: 'HK', pi: 'V', dist: 'reported' }), L = D.layout(d, { type: 'pvalue', nullValue: 0 });
  const svg = D.svg(d, L, { exp: true });
  assert.equal((svg.match(/class="fdr-study"/g) || []).length, 13);
  assert.match(svg, /class="fdr-common"/); assert.match(svg, /class="fdr-random"/); assert.match(svg, /class="fdr-predict"/); assert.match(svg, /class="fdr-null"/);
  assert.ok(!/NaN|Infinity|undefined/.test(svg), 'no broken numbers in the drawing');
  const z = D.svg(d, D.layout(d, { type: 'zvalue', studies: false }), {});
  assert.equal((z.match(/class="fdr-study"/g) || []).length, 0);
  assert.ok(!/NaN|Infinity|undefined/.test(z));
  const s = D.svg(d, D.layout(d, { type: 'surprisal' }), {});
  assert.ok(!/NaN|Infinity|undefined/.test(s));
  const csv = D.csv(d, L);
  assert.match(csv, /"interval","Random effects model"/); assert.match(csv, /"points","S1","1"/);
  const r = D.rCode(st, { method: 'REML', ci: 'HK', pi: 'V', dist: 'reported', type: 'pvalue' });
  assert.match(r, /drapery\(m, type = "pvalue", labels = "id"\)/); assert.match(r, /method.random.ci = "HK"/); assert.match(r, /from the t distribution/);
  assert.match(D.rCode(st, { pi: 'none', studies: false }), /type = "zvalue", study.results = FALSE, prediction = FALSE/);
  // A label with markup stays text.
  const x = D.build([{ label: '<img src=x onerror=1>', est: 0.1, se: 0.2 }, { label: 'b', est: 0.3, se: 0.1 }], {});
  assert.ok(!D.svg(x, D.layout(x, {}), { title: '<b>' }).includes('<img'));
});

test.after(() => { for (const [k, s] of Object.entries(stats)) console.log(`# ${k}: n = ${s.n}, max diff = ${s.max.toExponential(2)} (${s.where})`); });
