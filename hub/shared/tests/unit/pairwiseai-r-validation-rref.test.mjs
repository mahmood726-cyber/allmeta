// Pairwiseai (TruthCert-PairwisePro) vs R metafor for the rows of Pairwiseai/METAFOR_COMPARISON.md marked "Match":
//   pairwiseai-r-validation-rref.R -> .json  (metafor rma / escalc / rma.mh / rma.peto; data generated in the script)
//   - tau2 estimators DL REML ML PM HS HSk SJ HE EB, RE pooled estimate (SE, z CI, p), Knapp-Hartung (truncated at 1)
//   - effect sizes OR RR RD SMD MD PLO per study, incl. zero cells (add 1/2 to all cells when any cell is zero)
//   - Mantel-Haenszel OR/RR/RD and Peto, estimate and SE
// The engine under test is the one the hub serves (Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html) and its
// source Pairwiseai/app.js. The pages load shared/upper-tail.js, ma-core.js, heterogeneity-ci.js, stats-qt.js first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const R = JSON.parse(readFileSync(new URL('./pairwiseai-r-validation-rref.json', import.meta.url), 'utf8'));
const noop = () => {};
const el = () => ({ textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, checked: false, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], appendChild: noop, setAttribute: noop, getAttribute: () => null });
function load(file) {
  const sb = { console: { log: noop, warn: noop, info: noop, error: noop, debug: noop }, Math, Number, Array, Object, JSON, Date, Error, TypeError, RangeError, Infinity, NaN, isNaN, isFinite, parseInt, parseFloat, Map, Set, WeakMap, Promise, Symbol, Float64Array, Uint32Array, Uint8Array,
    setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop,
    document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: el, body: el(), head: el(), documentElement: el(), addEventListener: noop, readyState: 'loading' },
    navigator: { userAgent: 'Node.js', clipboard: {} }, location: { hash: '', search: '', href: '' }, history: { pushState: noop, replaceState: noop }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, sessionStorage: { getItem: () => null, setItem: noop },
    addEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, getComputedStyle: () => ({ getPropertyValue: () => '' }), Blob: function () {}, URL: { createObjectURL: () => '' }, URLSearchParams, Intl, TextEncoder, TextDecoder, MutationObserver: function () { return { observe: noop, disconnect: noop }; } };
  sb.window = sb; sb.self = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js', 'stats-qt.js']) vm.runInContext(readFileSync(new URL('shared/' + f, root), 'utf8'), ctx, { filename: f });
  let src = readFileSync(new URL(file, root), 'utf8');
  if (file.endsWith('.html')) {
    const s = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(x => x.includes('function estimateTau2_REML('));
    assert.equal(s.length, 1); src = s[0];
  }
  vm.runInContext(src, ctx, { filename: file });
  return n => vm.runInContext(n, ctx);
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

for (const file of ['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'Pairwiseai/app.js']) {
  const g = load(file);
  const label = file.replace('Pairwiseai/', '').replace('TruthCert-PairwisePro-v1.0-', '');

  test(`${label}: reference is metafor 4.8, 40 + 30 + 12 generated sets`, () => {
    assert.match(R._reference, /metafor 4\.8/);
    assert.deepEqual([R.tau.length, R.binary.length, R.other.length], [40, 30, 12]);
  });

  test(`${label}: tau2 estimators, RE pooled estimate, SE, CI, p and Knapp-Hartung equal rma for every estimator and set`, () => {
    let n = 0;
    for (const s of R.tau) for (const f of s.fits) {
      if (f.failed) continue;
      const t = g('estimateTau2')(s.yi, s.vi, f.method).tau2, id = `${s.id} ${f.method}`;
      if (f.method === 'PM') {
        // metafor stops its PM root search early (its Q at the returned tau2 is off by up to 1e-4); the page solves Q(tau2) = k - 1
        const w = s.vi.map(v => 1 / (v + t)), W = w.reduce((a, b) => a + b, 0), b = w.reduce((a, x, i) => a + x * s.yi[i], 0) / W;
        const Q = w.reduce((a, x, i) => a + x * (s.yi[i] - b) ** 2, 0);
        assert.ok(t === 0 || Math.abs(Q - (s.k - 1)) < 1e-6, `${id}: page tau2 ${t} does not solve the PM equation (Q - (k-1) = ${Q - (s.k - 1)})`);
        assert.ok(Math.abs(t - f.tau2) < 1e-3, `${id}: tau2 ${t} vs R ${f.tau2}`);
      } else assert.ok(rel(t, f.tau2) < 1e-6, `${id}: tau2 ${t} vs R ${f.tau2}`);
      const p = g('calculatePooledEstimate')(s.yi, s.vi, f.tau2), h = g('calculateHKSJ')(s.yi, s.vi, f.mu, f.tau2);
      const ck = (nm, a, b, tol) => { assert.ok(rel(a, b) < tol, `${id} ${nm}: page ${a} vs R ${b}`); n++; };
      ck('mu', p.theta, f.mu, 1e-9); ck('se', p.se, f.se, 1e-9); ck('ci lo', p.ci_lower, f.lo, 1e-7); ck('ci hi', p.ci_upper, f.hi, 1e-7); ck('p', p.p_value, f.p, 1e-6);
      ck('hksj se', h.se_hksj, f.hk_se, 1e-9); ck('hksj lo', h.ci_lower, f.hk_lo, 1e-7); ck('hksj hi', h.ci_upper, f.hk_hi, 1e-7); ck('hksj p', h.p_value, f.hk_p, 1e-6);
    }
    assert.ok(n > 2500, 'numbers compared: ' + n);
  });

  test(`${label}: log OR, log RR and RD per study (zero cells: 1/2 added to all cells) equal escalc`, () => {
    const fn = { OR: 'calculateLogOR', RR: 'calculateLogRR', RD: 'calculateRD' };
    for (const s of R.binary) for (const m of ['OR', 'RR', 'RD']) for (let i = 0; i < s.k; i++) {
      const e = g(fn[m])(s.a[i], s.n1[i] - s.a[i], s.c[i], s.n0[i] - s.c[i]);
      assert.ok(rel(e.yi, s.effects[m].yi[i]) < 1e-9 && rel(e.vi, s.effects[m].vi[i]) < 1e-9, `${s.id} ${m} study ${i + 1}: page ${e.yi}/${e.vi} vs R ${s.effects[m].yi[i]}/${s.effects[m].vi[i]}`);
    }
  });

  test(`${label}: SMD (exact Hedges J), MD and logit proportion per study equal escalc`, () => {
    for (const s of R.other) for (let i = 0; i < s.k; i++) {
      const a = g('calculateSMD')(s.m1[i], s.sd1[i], s.n1[i], s.m0[i], s.sd0[i], s.n0[i]), b = g('calculateMD')(s.m1[i], s.sd1[i], s.n1[i], s.m0[i], s.sd0[i], s.n0[i]), c = g('calculateLogitProportion')(s.x[i], s.n1[i]);
      assert.ok(rel(a.yi, s.smd.yi[i]) < 1e-8 && rel(a.vi, s.smd.vi[i]) < 1e-8, `${s.id} SMD ${i}: ${a.yi} vs ${s.smd.yi[i]}`);
      assert.ok(rel(b.yi, s.md.yi[i]) < 1e-9 && rel(b.vi, s.md.vi[i]) < 1e-9, `${s.id} MD ${i}`);
      assert.ok(rel(c.yi, s.plo.yi[i]) < 1e-9 && rel(c.vi, s.plo.vi[i]) < 1e-9, `${s.id} PLO ${i}`);
    }
  });

  test(`${label}: Mantel-Haenszel OR/RR/RD and Peto OR (estimate and SE) equal rma.mh / rma.peto for all 30 sets`, () => {
    for (const s of R.binary) {
      const st = s.a.map((a, i) => ({ a, b: s.n1[i] - a, c: s.c[i], d: s.n0[i] - s.c[i], n1: s.n1[i], n2: s.n0[i] }));
      for (const m of ['OR', 'RR', 'RD']) {
        const r = g('mantelHaenszel')(st, m), ref = s.mh[m]; if (!ref) continue;
        const est = m === 'RD' ? r.estimate : r.logEstimate;
        assert.ok(rel(est, ref.b) < 1e-9, `${s.id} MH ${m} estimate ${est} vs ${ref.b}`);
        assert.ok(rel(r.se, ref.se) < 1e-9, `${s.id} MH ${m} se ${r.se} vs ${ref.se}`);
      }
      if (s.peto) { const r = g('petoMethod')(st); assert.ok(rel(r.logEstimate, s.peto.b) < 1e-9 && rel(r.se, s.peto.se) < 1e-9, `${s.id} Peto`); }
    }
  });
}
