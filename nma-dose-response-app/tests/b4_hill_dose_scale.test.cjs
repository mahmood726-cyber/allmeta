'use strict';
// [B4] Hill (sigmoid Emax) fit: the fit must not depend on the dose unit. fitHill() started its ED50 search at
// log10(max(0.2 * min positive dose, 0.001)), floored the ED50 random walk at 1e-4 and stepped Nelder-Mead by
// 0.1 * (|log ED50| + 1): absolute constants in dose units. With doses x1e-5 / x1e-8 every ED50 start sat above
// the largest dose, and on the "plateau" set the free-baseline fit stopped 120% above the x1 fit.
// R reference: tests/fixtures/b4-dose-response-hill-scale-reference.{R,json}
//   (R 4.6.0: multi-start optim over (log ED50, log h) with E0 / Emax profiled out, nls port where it converges).
// "noisy" and "plateau" have a step-function optimum (h -> infinity): the SSE infimum is well defined but ED50
// and h are not, so only their SSE is compared with R; "sigm" is identified and its parameters are compared too.
// Run: node --test nma-dose-response-app/tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
const REF = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'tests', 'fixtures', 'b4-dose-response-hill-scale-reference.json'), 'utf8'));
const IDENTIFIED = new Set(['sigm']);
const SCALES = [1, 1e-5, 1e-8];
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
let pagePromise = null;
const page = () => (pagePromise ||= loadPage(PAGE));
async function fit(set, s, fb) {
  const pg = await page();
  pg.ctx.seedNmaRng(42); // the page reseeds before every analysis (updateAnalysis)
  const api = pg.ctx.__p61;
  api.state.freeBaseline = fb;
  const S = REF.sets[set];
  return api.fitModel(S.dose.map((d, i) => ({ dose: d * s, value: S.effect[i], weight: S.weight[i] })), 'hill');
}

for (const set of Object.keys(REF.sets)) for (const fb of [false, true]) {
  const cases = REF.cases.filter(c => c.set === set && c.freeBaseline === fb);
  const rMin = Math.min(...cases.map(c => c.sse)); // the R minimum over its own three dose units
  for (const s of SCALES) {
    test(`Hill ${set} (${fb ? 'free baseline' : 'no baseline'}), doses x${s}: reaches the R minimum SSE`, async () => {
      const f = await fit(set, s, fb);
      assert.ok(f && Number.isFinite(f.sse), 'fit must exist');
      assert.ok(f.sse <= rMin * (1 + 1e-6), `SSE ${f.sse} vs R ${rMin} (+${((f.sse / rMin - 1) * 100).toPrecision(3)}%)`);
      // the reported SSE is the SSE of the reported curve (a falsely low SSE would pass the check above)
      const S = REF.sets[set];
      const api = (await page()).ctx.__p61;
      const sse = S.dose.reduce((a, d, i) => a + S.weight[i] * (S.effect[i] - api.predictModel({ ...f, model: 'hill' }, d * s)) ** 2, 0);
      assert.ok(rel(sse, f.sse) <= 1e-9, `SSE recomputed from the curve ${sse} vs reported ${f.sse}`);
      if (IDENTIFIED.has(set)) {
        const r = cases.find(c => c.s === 1);
        assert.ok(rel(f.ed50 / s, r.ed50) <= 1e-6, `ED50 / unit ${f.ed50 / s} vs R ${r.ed50}`);
        assert.ok(rel(f.hill, r.hill) <= 1e-6, `Hill ${f.hill} vs R ${r.hill}`);
        assert.ok(rel(f.emax, r.emax) <= 1e-6, `Emax ${f.emax} vs R ${r.emax}`);
        assert.ok(Math.abs(f.e0 - r.e0) <= 1e-6 * Math.abs(r.emax), `E0 ${f.e0} vs R ${r.e0}`);
      }
    });
  }
  test(`Hill ${set} (${fb ? 'free baseline' : 'no baseline'}): x1e-5 and x1e-8 give the same SSE and ED50 / unit as x1`, async () => {
    const one = await fit(set, 1, fb);
    for (const s of SCALES.slice(1)) {
      const far = await fit(set, s, fb);
      // 1e-7 / 1e-5: the rescaled data differ between units by rounding only, which the optimiser can amplify to
      // ~1e-9 (SSE) in a flat valley; the unit bug was 2e-6 to 1.2 (relative SSE) on these sets.
      assert.ok(rel(far.sse, one.sse) <= 1e-7, `x${s}: SSE ${far.sse} vs ${one.sse}`);
      if (IDENTIFIED.has(set)) {
        assert.ok(rel(far.ed50 / s, one.ed50) <= 1e-5, `x${s}: ED50 / unit ${far.ed50 / s} vs ${one.ed50}`);
        assert.ok(rel(far.hill, one.hill) <= 1e-5, `x${s}: Hill ${far.hill} vs ${one.hill}`);
      }
    }
  });
}

// Review of #828: the curve must not overflow in the ratio itself, nor the fit in its rescaled doses.
test('Hill curve: d^h / (ED50^h + d^h) at d = 1e-200, ED50 = 1e200, h = 0.001 (and reversed); h -> 0 gives 1/2', async () => {
  const api = (await page()).ctx.__p61;
  const direct = (d, e, h) => Math.pow(d, h) / (Math.pow(e, h) + Math.pow(d, h)); // finite powers here
  for (const [d, e] of [[1e-200, 1e200], [1e200, 1e-200], [3, 7]]) {
    const got = api.predictModel({ model: 'hill', e0: 0, emax: 1, ed50: e, hill: 0.001 }, d);
    assert.ok(Math.abs(got - direct(d, e, 0.001)) <= 1e-12, `d ${d}, ED50 ${e}: ${got} vs ${direct(d, e, 0.001)}`);
  }
  const half = api.predictModel({ model: 'hill', e0: 0, emax: 1, ed50: 1e200, hill: 1e-15 }, 1e-200);
  assert.ok(Math.abs(half - 0.5) <= 1e-9, `h -> 0: ${half}`);
});

for (const dose of [[1e-200, 1e-120, 1e-40, 1e40, 1e120, 1e200], [1, 1e60, 1e120, 1e180, 1e240, 1e308]]) test(`Hill fit over doses ${dose[0]} .. ${dose[5]}: finite parameters and a curve whose SSE is the reported SSE`, async () => {
  // second set (review of #828, Codex): every dose / min dose is finite, but 2 * max dose overflowed the search range
  const pg = await page();
  pg.ctx.seedNmaRng(42);
  const api = pg.ctx.__p61;
  api.state.freeBaseline = true;
  const y = [0.03, 0.12, 0.41, 0.77, 0.95, 1.01];
  const w = [30, 40, 50, 50, 40, 30];
  const f = api.fitModel(dose.map((d, i) => ({ dose: d, value: y[i], weight: w[i] })), 'hill');
  for (const k of ['e0', 'emax', 'ed50', 'hill', 'sse']) assert.ok(Number.isFinite(f[k]), `${k} = ${f[k]}`);
  const sse = dose.reduce((a, d, i) => a + w[i] * (y[i] - api.predictModel({ ...f, model: 'hill' }, d)) ** 2, 0);
  assert.ok(rel(sse, f.sse) <= 1e-9, `SSE recomputed ${sse} vs reported ${f.sse}`);
  // no worse than a flat line at the weighted mean (free baseline). These ranges are a numerical-safety check, not a
  // fit-quality one: over 300+ decades the search grid (h in [0.4, 5.5]) is coarse and the optimum is not pinned here.
  const sw = w.reduce((a, b) => a + b, 0);
  const my = y.reduce((a, v, i) => a + w[i] * v, 0) / sw;
  const flat = y.reduce((a, v, i) => a + w[i] * (v - my) ** 2, 0);
  assert.ok(f.sse <= flat * (1 + 1e-12), `SSE ${f.sse} above the flat-line SSE ${flat}`);
});

test('Hill fit over doses 1e-320 .. 1e308 (span beyond the double range) is refused, not returned with ED50 = NaN', async () => {
  // second re-review of #828 (Codex): the geometric-centre scale itself cannot hold this range
  const pg = await page();
  pg.ctx.seedNmaRng(42);
  const api = pg.ctx.__p61;
  api.state.freeBaseline = true;
  const dose = [1e-320, 1e-200, 1e-80, 1e40, 1e160, 1e308];
  const y = [0.03, 0.12, 0.41, 0.77, 0.95, 1.01];
  const f = api.fitModel(dose.map((d, i) => ({ dose: d, value: y[i], weight: 30 })), 'hill');
  assert.ok(f === null || ['e0', 'emax', 'ed50', 'hill', 'sse'].every(k => Number.isFinite(f[k])), `returned ${f && JSON.stringify({ ed50: f.ed50, hill: f.hill, sse: f.sse })}`);
});
