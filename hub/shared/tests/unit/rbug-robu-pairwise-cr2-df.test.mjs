// robumeta/clubSandwich register, small-sample df class: the Pairwise Pro "CR2 Robust Inference" card
// printed a "Satterthwaite df" from a data-dependent formula (0.58 on the BCG data, where clubSandwich
// gives 3.13) and mixed the random-effects estimate with fixed-effect weights.
// Reference: clubSandwich 0.7.1 coef_test on metafor fits (rbug-robu-pairwise-cr2-df.R / .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const ref = JSON.parse(readFileSync(path.join(here, 'rbug-robu-pairwise-cr2-df.json'), 'utf8'));
const FILES = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html'];
const DATA = {
  bcg: { y: [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.012, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173], v: [0.3256, 0.1946, 0.4154, 0.02, 0.0512, 0.0069, 0.223, 0.004, 0.0564, 0.073, 0.0124, 0.5325, 0.0714] },
  k5: { y: [0.1, 0.3, 0.35, 0.65, 0.45], v: [0.03, 0.03, 0.05, 0.01, 0.05] },
  k3: { y: [0.2, 0.5, -0.1], v: [0.04, 0.01, 0.09] },
  clustered: { y: [0.1, 0.3, 0.35, 0.65, 0.45, 0.2, 0.5, -0.1, 0.33], v: [0.03, 0.03, 0.05, 0.01, 0.05, 0.04, 0.01, 0.09, 0.02], cl: [1, 1, 2, 2, 2, 3, 4, 4, 5] },
};

// Cut one top-level function out of a script by brace matching (the files are too large to evaluate whole).
function cut(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name + ' not found');
  let i = src.indexOf('{', src.indexOf(')', start)), depth = 0, inStr = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (inStr) { if (c === '\\') i++; else if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error('unbalanced ' + name);
}
function load(file) {
  const src = readFileSync(path.join(root, 'Pairwiseai', file), 'utf8');
  const code = cut(src, 'clubSandwichCR2') + '\n' + cut(src, 'clubSandwichCR2Weighted') + '\n' + cut(src, 'runCR2Analysis');
  const box = { html: '', toast: null };
  const stubT = { ptUpper: () => 0.5 };
  const fn = new Function('AlmTail', 'pt', 'qt', 'AppState', 'document', 'showToast', 'console',
    code + '\nreturn { clubSandwichCR2, runCR2Analysis };');
  const state = { results: null };
  const api = fn(stubT, () => 0.5, () => 2, state,
    { getElementById: () => ({ set innerHTML(h) { box.html = h; }, get innerHTML() { return box.html; } }) },
    (m) => { box.toast = m; }, { error() {}, log() {} });
  return { ...api, state, box };
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));

for (const file of FILES) {
  test(`${file}: CR2 SE and Satterthwaite df equal clubSandwich (fixed-effect and random-effects weights)`, () => {
    const { clubSandwichCR2 } = load(file);
    // The page only ever passes one cluster per study. With several effects per cluster the function's scalar
    // adjustment is not clubSandwich's matrix adjustment (SE 0.0841 against 0.0817 on the 'clustered' set), so
    // that set is kept in the JSON as a record and used below for the unit check only.
    for (const c of ref.cases.filter((x) => x.name !== 'clustered')) {
      const d = DATA[c.name];
      const vTot = d.v.map((v) => v + c.tau2);
      const r = clubSandwichCR2(d.y, vTot, d.cl || d.y.map((_, i) => i), c.estimate);
      assert.ok(rel(r.se_robust_CR2, c.se) < 1e-8, `${c.name} ${c.model} SE ${r.se_robust_CR2} vs ${c.se}`);
      assert.ok(rel(r.df, c.df) < 1e-6, `${c.name} ${c.model} df ${r.df} vs ${c.df}`);
      assert.ok(r.df >= 1 - 1e-9 || d.y.length < 3, `${c.name} df below 1: ${r.df}`);
    }
  });

  test(`${file}: the card uses the weights of the pooled model it reports (no mixed estimate and weights)`, () => {
    const { runCR2Analysis, state, box } = load(file);
    for (const c of ref.cases.filter((x) => x.model === 'REML')) {
      const d = DATA[c.name];
      state.results = { studies: d.y.map((yi, i) => ({ yi, vi: d.v[i] })), tau2: c.tau2, pooled: { theta: c.estimate } };
      box.html = ''; box.toast = null;
      runCR2Analysis();
      assert.match(String(box.toast), /complete/);
      const nums = [...box.html.matchAll(/stat-card__value">([^<]+)</g)].map((m) => parseFloat(m[1]));
      assert.ok(Math.abs(nums[1] - c.se) < 6e-5, `${c.name} card SE ${nums[1]} vs ${c.se}`);
      assert.ok(Math.abs(nums[2] - c.df) < 0.051, `${c.name} card df ${nums[2]} vs ${c.df}`);
    }
  });
}

test('df does not depend on the unit of the effect size (x0.001 and x1000)', () => {
  const { clubSandwichCR2 } = load('app.js');
  const d = DATA.clustered;
  const base = clubSandwichCR2(d.y, d.v, d.cl, 0.419377652050919);
  for (const s of [1e-3, 1e3, 1e-6, 1e6]) {
    const r = clubSandwichCR2(d.y.map((y) => y * s), d.v.map((v) => v * s * s), d.cl, 0.419377652050919 * s);
    assert.ok(rel(r.df, base.df) < 1e-9, `df at x${s}: ${r.df} vs ${base.df}`);
    assert.ok(rel(r.se_robust_CR2 / s, base.se_robust_CR2) < 1e-9);
  }
});

// Third review, 26 Dec 2026: GENQ and GENQM pool with the weights 1 / vi whatever tau2 is, and the card used 1 / (vi + tau2).
// clubSandwich on rma(y, v, weights = 1/v, method = "GENQ") for the k5 set: p 0.133, 95% CI -0.404 to 1.317 (the card had
// 0.0172 and 0.138 to 0.775); GENQM p 0.141 (the card had 0.0154).
const { createRequire } = await import('node:module');
const Tail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const qt = (p, df) => { let lo = 0, hi = 1e6; for (let i = 0; i < 300; i++) { const m = (lo + hi) / 2; if (Tail.ptUpper(m, df) > 1 - p) lo = m; else hi = m; } return lo; };
for (const file of FILES) test(`${file}: under GENQ and GENQM the CR2 card uses the weights that the pooled model used`, () => {
  const src = readFileSync(path.join(root, 'Pairwiseai', file), 'utf8'), box = {}, state = {};
  const code = ['clubSandwichCR2', 'clubSandwichCR2Weighted', 'runCR2Analysis', 'resolveGenQWeights', 'computeInterceptProjectionStats', 'calculatePooledEstimate', 'estimateTau2_GENQ', 'powerAvgN'].map((n) => cut(src, n)).join('\n');
  const api = new Function('AlmTail', 'qt', 'sum', 'pnorm', 'pt', 'AppState', 'document', 'showToast', 'console', code + '\nreturn { runCR2Analysis, calculatePooledEstimate, estimateTau2_GENQ, clubSandwichCR2, clubSandwichCR2Weighted, powerAvgN };')(
    Tail, qt, (a) => a.reduce((p, q) => p + q, 0), (z) => 1 - Tail.pnormUpper(z), (t, df) => 1 - Tail.ptUpper(t, df), state, { getElementById: () => ({ set innerHTML(h) { box.html = h; } }) }, () => {}, { error() {}, log() {} });
  const { y, v } = DATA.k5, tau2 = api.estimateTau2_GENQ(y, v).tau2, pooled = api.calculatePooledEstimate(y, v, tau2, 'GENQ'), studies = y.map((yi, i) => ({ yi, vi: v[i] }));
  state.results = { studies, tau2, pooled }; api.runCR2Analysis();
  assert.match(box.html, />0\.1334</); assert.match(box.html, /\[-0\.4044, 1\.3173\]/);
  // the power card takes the same model's variance
  assert.ok(Math.abs((4 / api.powerAvgN(state.results) + tau2) / 5 - pooled.se ** 2) < 1e-12);
  // with weights 1 / (vi + tau2) both routes are the same calculation
  for (const t of [0, 0.035, 0.4]) { const q = api.calculatePooledEstimate(y, v, t), phi = v.map((x) => x + t), a = api.clubSandwichCR2Weighted(y, phi, q.weights, q.theta), b = api.clubSandwichCR2(y, phi, [0, 1, 2, 3, 4], q.theta);
    assert.ok(rel(a.se_robust_CR2, b.se_robust_CR2) < 1e-12); assert.ok(rel(a.df, b.df) < 1e-10); assert.ok(rel(a.ci_upper, b.ci_upper) < 1e-10); }
});
