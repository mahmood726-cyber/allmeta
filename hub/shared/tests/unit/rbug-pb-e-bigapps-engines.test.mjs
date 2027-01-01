// Lane E (big apps): publication-bias engines inside Pairwise Pro (Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html, the
// inline engine), Truthcert1 (app.min.js), HTA (src/engine/metaMethods.js; the basic "Publication bias" panel),
// IPD-Meta-Pro (ipd-meta-pro.html) and the shared integrity panel (shared/integrity-panel-v1.js with shared/egger.js).
// Pinning tests: these engines do not show the specific faults below on the tested inputs.
//
// Fault classes, with the R package fault each mirrors (register of weightr 2.0.2, puniform 0.2.8, PublicationBias 2.4.0):
//   P1  unit invariance: effects x c, standard errors x c (weightr stops or changes its answer with the unit)
//   P2  row order
//   P6  direction: mirrored effects give mirrored results (puniform side = "left", PublicationBias favor_positive)
//   P3  rows without a usable number (weightr keeps p-values of dropped rows)
//   P9  extreme inputs: clear refusal, no NaN
//   P13 an "adjusted" number that is not from a fitted model: the HTA and IPD-Meta-Pro step-function routines that are
//       not selection-model likelihoods cannot be reached from a page
// References: exact mathematics (a change of unit or of sign must leave test statistics and p-values unchanged), and for
// Egger's test the stored R values of Pairwiseai/tests/bias_metafor521.json (R 4.6.0, metafor 5.2.1,
// summary(lm(z ~ precision)); generator Pairwiseai/tests/bias_reference.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);

// 14 studies, fixed (written out so that the test does not depend on a generator)
const Y = [0.0749, 0.1478, 0.1494, 0.4629, 0.2121, 0.2442, 0.0205, 0.1392, 0.3467, -0.047, 0.2725, 0.6536, -0.1309, 0.3981];
const V = [0.043414, 0.053428, 0.006924, 0.036326, 0.033049, 0.011371, 0.030561, 0.009403, 0.032885, 0.080063, 0.017686, 0.118009, 0.075972, 0.051636];
const SE = V.map(Math.sqrt);
const SCALES = [1e-4, 1e-2, 10, 1e3];
const ORDER = [5, 2, 9, 0, 13, 1, 7, 3, 12, 4, 11, 6, 10, 8];

// ---- Pairwise Pro and Truthcert1: the engine each page loads, with the shared scripts the page loads before it
function pairwiseEngine(file) {
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : stub()), apply: () => stub(), construct: () => stub(), set: () => true });
  const quiet = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const ctx = { console: quiet, Math, Number, Array, Object, JSON, Error, Map, Set, WeakMap, Date, String, Boolean, RegExp, Symbol, Promise, isFinite, isNaN, parseFloat, parseInt,
    Float64Array, Uint32Array, Int32Array, Uint8Array, Infinity, NaN, TypeError, RangeError, URLSearchParams, Intl, TextEncoder, TextDecoder,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, document: stub(), navigator: { userAgent: 'node' },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    history: { pushState() {}, replaceState() {} }, location: { search: '', hash: '', href: '' }, performance: { now: () => 0 }, URL: { createObjectURL: () => '' }, Blob: function () {},
    fetch: () => Promise.reject(new Error('no network')) };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.matchMedia = () => ({ matches: false, addEventListener() {} });
  vm.createContext(ctx);
  let src = rd(file);
  const shared = ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js'];
  if (file.endsWith('.html')) for (const m of src.matchAll(/<script src="\.\.\/shared\/([a-z0-9-]+\.js)"><\/script>/g)) if (!shared.includes(m[1])) shared.push(m[1]);
  for (const f of shared) vm.runInContext(rd('shared/' + f), ctx, { filename: f });
  if (file.endsWith('.html')) {
    const s = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((t) => t.includes('function estimateTau2_REML('));
    assert.equal(s.length, 1, 'one engine script in ' + file);
    src = s[0];
  }
  try { vm.runInContext(src, ctx, { filename: path.basename(file) }); } catch (e) { /* start-up code needs a real page; the functions are defined before it */ }
  return ctx;
}
const PAIRWISE = [['Pairwise Pro bundle', 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html'], ['Truthcert1', 'Truthcert1/app.min.js']];
// each quantity: [function of (y, v), which outputs scale with the unit (1) or not (0), how each mirrors (-1 sign change, 1 same, 's' = lower limit, upper next)]
const PW = (P) => ({
  egger: [(y, v) => { const r = P.eggersTest(y, v.map(Math.sqrt), null, 'continuous'); return [r.intercept, r.se, r.t_statistic, r.p_value]; }, [0, 0, 0, 0], [-1, 1, -1, 1]],
  petPeese: [(y, v) => { const r = P.petPeese(y, v); return [r.pet.intercept, r.pet.se, r.pet.p_value, r.peese.intercept, r.peese.se, r.peese.p_value, r.recommended.estimate, r.recommended.ci_lower, r.recommended.ci_upper]; },
    [1, 1, 0, 1, 1, 0, 1, 1, 1], [-1, 1, 1, -1, 1, 1, -1, 's', null]],
  begg: [(y, v) => { const r = P.beggTest(y, v.map(Math.sqrt)); return [r.tau, r.z, r.p]; }, [0, 0, 0], [-1, -1, 1]],
  failsafeN: [(y, v) => { const r = P.failsafeN(y, v); return [r.rosenthal, r.orwin]; }, [0, 0], [1, 1]],
  excessSignificance: [(y, v) => { const r = P.testExcessSignificance(y, v); return [r.observed, r.expected, r.chi2, r.pvalue]; }, [0, 0, 0, 0], [1, 1, 1, 1]],
  henmiCopas: [(y, v) => { const r = P.henmiCopasAdjustment(y, v); return [r.adjusted.theta, r.adjusted.ci_lower, r.adjusted.ci_upper]; }, [1, 1, 1], [-1, 's', null]],
});

for (const [name, file] of PAIRWISE) {
  const P = pairwiseEngine(file);
  test(`${name}: Egger's test equals R on dat.bcg and dat.hackshaw1998 (stored metafor 5.2.1 values)`, () => {
    const ref = JSON.parse(rd('Pairwiseai/tests/bias_metafor521.json'));
    for (const nm of ['bcg', 'hack']) {
      const r = P.eggersTest(ref[nm].yi, ref[nm].vi.map(Math.sqrt), null, 'continuous');
      assert.ok(rel(r.intercept, ref[nm].egger.intercept) < 1e-10 && rel(r.se, ref[nm].egger.se) < 1e-10 && rel(r.p_value, ref[nm].egger.p) < 1e-8, nm);
    }
  });
  test(`${name}, P1 and P6: Egger, PET-PEESE, Begg, fail-safe N, excess significance and Henmi-Copas do not depend on the unit and mirror with the data`, () => {
    for (const [q, [fn, scales, mirror]] of Object.entries(PW(P))) {
      const a = fn(Y, V);
      a.forEach((x) => assert.ok(Number.isFinite(x), `${q}: finite`));
      for (const c of SCALES) {
        const b = fn(Y.map((y) => y * c), V.map((v) => v * c * c));
        a.forEach((x, i) => assert.ok(rel(x, scales[i] ? b[i] / c : b[i]) < 1e-9, `${q} output ${i} at c = ${c}: ${x} against ${b[i]}`));   // observed below 2e-14
      }
      const m = fn(Y.map((y) => -y), V);
      a.forEach((x, i) => {
        if (mirror[i] === null) return;
        if (mirror[i] === 's') { assert.ok(rel(m[i], -a[i + 1]) < 1e-12 && rel(m[i + 1], -x) < 1e-12, `${q} limits swap`); return; }
        assert.ok(rel(m[i], mirror[i] * x) < 1e-12, `${q} output ${i} mirrored: ${x} against ${m[i]}`);
      });
      const s = fn(ORDER.map((i) => Y[i]), ORDER.map((i) => V[i]));   // P2
      a.forEach((x, i) => assert.ok(rel(x, s[i]) < 1e-9, `${q} output ${i} after reordering the rows`));
    }
  });
}

// ---- HTA basic publication-bias panel: Egger and Begg of src/engine/metaMethods.js
test('HTA Egger and Begg (metaMethods.js): unit, row order, mirror; refusals for k = 2 and equal standard errors', () => {
  globalThis.AlmTail = require(path.join(root, 'shared/upper-tail.js'));
  const { MetaAnalysisMethods } = require(path.join(root, 'HTA/src/engine/metaMethods.js'));
  const E = new MetaAnalysisMethods({});
  const st = (y, se) => y.map((e, i) => ({ effect: e, se: se[i], label: 'S' + i }));
  const eg = E.eggerTest(st(Y, SE)), bg = E.beggTest(st(Y, SE));
  for (const c of [1e-6, ...SCALES, 1e6]) {
    const e2 = E.eggerTest(st(Y.map((y) => y * c), SE.map((s) => s * c))), b2 = E.beggTest(st(Y.map((y) => y * c), SE.map((s) => s * c)));
    assert.ok(rel(e2.intercept, eg.intercept) < 1e-9 && rel(e2.se, eg.se) < 1e-9 && rel(e2.pValue, eg.pValue) < 1e-9, 'Egger at c = ' + c);
    assert.ok(rel(b2.tau, bg.tau) < 1e-12 && rel(b2.pValue, bg.pValue) < 1e-12, 'Begg at c = ' + c);
  }
  const em = E.eggerTest(st(Y.map((y) => -y), SE)), bm = E.beggTest(st(Y.map((y) => -y), SE));
  assert.ok(rel(em.intercept, -eg.intercept) < 1e-12 && rel(em.pValue, eg.pValue) < 1e-12 && rel(bm.tau, -bg.tau) < 1e-12 && rel(bm.pValue, bg.pValue) < 1e-12);
  const es = E.eggerTest(st(ORDER.map((i) => Y[i]), ORDER.map((i) => SE[i]))), bs = E.beggTest(st(ORDER.map((i) => Y[i]), ORDER.map((i) => SE[i])));
  assert.ok(rel(es.intercept, eg.intercept) < 1e-10 && rel(es.pValue, eg.pValue) < 1e-10 && rel(bs.tau, bg.tau) < 1e-12 && rel(bs.pValue, bg.pValue) < 1e-12);
  // the same Egger test as Pairwise Pro's on these data (both are lm(z ~ precision))
  assert.ok(rel(eg.intercept, 0.3091077541204128) < 1e-12 && rel(eg.pValue, 0.6171337413503735) < 1e-10);
  assert.match(E.eggerTest(st([0.1, 0.2], [0.1, 0.2])).error, /at least 3 studies/);
  assert.match(E.eggerTest(st([0.1, 0.2, 0.3], [0.1, 0.1, 0.1])).error, /all standard errors are equal/);
  assert.match(E.beggTest(st([0.1, 0.2, 0.3], [0.1, 0.1, 0.1])).error, /tied/);
  assert.match(E.eggerTest(st([0.1, NaN, 0.3], [0.1, 0.2, 0.3])).error, /positive se/);
  assert.match(E.eggerTest(st([0.1, 0.2, 0.3], [0.1, 0, 0.3])).error, /positive se/);
});

test('P13: the HTA step-function routine (weights from counts, not a likelihood) is refused by the page; IPD-Meta-Pro\'s returns "Not computed"', () => {
  // HTA: the basic panel refuses the "selection" choice before any engine call
  assert.match(rd('HTA/src/ui/advancedSynthesis.js'), /if \(tests\.includes\('selection'\)\) throw new Error\('Selection models are unavailable in this panel\.'\);/);
  // IPD-Meta-Pro: the first statement of threeParamSelectionModel is the refusal; runSelectionModel only says "coming soon"
  const ipd = rd('IPD-Meta-Pro/ipd-meta-pro.html');
  assert.match(ipd, /threeParamSelectionModel: function\(studies, steps = \[0\.025, 0\.05\]\) \{\s*\/\/[^\n]*\n\s*return \{ error: 'Not computed\./);
  assert.match(ipd, /function runSelectionModel\(\) \{\s*alert\('Selection models \(3PSM, Copas\) coming soon\.'\);/);
  assert.ok(!/SelectionModels\.(showSelectionModelAnalysis|threeParameterSelection)\(/.test(ipd), 'the older SelectionModels object has no caller');
});

// ---- IPD-Meta-Pro: excess significance and PET-PEESE of the page's own script
test('IPD-Meta-Pro excess significance and PET-PEESE: unit, mirror, and "not computed" at the boundary', () => {
  const { page } = require(path.join(root, 'IPD-Meta-Pro/tests/lane-harness.cjs'));
  const p = page();
  const tes = (y, se, te) => { p.sandbox.__s = y.map((e, i) => ({ effect: e, se: se[i] })); p.sandbox.__te = te; return JSON.parse(p.run('JSON.stringify(ipdExcessSignificance(__s, __te))')); };
  const fe = Y.reduce((a, y, i) => a + y / V[i], 0) / V.reduce((a, v) => a + 1 / v, 0);
  const a = tes(Y, SE, fe);
  assert.equal(a.observed, 3); assert.ok(rel(a.expected, 3.4059420198550217) < 1e-12 && rel(a.pValue, 0.599811371065978) < 1e-12);
  for (const c of SCALES) { const b = tes(Y.map((y) => y * c), SE.map((s) => s * c), fe * c); assert.equal(b.observed, a.observed); assert.ok(rel(b.expected, a.expected) < 1e-12 && rel(b.pValue, a.pValue) < 1e-11); }
  const m = tes(Y.map((y) => -y), SE, -fe);
  assert.equal(m.observed, a.observed); assert.ok(rel(m.expected, a.expected) < 1e-14 && rel(m.pValue, a.pValue) < 1e-14);
  const all = tes([5, 6, 7], [0.1, 0.1, 0.1], 6);   // every study expected to be significant
  assert.equal(all.pValue, null); assert.match(all.notComputed, /Not computed/);
  const one = tes([0.5], [0.1], 0.5);
  assert.ok(one.pValue === null || Number.isFinite(one.pValue));
  const pp = (y, v) => { p.sandbox.__s = y.map((e, i) => ({ yi: e, vi: v[i] })); return JSON.parse(p.run('JSON.stringify(BeyondR40.petPeeseHeterogeneity(__s))')); };
  const b0 = pp(Y, V);
  for (const c of SCALES) {
    const b = pp(Y.map((y) => y * c), V.map((v) => v * c * c));
    for (const k of ['PET', 'PEESE']) assert.ok(rel(b.standard[k].intercept / c, b0.standard[k].intercept) < 1e-9 && rel(b.standard[k].se / c, b0.standard[k].se) < 1e-9 && rel(b.standard[k].p, b0.standard[k].p) < 1e-9);
    assert.equal(b.conditional.method, b0.conditional.method);
    assert.ok(rel(b.conditional.estimate / c, b0.conditional.estimate) < 1e-8);
  }
  const bm = pp(Y.map((y) => -y), V);
  assert.ok(rel(bm.standard.PET.intercept, -b0.standard.PET.intercept) < 1e-12 && rel(bm.standard.PEESE.p, b0.standard.PEESE.p) < 1e-12);
  assert.ok(rel(bm.conditional.ci.lower, -b0.conditional.ci.upper) < 1e-9);
  // the same weighted regressions as Pairwise Pro's PET and PEESE
  assert.ok(rel(b0.standard.PET.intercept, 0.15186475456600151) < 1e-12 && rel(b0.standard.PEESE.intercept, 0.1769538322055954) < 1e-12);
});

// ---- shared integrity panel
test('integrity panel: the Egger check does not depend on the unit, mirrors, and uses only rows with a number and a positive standard error', () => {
  globalThis.AlmEgger = require(path.join(root, 'shared/egger.js'));
  const IP = require(path.join(root, 'shared/integrity-panel-v1.js'));
  const check = (y, se) => IP.eggerCheck(y.map((e, i) => ({ est: e, se: se[i] })));
  const a = check(Y, SE);
  assert.equal(a.verdict, 'No funnel asymmetry (p=0.617)'); assert.equal(a.detail, 'bias intercept 0.31, k=14');   // lm(z ~ precision): 0.3091, p 0.6171
  for (const c of [1e-6, ...SCALES, 1e6]) assert.deepEqual(JSON.stringify(check(Y.map((y) => y * c), SE.map((s) => s * c))), JSON.stringify(a));
  const m = check(Y.map((y) => -y), SE);
  assert.equal(m.verdict, a.verdict); assert.equal(m.detail, 'bias intercept -0.31, k=14');
  assert.equal(check([0.1, 0.2, 0.3], [0.1, 0.1, 0.1]).status, 'na');
  // rows that cannot be used are left out of the count and of the test
  const rows = Y.map((e, i) => ({ est: e, se: SE[i] }));
  const dirty = [...rows.slice(0, 5), { est: NaN, se: 0.2 }, { est: 0.3, se: 0 }, { est: 'x', se: 0.1 }, { est: 0.2, se: -1 }, { est: 0.1 }, ...rows.slice(5)];
  const eg = (r) => IP.assess({ studies: r }).checks.find((x) => x.key === 'egger');
  assert.equal(JSON.stringify(eg(dirty)), JSON.stringify(eg(rows)));
});
