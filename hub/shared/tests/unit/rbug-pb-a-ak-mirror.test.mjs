// HTA publication-bias panel, Andrews-Kasy model with the publication probability depending on the sign
// of z ("asymmetric"): mirroring the data (effect -> -effect) must mirror the result.
//
// Fault class: direction / left-side path (found while checking the page against fault classes seen in
// publication-bias R packages, where the "left" path of several functions errors or flips a sign).
// shared/andrews-kasy.js always took the LAST cell (the largest z) as the reference cell and refused the
// fit when no study fell in it. So data whose significant results are all negative (a protective
// treatment on the log scale) were refused with "use a lower cutoff", while the same data with the sign
// of every effect changed were fitted. A lower cutoff cannot help: the cells are split at z = 0.
//
// Reference: exact mathematics. The asymmetric model with cutoffs -c, 0, c is closed under z -> -z, so the
// maximum-likelihood mean must change sign, tau must stay, and the relative publication probabilities must
// be the same numbers in the reverse order of cells. The positive-side fit itself is checked against an
// independent likelihood and metafor::selmodel(type = "stepfun") in andrews-kasy-r-validation.test.mjs.
//
// Data: 16 simulated studies, true mean -0.25 (seed 45 of the audit's generator), values below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const AK = require(path.join(here, '../../../../shared/andrews-kasy.js'));
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));

const X = [0.052, -0.782, -0.333, -0.409, -0.308, 0.201, -0.635, -0.34, -0.383, -0.102, -0.951, -0.24, -0.437, 0.092, 0.063, -0.038];
const S = [0.067, 0.445, 0.34, 0.158, 0.061, 0.345, 0.121, 0.476, 0.244, 0.056, 0.341, 0.455, 0.248, 0.449, 0.212, 0.173];
const neg = X.map(x => -x);
const cut = AK.cutoffsFromP([0.05], false);          // [-1.96, 0, 1.96]
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('the positive-side data are fitted (as before)', () => {
  const p = AK.fit(neg, S, { cutoffs: cut, symmetric: false });
  assert.equal(p.refused, false);
  assert.equal(p.cells[3].reference, true);
});

test('the mirrored (negative-side) data are fitted, not refused', () => {
  const m = AK.fit(X, S, { cutoffs: cut, symmetric: false });
  assert.equal(m.refused, false, m.reason);
});

test('every result mirrors exactly', () => {
  const p = AK.fit(neg, S, { cutoffs: cut, symmetric: false });
  const m = AK.fit(X, S, { cutoffs: cut, symmetric: false });
  close(m.mu, -p.mu, 1e-9, 'mean');
  close(m.tau, p.tau, 1e-9, 'tau');
  close(m.se.mu, p.se.mu, 1e-9, 'robust SE of the mean');
  close(m.ci[0], -p.ci[1], 1e-9, 'CI lower'); close(m.ci[1], -p.ci[0], 1e-9, 'CI upper');
  close(m.logLik, p.logLik, 1e-9, 'log-likelihood');
  close(m.lrt.statistic, p.lrt.statistic, 1e-9, 'LRT'); assert.equal(m.lrt.df, p.lrt.df);
  close(m.unadjusted.mu, -p.unadjusted.mu, 1e-9, 'unadjusted mean');
  const K = cut.length;
  for (let c = 0; c <= K; c++) {
    const a = m.cells[c], b = p.cells[K - c];
    assert.equal(a.studies, b.studies, 'studies in cell ' + c);
    close(a.beta, b.beta, 1e-8, 'relative probability of cell ' + c);
    assert.equal(a.reference, b.reference); assert.equal(a.boundary, b.boundary);
    if (Number.isFinite(b.se)) close(a.se, b.se, 1e-8, 'SE of cell ' + c);
    // the cell limits are those of the data as entered
    assert.equal(a.lower, c === 0 ? -Infinity : cut[c - 1]); assert.equal(a.upper, c === K ? Infinity : cut[c]);
  }
  assert.equal(m.cells[0].reference, true, 'the reference is the most significant NEGATIVE cell');
  assert.equal(m.referenceCell, 0); assert.equal(p.referenceCell, K);
  assert.deepEqual(m.vcovOrder, ['mu', 'tau', 'beta3', 'beta2']);
  assert.deepEqual(m.boundary, ['beta4']);
  for (const key of ['vcov', 'vcovModel']) {
    m[key].forEach((row, i) => row.forEach((v, j) => {
      const sign = (i === 0) !== (j === 0) ? -1 : 1;
      close(v, sign * p[key][i][j], 1e-10, `${key}[${i}][${j}]`);
    }));
  }
});

test('the HTA engine reports it, with the reference cell named', () => {
  const pb = new F.AdvancedPublicationBias();
  const r = pb.andrewsKasy(X.map((x, i) => ({ effect: x, se: S[i] })), { symmetric: false });
  assert.equal(r.refused, false, r.message);
  assert.equal(r.relativePublicationProbabilities[0].reference, true);
  assert.equal(r.referenceIsLowestCell, true);
});

test('still refused when neither end cell holds a study, and symmetric fits are untouched', () => {
  const mid = AK.fit([0.05, -0.04, 0.1, -0.12, 0.02, 0.08, -0.06], [0.1, 0.1, 0.2, 0.2, 0.15, 0.1, 0.12], { cutoffs: cut, symmetric: false });
  assert.equal(mid.refused, true);
  const s1 = AK.fit(X, S, { symmetric: true }), s2 = AK.fit(neg, S, { symmetric: true });
  assert.equal(s1.refused, false); close(s1.mu, -s2.mu, 1e-12, 'symmetric mean');
  assert.equal(s1.referenceCell, 1);
});

test('custom cutoffs reflect with the data, and cutoff ties keep their original cells', () => {
  const custom = [-2, -0.3, 1.5];
  const m = AK.fit(X, S, { cutoffs: custom, symmetric: false, level: 0.9 });
  const p = AK.fit(neg, S, { cutoffs: custom.slice().reverse().map(c => -c), symmetric: false, level: 0.9 });
  assert.equal(m.refused, false); assert.equal(p.refused, false);
  close(m.mu, -p.mu, 1e-10, 'custom mean');
  close(m.ci[0], -p.ci[1], 1e-10, 'custom 90% CI');
  assert.deepEqual(m.cutoffs, custom);
  const ties = X.slice(); ties[0] = -2 * S[0]; ties[5] = 0;
  const r = AK.fit(ties, S, { cutoffs: [-2, 0, 2], symmetric: false });
  assert.equal(r.refused, false, r.reason);
  const counts = [0, 0, 0, 0];
  ties.forEach((x, i) => counts[AK.cellOf(x / S[i], [-2, 0, 2], false)]++);
  assert.deepEqual(r.cells.map(c => c.studies), counts);
});

test('a refused mirrored fit reports counts in the original cell order', () => {
  const r = AK.fit(Array(8).fill(-3), Array(8).fill(1), { cutoffs: cut, symmetric: false });
  assert.equal(r.refused, true);
  assert.deepEqual(r.counts, [8, 0, 0, 0]);
});

test('newly displayed negative-side numbers agree with independent R 4.6.0', () => {
  const ref = JSON.parse(readFileSync(path.join(here, '../../../../HTA/validation/andrews-kasy-negative-reference.json'), 'utf8'));
  assert.deepEqual(ref.x, X); assert.deepEqual(ref.s, S);
  const r = AK.fit(X, S, { cutoffs: cut, symmetric: false });
  const values = { mu: [r.mu], tau: [r.tau], beta: r.beta, ci: r.ci,
    se: [r.se.mu, r.se.tau, ...r.se.beta.slice(1, 3)],
    seModel: [r.seModel.mu, r.seModel.tau, ...r.seModel.beta.slice(1, 3)],
    logLik: [r.logLik], lrt: [r.lrt.statistic], lrtP: [r.lrt.p],
    unadjusted: [r.unadjusted.mu, r.unadjusted.tau] };
  for (const [key, vals] of Object.entries(values)) {
    vals.forEach((v, i) => close(v, ref[key][i], 2e-6, `${key}[${i}] vs R`));
  }
});

test('the page renders the negative reference and R-checked estimate, then clears the note for positive data', async () => {
  const nodes = Object.fromEntries(Object.entries({ 'pb-method': 'andrews-kasy', 'pb-cutoffs': '0.05',
    'pb-ak-shape': 'asymmetric', 'pb-detailed-results': '' }).map(([id, value]) => [id, { value, innerHTML: '' }]));
  const context = vm.createContext({ module: { exports: {} },
    document: { addEventListener() {}, getElementById: id => nodes[id] } });
  vm.runInContext(readFileSync(path.join(here, '../../../../HTA/src/ui/advancedUI.js'), 'utf8'), context);
  const ui = Object.create(context.module.exports.AdvancedFeaturesUI.prototype);
  const toasts = [], text = {};
  ui.app = { showToast: (...args) => toasts.push(args) };
  ui.advancedPbEngine = new F.AdvancedPublicationBias();
  ui.setText = (id, value) => { text[id] = value; };
  ui.escapeHTML = value => String(value);
  ui.renderPBSensitivityChart = () => {};
  for (const effects of [X, neg]) {
    ui.getMADataFromInputs = () => effects.map((yi, i) => ({ yi, sei: S[i] }));
    await ui.runAdvancedPubBias();
    assert.equal(toasts.at(-1)[1], 'success', JSON.stringify(toasts));
    const html = nodes['pb-detailed-results'].innerHTML;
    assert.equal(html.includes('most significant negative cell'), effects === X);
    assert.match(html, /1 \(reference\)/);
    assert.ok(html.includes(effects === X ? '-0.3683' : '0.3683'));
    assert.equal(text['pb-adjusted'], effects === X ? '-0.368' : '0.368');
  }
});
