// Test bench: faults registered for the R package meta (register of 131 rows, audited on meta 9.0-0), run against the
// allmeta pages that do the same job. Lane B: proportions, rates, study intervals, GLMMs, prediction intervals.
// Register rows covered here: 17, 18 (null value in GLMM tests), 27 (ad hoc correction of the HK prediction interval),
// 28 (prediction interval and the order of the input), 31-33 (back-transformation with a missing study), 34, 35
// (study interval at 0 and n events, lower confidence levels), 51 (df of the prediction interval kept in exports),
// 61 (GLMM heterogeneity statistic and study order), 86 (drapery plot with a zero-event study), 126 (events > n).
// Each test names the row. These pin behaviour seen on the inputs below; they do not show the pages are free of
// faults on other inputs.
//
// Reference: fixtures/meta-bench-B-proportions-reference.json, made by meta-bench-B-proportions.R in the repo's
// bundled webR (R 4.5.1, meta 8.3-0, metafor 4.8-0, lme4 2.0-1). The "correct" values there come from routes that do
// not pass through the meta code under test (stats::prop.test, stats::binom.test, metafor, hand formulas, or meta on
// input that does not trigger the fault). meta 8.3-0 shows every one of these register rows too (the fixture keeps
// meta's own faulty output as evidence under meta_backtransf, metaWilsonCC and glmm.meta_*).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const ref = JSON.parse(read('hub/shared/tests/fixtures/meta-bench-B-proportions-reference.json'));
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
const Pooling = globalThis.AlmForestPooling = require('../../../../forest-plot/pooling-options.js');
const Drapery = require('../../../../forest-plot/drapery.js');
const Single = require('../../../../proportion-ma/single-arm.js');
const Glmm = require('../../../../proportion-ma/glmm-browser.js');
const RateGlmm = require('../../../../shared/rate-glmm.js');
const Phm = require('../../../../dta-sroc/phm-panel.js');
const DtaGlmm = require('../../../../shared/dta-glmm.js');
const Pima = require('../../../../shared/pima.js');
const Analyse = require('../../../../shared/analyse-my-data.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs reference ${b}`);

// The proportion-ma page engine (inline script of proportion-ma/index.html), run without a browser.
function proportionPage() {
  const els = new Map();
  const get = (id) => { if (!els.has(id)) els.set(id, { id, value: '', style: {}, innerHTML: '', textContent: '', setAttribute() {}, removeAttribute() {}, addEventListener() {}, closest() { return null; } }); return els.get(id); };
  const document = { getElementById: get, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
  const ctx = vm.createContext({ document, console, setTimeout });
  ctx.window = ctx; ctx.MaStudies = {};
  vm.runInContext(read('shared/ma-core.js'), ctx);
  vm.runInContext(read('hub/shared/analysis-lifecycle.js'), ctx);
  const script = [...read('proportion-ma/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function logitTransform'));
  const end = script.indexOf('    // ---- module init ----');
  assert.ok(end > 0, 'page engine boundary missing');
  vm.runInContext(script.slice(0, end) + '\n window.bench = { clopperPearson: clopperPearson, parseTable: parseTable };\n })();', ctx);
  return {
    ctx,
    run(src, trans, tau) { get('src').value = src; get('trans').value = trans; get('tau-est').value = tau; ctx.__almPropValidation.run(); return ctx._almLastPropMA(); },
    message() { return get('res-body').innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); },
    bus() { return ctx.__propMaBusStudies(); },
    details() { return ctx.__almPropValidation.save().details; },
  };
}
const page = proportionPage();
const src = (x, n) => x.map((v, i) => `${v},${n[i]},S${i + 1}`).join('\n');

// Register data (meta_audit_reproduce.R).
const E1 = [4, 0, 12, 7, 30, 5, 1, 9, 14], N1 = [50, 40, 80, 60, 120, 33, 45, 70, 90], T1 = [110, 95, 300, 210, 500, 80, 100, 190, 240];
const E2 = [9, 3, 15, 15, 41, 0, 4, 11, 30], T2 = [115, 97, 290, 230, 480, 85, 99, 200, 250];
const PERM = [2, 0, 1, 5, 3, 4, 8, 6, 7], perm = (a) => PERM.map((i) => a[i]);

test('fixture provenance', () => {
  assert.equal(ref.provenance.meta, '8.3.0'); assert.equal(ref.provenance.metafor, '4.8.0');
  assert.equal(ref.intervals.length, 125);
});

// ---------------------------------------------------------------------------------------------------------------
test('rows 34-35: study intervals contain the observed proportion at 0 and n events, at every confidence level', () => {
  // meta's ciWilsonScore(correct = TRUE) gives 0/20 -> [0.0046, 0.2005] and NaN for 0/10 at 80% (kept in the fixture).
  const m = ref.intervals.find((r) => r.level === 0.95 && r.n === 20 && r.x === 0);
  assert.ok(m.metaWilsonCC[0] > 0, 'the fixture records meta 8.3-0 excluding 0 at 0/20');
  assert.equal(ref.intervals.find((r) => r.level === 0.8 && r.n === 10 && r.x === 0).metaWilsonCC[0], null, 'and NaN at 0/10, 80%');
  let n = 0;
  for (const r of ref.intervals) {
    const p = r.x / r.n, tag = `${r.x}/${r.n} at ${r.level}`;
    // dta-sroc PHM panel: Wilson (no continuity correction) = prop.test(correct = FALSE); Clopper-Pearson = binom.test
    const w = Phm.binomCI(r.x, r.n, r.level, 'wilson'), cp = Phm.binomCI(r.x, r.n, r.level, 'clopper-pearson');
    for (const [name, got, want] of [['Wilson', w, r.wilson], ['Clopper-Pearson', cp, r.cp]]) {
      assert.ok(Number.isFinite(got[0]) && Number.isFinite(got[1]), `${name} ${tag} is finite`);
      assert.ok(got[0] >= 0 && got[1] <= 1 && got[0] <= p + 1e-15 && got[1] >= p - 1e-15, `${name} ${tag} contains ${p}: [${got}]`);
      near(got[0], want[0], 1e-9, `${name} lower ${tag}`); near(got[1], want[1], 1e-9, `${name} upper ${tag}`);
    }
    // proportion-ma: Clopper-Pearson of every study row, any level
    const c = page.ctx.bench.clopperPearson(r.x, r.n, 1 - r.level);
    assert.ok(c[0] <= p && c[1] >= p, `proportion-ma CP ${tag} contains ${p}`);
    if (r.x === 0) assert.equal(c[0], 0, `proportion-ma CP lower is exactly 0 at ${tag}`);
    if (r.x === r.n) assert.equal(c[1], 1, `proportion-ma CP upper is exactly 1 at ${tag}`);
    near(c[0], r.cp[0], 1e-8, `proportion-ma CP lower ${tag}`); near(c[1], r.cp[1], 1e-8, `proportion-ma CP upper ${tag}`);
    n++;
  }
  assert.equal(n, 125);
  // shared/dta-glmm.js (dta-glmm page): Wilson intervals of the observed sensitivities and specificities
  const fit = DtaGlmm.fit([{ tp: 20, fn: 0, fp: 5, tn: 40 }, { tp: 15, fn: 5, fp: 0, tn: 20 }, { tp: 25, fn: 6, fp: 9, tn: 60 }, { tp: 12, fn: 3, fp: 4, tn: 22 }, { tp: 40, fn: 9, fp: 11, tn: 70 }, { tp: 19, fn: 1, fp: 1, tn: 19 }], {});
  const w20 = ref.intervals.find((r) => r.level === 0.95 && r.n === 20 && r.x === 20).wilson, w19 = ref.intervals.find((r) => r.level === 0.95 && r.n === 20 && r.x === 19).wilson;
  for (const s of [fit.studies[0].sens, fit.studies[1].spec]) { assert.equal(s.estimate, 1); assert.equal(s.upper, 1); near(s.lower, w20[0], 1e-12, 'dta-glmm Wilson 20/20 lower'); }
  near(fit.studies[5].sens.lower, w19[0], 1e-12, 'dta-glmm Wilson 19/20 lower'); near(fit.studies[5].sens.upper, w19[1], 1e-12, 'dta-glmm Wilson 19/20 upper');
});

// ---------------------------------------------------------------------------------------------------------------
test('rows 31-33: a missing count is refused, not turned into 0, and no other study is shifted', () => {
  // meta: backtransf(c(NA, -0.1, 0.5, 0.7), "PRAW") gives 0, -0.1, 0.5, 0 (the fixture keeps it); the right answer is NA, 0, 0.5, 0.7.
  assert.deepEqual(ref.meta_backtransf.praw_NA_lower, [0, -0.1, 0.5, 0]);
  assert.deepEqual(ref.meta_backtransf.ir_NA, [0, -0.1, 0.5, 0]);
  // single rates: element by element, a missing value stays missing, a negative raw rate is shown as 0
  const bt = [NaN, -0.1, 0.5, 0.7].map((x) => Single.backtransform(x, 'IR'));
  assert.ok(Number.isNaN(bt[0])); assert.deepEqual(bt.slice(1), [0, 0.5, 0.7]);
  assert.ok(Number.isNaN(Single.backtransform(NaN, 'IRFT', 100)));
  // every proportion and rate input path refuses a missing or impossible count and says which row
  for (const bad of ['NA,20,A\n5,30,B\n3,10,C', ',20,A\n5,30,B\n3,10,C', '4,NA,A\n5,30,B\n3,10,C', '4,,A\n5,30,B\n3,10,C']) {
    for (const tr of ['raw', 'logit', 'ft']) { assert.equal(page.run(bad, tr, 'DL'), null, `${JSON.stringify(bad)} ${tr}: no result`); assert.match(page.message(), /^Row 1: counts must be/); }
    assert.throws(() => Glmm.parse(bad), /Row 1/);
    assert.equal(page.bus().length, 0, 'nothing is sent to other pages either');
  }
  for (const bad of ['A, NA, 110\nB, 1, 95', 'A, , 110\nB, 1, 95', 'A, 3, NA\nB, 1, 95']) {
    const p = Single.parse(bad, 'rate');
    assert.equal(p.errors.length, 1); assert.equal(p.errors[0].line, 1); assert.equal(p.rows.length, 1);
  }
  assert.throws(() => Single.fit([{ events: NaN, time: 10 }, { events: 1, time: 5 }], { sm: 'IR' }), /Study 1 is not valid/);
  assert.throws(() => RateGlmm.single([NaN, 3], [10, 20], {}), /Study 1/);
  assert.throws(() => RateGlmm.ratio([4, NaN], [10, 20], [3, 2], [10, 20], {}), /Study 2/);
});

test('rows 31-32: raw proportions and raw rates are cut at 0 (and 1) study by study, as meta does when nothing is missing', () => {
  const rows = Single.parse('A, 0, 110\nB, 1, 95\nC, 12, 300\nD, 2, 210\nE, 30, 500', 'rate').rows;
  for (const r of ref.rates) {
    const f = Single.fit(rows, { sm: r.sm, tau: 'DL', ci: 'classic', studyCi: 'NAsm' });
    f.studies.forEach((s, i) => {
      near(s.te, r.TE[i], 1e-12, `${r.sm} TE ${i}`); near(s.lower, r.lower[i], 1e-12, `${r.sm} lower ${i}`);
      near(s.display.est, r.est_nat[i], 1e-12, `${r.sm} natural estimate ${i}`);
      near(s.display.lower, r.lower_nat[i], 1e-12, `${r.sm} natural lower ${i}`); near(s.display.upper, r.upper_nat[i], 1e-12, `${r.sm} natural upper ${i}`);
      assert.ok(s.display.lower >= 0 && s.display.lower <= s.display.est + 1e-15 && s.display.upper >= s.display.est, `${r.sm} study ${i}: interval contains the estimate`);
    });
    near(f.display.random, r.random_nat[0], 1e-9, `${r.sm} pooled`); near(f.display.randomLower, r.random_nat[1], 1e-9, `${r.sm} pooled lower`); near(f.display.randomUpper, r.random_nat[2], 1e-9, `${r.sm} pooled upper`);
    near(f.display.predictLower, r.predict_nat[0], 1e-9, `${r.sm} prediction lower`); near(f.display.predictUpper, r.predict_nat[1], 1e-9, `${r.sm} prediction upper`);
  }
  // IR: studies A, B and D have a negative lower limit on the analysis scale; exactly those three are shown as 0
  const ir = Single.fit(rows, { sm: 'IR', tau: 'DL' });
  assert.deepEqual(ir.studies.map((s) => s.lower < 0), [true, true, false, true, false]);
  assert.deepEqual(ir.studies.map((s) => s.display.lower === 0), [true, true, false, true, false]);
  // proportion-ma, all three scales, sets at 0 and 1: metafor (PR, PLO with add = 1/2 to = "only0"; PFT), limits inside [0, 1]
  const key = { PR: 'raw', PLO: 'logit', PFT: 'ft' };
  for (const p of ref.proportions) {
    const r = page.run(src(p.x, p.n), key[p.measure], 'DL'), tag = `${p.set} ${p.measure}`;
    assert.ok(r, `${tag}: a result`);
    near(r.mu_re, p.mu, 1e-10, `${tag} mu`); near(r.seRE, p.se, 1e-10, `${tag} se`); near(r.tau2, p.tau2, 1e-10, `${tag} tau2`);
    const got = [r.poolP, r.poolLo, r.poolHi, r.poolPiLo, r.poolPiHi];
    got.forEach((v, i) => { assert.ok(v >= 0 && v <= 1, `${tag}: value ${i} inside [0, 1]`); near(v, p.nat[i], 1e-9, `${tag} natural value ${i}`); });
    page.details().studies.forEach((s, i) => { assert.ok(s.lo <= s.p && s.hi >= s.p && s.lo >= 0 && s.hi <= 1, `${tag} study ${i}: interval contains ${s.p}`); });
  }
});

// ---------------------------------------------------------------------------------------------------------------
test('row 126: more events than participants is refused with the row named, in every proportion and rate path', () => {
  const bad = '99,50,A\n5,30,B\n3,10,C';
  for (const tr of ['raw', 'logit', 'ft']) { assert.equal(page.run(bad, tr, 'REML'), null); assert.match(page.message(), /Row 1: counts must be safe integers with 0 &lt;= events &lt;= total/); }
  assert.throws(() => Glmm.parse(bad), /Row 1/);
  assert.throws(() => Glmm.fit([{ x: 99, n: 50 }, { x: 5, n: 30 }], {}), /Invalid binomial counts/);
  const table = Analyse.parseTable('study,events,total\nA,99,50\nB,5,30\nC,3,10');
  const det = Analyse.detect(table);
  assert.equal(det.type, 'proportion');
  assert.ok(Analyse.validate(table, det).some((c) => c.code === 'EVENTS_GT_TOTAL' && c.severity === 'error' && c.rows[0] === 1), 'analyse-my-data names the row as an error');
  const fxBad = Analyse.toEffects(table, det);
  assert.equal(fxBad.studies.length, 2); assert.equal(fxBad.dropped.length, 1); assert.equal(fxBad.dropped[0].label, 'A');
  // boundaries that have no finite answer are refused with a reason
  assert.equal(Glmm.fit(Glmm.parse('0,10\n0,20'), {}).reason, 'boundary_unidentifiable');
  assert.equal(Glmm.fit(Glmm.parse('10,10\n20,20'), {}).reason, 'boundary_unidentifiable');
  assert.throws(() => RateGlmm.single([0, 0], [10, 20], {}), /No events in any study/);
});

// ---------------------------------------------------------------------------------------------------------------
test('row 61: GLMM heterogeneity statistics do not depend on the order of the studies', () => {
  // meta 8.3-0, GLMM with subgroups and a common tau^2: residual Q 10.15 in one order, 9.5e16 in another (fixture).
  assert.ok(ref.glmm.meta_Qresid_perm > 1e15 && ref.glmm.meta_Qresid_orig < 11);
  const rows = E1.map((x, i) => ({ x, n: N1[i], label: 'S' + (i + 1) }));
  const a = Glmm.fit(rows, { nAGQ: 7 }), b = Glmm.fit(perm(rows), { nAGQ: 7 });
  for (const [fit, r] of [[a, ref.glmm.orig], [b, ref.glmm.perm]]) {
    near(fit.mu, r.mu, 1e-6, 'GLMM mu'); near(fit.tau2, r.tau2, 1e-5, 'GLMM tau2'); near(fit.se, r.se, 1e-5, 'GLMM se');
    near(fit.QE_Wld, r.QE_Wld, 1e-9, 'Wald Q'); near(fit.QE_LRT, r.QE_LRT, 1e-9, 'likelihood-ratio Q');
  }
  near(a.QE_Wld, b.QE_Wld, 1e-12, 'Wald Q, two orders'); near(a.QE_LRT, b.QE_LRT, 1e-12, 'LRT Q, two orders'); near(a.mu, b.mu, 1e-8, 'mu, two orders'); near(a.tau2, b.tau2, 1e-8, 'tau2, two orders');
  // 40 further orders of the same studies, and single rates / rate ratios
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let j = 0; j < 40; j++) {
    const o = rows.map((r) => [rnd(), r]).sort((p, q) => p[0] - q[0]).map((p) => p[1]), f = Glmm.fit(o, { nAGQ: 7 });
    near(f.QE_Wld, a.QE_Wld, 1e-12, 'Wald Q, shuffled'); near(f.QE_LRT, a.QE_LRT, 1e-12, 'LRT Q, shuffled'); near(f.mu, a.mu, 1e-8, 'mu, shuffled'); near(f.tau2, a.tau2, 1e-7, 'tau2, shuffled');
  }
  const s1 = RateGlmm.single(E1, T1, {}), s2 = RateGlmm.single(perm(E1), perm(T1), {});
  near(s1.estimate, ref.rate_glmm.single_orig.mu, 1e-6, 'rate GLMM mu'); near(s1.tau2, ref.rate_glmm.single_orig.tau2, 1e-4, 'rate GLMM tau2'); near(s1.QE.LRT, ref.rate_glmm.single_orig.QE_LRT, 1e-8, 'rate GLMM LRT');
  near(s2.estimate, s1.estimate, 1e-9, 'rate GLMM mu, two orders'); near(s2.QE.LRT, s1.QE.LRT, 1e-12, 'rate GLMM LRT, two orders');
  for (const [model, key] of [['UM.FS', 'fs'], ['CM.EL', 'cmel']]) {
    const r1 = RateGlmm.ratio(E1, T1, E2, T2, { model }), r2 = RateGlmm.ratio(perm(E1), perm(T1), perm(E2), perm(T2), { model });
    near(r1.estimate, ref.rate_glmm[key + '_orig'].mu, 1e-7, model + ' mu'); near(r1.se, ref.rate_glmm[key + '_orig'].se, 1e-6, model + ' se'); near(r1.QE.LRT, ref.rate_glmm[key + '_orig'].QE_LRT, 1e-8, model + ' LRT');
    near(r2.estimate, r1.estimate, 1e-9, model + ' mu, two orders'); near(r2.QE.LRT, r1.QE.LRT, 1e-12, model + ' LRT, two orders');
  }
});

test('rate ratio GLMM: a study with no events in either group is left out by name and the others keep their own values', () => {
  const x1 = [4, 0, 12, 0, 30], t1 = [110, 95, 300, 210, 500], x2 = [9, 0, 15, 3, 41], t2 = [115, 97, 290, 230, 480];
  const a = RateGlmm.ratio(x1, t1, x2, t2, { model: 'UM.FS' }), keep = [0, 2, 3, 4], pick = (v) => keep.map((i) => v[i]);
  const b = RateGlmm.ratio(pick(x1), pick(t1), pick(x2), pick(t2), { model: 'UM.FS' });
  assert.deepEqual(a.kept, keep); assert.deepEqual(a.dropped, [1]); assert.equal(a.k, 4);
  assert.deepEqual(a.yi, b.yi); assert.deepEqual(a.vi, b.vi);
  assert.equal(a.estimate, b.estimate); assert.equal(a.se, b.se); assert.equal(a.QE.LRT, b.QE.LRT);
});

// ---------------------------------------------------------------------------------------------------------------
test('rows 17-18: no test against an unstated null value for single-group outcomes', () => {
  // meta 8.3-0: subgroup p-values of a GLMM are the same for null.effect 0.2 and 0.8, and are printed (against 50%)
  // when no null value was given, while the overall p-value is NA (fixture).
  assert.deepEqual(ref.glmm.meta_p_subgroup_null02, ref.glmm.meta_p_subgroup_null08);
  assert.equal(ref.glmm.meta_p_overall_nonull, null); assert.ok(ref.glmm.meta_p_subgroup_nonull.every((p) => p < 1e-5));
  // analyse-my-data: a pooled proportion gets no "excludes / includes the null" sentence
  const table = Analyse.parseTable('study,events,total\n' + E1.map((x, i) => `S${i + 1},${x},${N1[i]}`).join('\n'));
  const fx = Analyse.toEffects(table, Analyse.detect(table)), an = Analyse.analyse(fx, {});
  assert.equal(fx.scale, 'logit'); assert.equal(fx.studies.length, 9);
  const text = Analyse.interpret(fx, an).join(' ');
  assert.doesNotMatch(text, /no effect|excludes|includes 0|includes 1|statistically/);
  // proportion-ma GLMM panel: the one test it prints names its null value in the row label
  assert.match(read('proportion-ma/glmm-browser-ui.js'), /'z, p-value \(pooled logit = 0\)'/);
  // rate-glmm page: the p-value column of the results table is empty for single rates (only rate ratios have a null)
  assert.match(read('rate-glmm/index.html'), /K\.fmt\(fit\.se, 4\), isRatio \? K\.fmtP\(fit\.p\) : ""\]/);
});

// ---------------------------------------------------------------------------------------------------------------
test('row 27: the ad hoc correction of the Hartung-Knapp prediction interval is applied when asked for', () => {
  // meta: adhoc.hakn.pi = "se" is ignored for method.predict = "HK-PR" (the fixture keeps HKPR == HKPRse). The page
  // offers "V", "HTS", "HK" and "HK" with the ad hoc "se" correction; each equals meta 8.3-0 where meta is right.
  const tol = { REML: 1e-8, DL: 1e-12 };
  let corrected = 0;
  for (const c of ref.prediction) {
    assert.deepEqual(c.HKPR, c.HKPRse, 'fixture: meta ignores adhoc.hakn.pi for HK-PR');
    const st = c.y.map((y, i) => ({ est: y, se: c.se[i], label: 'S' + (i + 1) }));
    for (const [pi, key] of [['V', 'V'], ['HTS', 'HTS'], ['HK', 'HK'], ['HK-se', 'HKse']]) {
      const r = Pooling.analyze(st, { method: c.method, ci: 'HK', pi });
      near(r.predict.lo, c[key][0], tol[c.method], `${c.set} ${c.method} ${pi} lower`); near(r.predict.hi, c[key][1], tol[c.method], `${c.set} ${c.method} ${pi} upper`);
      assert.equal(r.predict.df, pi === 'HTS' ? st.length - 2 : st.length - 1, 'df of the prediction interval');
    }
    const hk = Pooling.analyze(st, { method: c.method, ci: 'HK', pi: 'HK' }), hkse = Pooling.analyze(st, { method: c.method, ci: 'HK', pi: 'HK-se' });
    if (hk.het.q < 1) { corrected++; assert.ok(hkse.predict.hi - hkse.predict.lo > hk.predict.hi - hk.predict.lo, `${c.set}: q < 1, so the corrected interval is wider`); }
    else assert.deepEqual([hkse.predict.lo, hkse.predict.hi], [hk.predict.lo, hk.predict.hi]);
  }
  assert.ok(corrected >= 2, 'the register data (q = 0.0035) are among the corrected cases');
});

test('row 51: exports carry the degrees of freedom of the prediction interval', () => {
  const st = [.3, -.2, .5, .1, .45].map((y, i) => ({ est: y, se: [.2, .3, .15, .25, .1][i], label: 'S' + (i + 1) }));
  for (const [pi, df] of [['V', 4], ['HTS', 3], ['HK', 4]]) {
    const line = Pooling.csv(Pooling.analyze(st, { method: 'REML', ci: 'classic', pi })).split('\r\n').find((l) => l.includes('Prediction interval'));
    const cells = line.split(',').map((c) => c.replace(/^"|"$/g, ''));
    assert.equal(cells[7], 't'); assert.equal(Number(cells[8]), df, `${pi}: df in the CSV row`);
  }
  const f = Single.fit(Single.parse('A, 0, 110\nB, 1, 95\nC, 12, 300', 'rate').rows, { sm: 'IRLN' });
  assert.match(Single.csv(f), /prediction interval,.*t df 2/);
});

test('row 28: prediction intervals do not depend on the order of the studies', () => {
  const y = [.3, -.2, .5, .1, .45, -.4, .8, .22, .05], se = [.2, .3, .15, .25, .1, .35, .28, .2, .18];
  for (const method of ['HTS', 'HK', 'SJ', 'KR', 'APX']) {
    const a = Pima.pima(y, se, { method }), b = Pima.pima(perm(y), perm(se), { method });
    for (const k of ['lpi', 'upi', 'lci', 'uci', 'tau2h']) near(b[k], a[k], 1e-12, `pima ${method} ${k}`);
  }
  const st = y.map((v, i) => ({ est: v, se: se[i], label: 'S' + (i + 1) }));
  for (const pi of ['V', 'HTS', 'HK', 'HK-se']) for (const ci of ['classic', 'HK', 'HK-se', 'HK-ci', 'HK-IQWiG6']) {
    const a = Pooling.analyze(st, { method: 'REML', ci, pi }).predict, b = Pooling.analyze(perm(st), { method: 'REML', ci, pi }).predict;
    near(b.lo, a.lo, 1e-10, `forest-plot ${ci}/${pi} lower`); near(b.hi, a.hi, 1e-10, `forest-plot ${ci}/${pi} upper`);
    // the prediction interval is set by its own option, not by the interval chosen for the pooled row
    const base = Pooling.analyze(st, { method: 'REML', ci: 'classic', pi }).predict;
    assert.deepEqual([a.lo, a.hi], [base.lo, base.hi], `prediction interval ${pi} is the same under interval ${ci}`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
test('row 86: a drapery plot of logit proportions with a zero-event study has a finite range', () => {
  // meta: drapery(metaprop(..., method = "Inverse")) stops with "'from' must be a finite number" when a study has no events.
  const bus = (page.run(src(E1, N1), 'logit', 'REML'), page.bus());
  assert.equal(bus.length, 9, 'the zero-event study is sent on (0.5 added), not dropped');
  assert.ok(bus.every((s) => Number.isFinite(s.est) && s.se > 0));
  for (const type of Drapery.TYPES) {
    const d = Drapery.build(bus, { method: 'REML', ci: 'classic', pi: 'V' }), L = Drapery.layout(d, { type }), svg = Drapery.svg(d, L, { type });
    assert.doesNotMatch(svg, /NaN|Infinity/, `${type}: no non-finite coordinate`);
  }
  assert.throws(() => Drapery.build([{ est: -Infinity, se: 1 }, { est: 0, se: 1 }], {}), /Row 1: an estimate and a positive SE are required/);
  assert.throws(() => Drapery.build([{ est: 0, se: Infinity }, { est: 0, se: 1 }, { est: 1, se: 1 }], {}), /Row 1/);
});
