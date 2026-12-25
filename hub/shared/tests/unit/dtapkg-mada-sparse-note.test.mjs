// DTA package audit register (24 Dec 2026), mada rows M27 and M28 (methodology):
//   M27 reitsma() fits a normal-normal model on continuity-corrected logits, not the binomial-normal model; biased
//       with sparse data or accuracies near 1.
//   M28 the default correction.control = "all" adds 0.5 to every study as soon as one study has a zero cell.
// dta-sroc fits the same model with the same default on purpose (it reproduces mada). The numbers stay; the test asks
// the page to say so when the data are sparse and to point to the bivariate binomial model page (dta-glmm).
// Evidence for the bias: a simulation written here with known true sensitivity and specificity.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadDtaSroc } from './helpers/dta-sroc-app.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');   // normal-normal model on logits (dta-sroc, hsroc, HTA)
const G = require('../../../../shared/dta-glmm.js');        // binomial-normal model (dta-glmm)

function mulberry32(seed) { let s = seed >>> 0; return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

test('M27/M28 evidence: true sensitivity 0.95 and specificity 0.98, 10 studies of 30 diseased and 60 non-diseased: the corrected-logit model pools 0.92 and 0.96, the binomial model 0.95 and 0.98', () => {
  const u = mulberry32(1), norm = () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
  const binom = (n, p) => { let x = 0; for (let i = 0; i < n; i++) if (u() < p) x++; return x; };
  const expit = (x) => 1 / (1 + Math.exp(-x)), R = 40;
  let ns = 0, np = 0, gs = 0, gp = 0, zeroSets = 0;
  for (let r = 0; r < R; r++) {
    const rows = [];
    for (let i = 0; i < 10; i++) { const tp = binom(30, expit(Math.log(0.95 / 0.05) + 0.5 * norm())), tn = binom(60, expit(Math.log(0.98 / 0.02) + 0.5 * norm())); rows.push({ tp, fn: 30 - tp, tn, fp: 60 - tn }); }
    if (rows.some((s) => !s.tp || !s.fn || !s.fp || !s.tn)) zeroSets++;
    const f = B.fit(rows), g = G.fit(rows, {});          // dta-sroc defaults (REML, 0.5 to every study) and dta-glmm defaults
    ns += f.sens / R; np += f.spec / R; gs += g.sens.estimate / R; gp += g.spec.estimate / R;
  }
  assert.equal(zeroSets, R, 'every simulated meta-analysis has a zero cell, so every study gets 0.5 added');
  // the study-level logits are symmetric about the true logit, so the pooled value should sit at 0.95 and 0.98
  assert.ok(Math.abs(gs - 0.95) < 0.01 && Math.abs(gp - 0.98) < 0.005, `binomial model: sensitivity ${gs.toFixed(3)}, specificity ${gp.toFixed(3)}`);
  assert.ok(ns < 0.93 && ns > 0.90 && np < 0.97 && np > 0.955, `corrected-logit model: sensitivity ${ns.toFixed(3)}, specificity ${np.toFixed(3)} (towards 0.5)`);
});

const row = (l, tp, fp, fn, tn) => [l, tp, fp, fn, tn].join(', ');
// 6 studies; A has a zero cell (FN), B and C have a cell below 5 (FP 2, FN 3): 3 sparse studies, 1 with a zero cell
const SPARSE = [row('A', 30, 3, 0, 57), row('B', 28, 2, 2, 58), row('C', 27, 6, 3, 54), row('D', 25, 5, 5, 55), row('E', 55, 9, 5, 111), row('F', 52, 12, 8, 108)].join('\n');
const AMPLE = [row('A', 80, 40, 20, 160), row('B', 95, 5, 5, 95), row('C', 60, 30, 40, 170), row('D', 88, 12, 12, 88), row('E', 70, 50, 30, 150), row('F', 92, 8, 8, 192)].join('\n');

test('M27/M28 on dta-sroc: with sparse data the page says the model is an approximation and names the binomial-model page', () => {
  const app = loadDtaSroc({ data: SPARSE }), note = app.notes();
  assert.ok(app.fit() && app.fit().k === 6);
  assert.match(note, /3 studies have a cell count below 5 \(1 with a zero cell\)/);
  assert.match(note, /normal approximation/); assert.match(note, /bivariate binomial model/);
  assert.match(app.get('warn-banner').innerHTML, /<a href="\.\.\/dta-glmm\/">/);
  // the existing statement of the correction rule stays
  assert.match(note, /1 study has a zero cell, so 0\.5 was added to every cell of every study \(mada's default rule\)/);
  // and reaches the exported results
  const r = app.results();
  assert.ok(r.warnings.some((w) => /bivariate binomial model/.test(w)), JSON.stringify(r.warnings));
  assert.deepEqual(r.sparse_data, { studies_with_cell_below_5: 3, studies_with_zero_cell: 1 });
});

test('M27/M28 on dta-sroc: the note also appears when the fit is refused (zero cell, no correction), and not for ample data', () => {
  const none = loadDtaSroc({ data: SPARSE, cc: 'none' });
  assert.equal(none.fit(), null);
  assert.match(none.notes(), /bivariate binomial model/); assert.match(none.get('warn-banner').innerHTML, /<a href="\.\.\/dta-glmm\/">/);
  const ok = loadDtaSroc({ data: AMPLE });
  assert.doesNotMatch(ok.notes(), /bivariate binomial model|cell count below 5/);
  assert.doesNotMatch(ok.get('warn-banner').innerHTML, /dta-glmm/);
  assert.equal(ok.results().sparse_data, null);
  // the page's built-in example (smallest cell 6) gets no note either
  assert.doesNotMatch(loadDtaSroc().notes(), /bivariate binomial model/);
});

test('M27/M28: no pooled number changes', () => {
  const f = loadDtaSroc({ data: SPARSE }).fit(), g = B.fit(SPARSE.split('\n').map((l) => { const a = l.split(', '); return { tp: +a[1], fp: +a[2], fn: +a[3], tn: +a[4] }; }));
  assert.equal(f.sens, g.sens); assert.equal(f.spec, g.spec); assert.equal(f.AIC, g.AIC);
});
