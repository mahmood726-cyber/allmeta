// HTA page, Mathur-VanderWeele sensitivity analysis for publication bias
// (shared/pubbias-sensitivity.js; HTA/src/engine/frontierMeta.js AdvancedPublicationBias.mathurVanderWeele)
// against PublicationBias::pubbias_meta / pubbias_svalue, robumeta::robu and EValue::evalues.RR.
// Reference: hta-mathur-vanderweele-r.json, written by HTA/validation/mathur-vanderweele-reference.R.
// Set MV_REPORT=1 to print the table of largest differences.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const P = require(path.join(root, 'shared/pubbias-sensitivity.js'));
const F = require(path.join(root, 'HTA/src/engine/frontierMeta.js'));
const ref = JSON.parse(fs.readFileSync(path.join(here, 'hta-mathur-vanderweele-r.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const report = {};
const note = (key, d) => { const r = report[key] || (report[key] = { n: 0, max: 0 }); r.n++; if (d > r.max) r.max = d; };
const ZERO_AFF = ref.errors.indexOf('There are zero affirmative studies. Model estimation cannot proceed.');
const NA_CRASH = ref.errors.indexOf('missing value where TRUE/FALSE needed');
const metaCase = (c) => ({ set: ref.sets[c[0]], fav: !!c[1], model: c[2] ? 'robust' : 'fixed', small: !!c[3], alpha: c[4], level: c[5], tails: c[6], eta: c[7],
  err: c[8] && !Array.isArray(c[8]) ? c[8].e : null, stats: Array.isArray(c[8]) ? c[8] : null, df: c[9], kA: c[10], worst: c[11], worstDf: c[12] });
const svalCase = (c) => ({ set: ref.sets[c[0]], fav: !!c[1], model: c[2] ? 'robust' : 'fixed', small: !!c[3], alpha: c[4], level: c[5], q: c[6],
  err: c[7] !== null && typeof c[7] === 'object' ? c[7].e : null, est: c[7], ci: c[8], k: c[9], rootEst: c[10], rootCi: c[11], rootEst05: c[12], rootCi05: c[13] });
const opts = (c, extra) => Object.assign({ yi: c.set.yi, vi: c.set.vi, cluster: c.set.cluster || undefined, modelType: c.model, favorPositive: c.fav,
  alphaSelect: c.alpha, ciLevel: c.level, small: c.small }, extra);
const KEYS = ['estimate', 'se', 'ciLower', 'ciUpper', 'pValue'];
const UNITS = (c) => c.set.name === 'small-units';

test('reference has the expected size', () => {
  assert.equal(ref.sets.length, 15);
  assert.equal(ref.meta.length, 3360);
  assert.equal(ref.sval.length, 432);
  assert.equal(ref.ev.length, 120);
  assert.ok(ZERO_AFF >= 0 && NA_CRASH >= 0);
});

test('corrected estimate, standard error, interval, p-value and degrees of freedom agree with pubbias_meta (metafor\'s tau2 passed in)', () => {
  let n = 0, both = 0;
  for (const row of ref.meta) {
    const c = metaCase(row);
    let r = null, err = null;
    try { r = P.meta(opts(c, { selectionRatio: c.eta, selectionTails: c.tails, tau2Naive: c.set.tau2, returnWorstMeta: !!c.worst })); } catch (e) { err = e; }
    if (c.err !== null) {
      // R stops when one of the two groups of studies is empty; so does the page, with a message
      assert.equal(c.err, ZERO_AFF);
      assert.ok(err && /no (affirmative|nonaffirmative) studies/.test(err.userMessage), `${c.set.name}: page should refuse too`);
      both++; continue;
    }
    assert.equal(err, null, `${c.set.name} ${c.model} eta ${c.eta}: ${err && err.message}`);
    assert.equal(r.kAffirmative, c.kA, `${c.set.name} number of affirmative studies`);
    if (UNITS(c) && c.model === 'robust' && c.small) continue;   // R fault 4, tested below
    const scale = Math.max(Math.abs(c.stats[0]), c.stats[1]);
    const key = `pubbias_meta ${c.model}${c.small ? ', small-sample' : ', large-sample'}`;
    KEYS.forEach((k, i) => {
      const d = i === 4 ? Math.abs(r.stats[k] - c.stats[i]) : Math.abs(r.stats[k] - c.stats[i]) / scale;
      note(key, d);
      assert.ok(d < 1e-9, `${c.set.name} ${key} eta ${c.eta} ${k}: page ${r.stats[k]}, R ${c.stats[i]}`);
    });
    if (c.df !== null) { note(key + ' (df)', rel(r.stats.df, c.df)); assert.ok(rel(r.stats.df, c.df) < 1e-9, `${c.set.name} df ${r.stats.df} ${c.df}`); }
    if (c.worst && !(c.model === 'robust' && c.level !== 0.95)) {   // R fault 1 is tested below
      const ws = Math.max(Math.abs(c.worst[0]), c.worst[1]);
      KEYS.forEach((k, i) => {
        const d = i === 4 ? Math.abs(r.worst[k] - c.worst[i]) : Math.abs(r.worst[k] - c.worst[i]) / ws;
        note(`worst case ${c.model}`, d);
        assert.ok(d < 1e-9, `${c.set.name} worst ${c.model} ${k}: page ${r.worst[k]}, R ${c.worst[i]}`);
      });
    }
    n++;
  }
  assert.ok(n > 2300 && both > 800, `${n} ${both}`);
});

test('with its own tau2 (iterated to convergence) the page stays within 1e-3 of the package, which uses metafor\'s default tolerance', () => {
  let n = 0, worst = 0;
  for (const row of ref.meta) {
    const c = metaCase(row);
    // (small units are left out: metafor's threshold is absolute, so there its tau2 is not iterated at all)
    if (c.err !== null || c.model !== 'robust' || UNITS(c)) continue;
    const r = P.meta(opts(c, { selectionRatio: c.eta, selectionTails: c.tails }));
    const d = Math.abs(r.stats.estimate - c.stats[0]) / Math.max(Math.abs(c.stats[0]), c.stats[1]);
    worst = Math.max(worst, d); n++;
    assert.ok(d < 1e-3, `${c.set.name} eta ${c.eta}: ${r.stats.estimate} ${c.stats[0]}`);
  }
  note('pubbias_meta robust, page tau2 vs metafor default tau2 (estimate)', worst);
  assert.ok(n > 1000 && worst > 1e-7, `${n} ${worst}`);   // the difference is real: metafor stops at a change below 1e-5
});

test('R fault 1: the robust worst-case interval ignores ci_level (always 95%); the page uses the level asked for', () => {
  let n = 0;
  for (const row of ref.meta) {
    const c = metaCase(row);
    if (c.err !== null || !c.worst || c.model !== 'robust' || c.level === 0.95 || (UNITS(c) && c.small) || c.worstDf === null) continue;
    const r = P.meta(opts(c, { selectionRatio: c.eta, selectionTails: c.tails, tau2Naive: c.set.tau2, returnWorstMeta: true }));
    const r95 = P.meta(opts(c, { selectionRatio: c.eta, selectionTails: c.tails, tau2Naive: c.set.tau2, returnWorstMeta: true, ciLevel: 0.95 }));
    const half = (c.worst[3] - c.worst[2]) / 2, se = c.worst[1];
    // R's interval at "90%" is the 95% one ...
    assert.ok(Math.abs(r95.worst.ciLower - c.worst[2]) < 1e-9 * Math.max(1, Math.abs(c.worst[2])) + 1e-9 * se);
    assert.ok(Math.abs(half / se - P.qtUpper(0.025, c.worstDf)) < 1e-8, 'R used the 97.5% point');
    // ... and the page's is the 90% one, from the same estimate, standard error and degrees of freedom
    assert.ok(Math.abs(r.worst.estimate - c.worst[0]) < 1e-9 * Math.max(Math.abs(c.worst[0]), se));
    assert.ok(Math.abs((r.worst.ciUpper - r.worst.ciLower) / 2 / r.worst.se - P.qtUpper(0.05, c.worstDf)) < 1e-8);
    assert.ok(r.worst.ciUpper - r.worst.ciLower < 2 * half);
    n++;
  }
  assert.ok(n >= 20, 'cases ' + n);
});

test('R fault 4: effects in very small units (standard errors near 1e-7) give a standard error of 0 in R; the page is scale-invariant', () => {
  const small = ref.sets.find((s) => s.name === 'small-units'), base = ref.sets.find((s) => s.name === 'syn12');
  let n = 0;
  for (const row of ref.meta) {
    const c = metaCase(row);
    if (c.err !== null || !UNITS(c) || c.model !== 'robust' || !c.small) continue;
    assert.equal(c.stats[1], 0, 'R standard error');
    assert.equal(c.stats[2], null, 'R interval');
    const r = P.meta(opts(c, { selectionRatio: c.eta, selectionTails: c.tails }));
    const b = P.meta(Object.assign(opts(c, { selectionRatio: c.eta, selectionTails: c.tails }), { yi: base.yi, vi: base.vi }));
    assert.ok(r.stats.se > 0 && Number.isFinite(r.stats.ciLower));
    assert.ok(rel(r.stats.se, b.stats.se * 1e-6) < 1e-6 && rel(r.stats.estimate, b.stats.estimate * 1e-6) < 1e-6 && rel(r.stats.df, b.stats.df) < 1e-6);
    assert.ok(Math.abs(r.stats.pValue - b.stats.pValue) < 1e-6);
    // with the package's absolute cut-off the page reproduces R's 0
    const asR = P.meta(opts(c, { selectionRatio: c.eta, selectionTails: c.tails, eigTol: 'R' }));
    assert.equal(asR.stats.se, 0);
    n++;
  }
  assert.ok(n >= 30, 'cases ' + n);
  assert.equal(small.yi.length, 12);
});

const STATUS = (v) => (v === 'Not possible' ? 'not-possible' : v === '--' ? 'already' : typeof v === 'string' && v.startsWith('>') ? 'above-max' : 'number');
const ARTEFACT = 1.0000661052921107;   // optimize()'s first step from the lower end of [1, 200]

test('S-values, fixed-effects model: closed form of pubbias_svalue', () => {
  let n = 0, values = 0;
  for (const row of ref.sval) {
    const c = svalCase(row);
    if (c.model !== 'fixed' || c.err !== null) continue;
    const r = P.svalue(opts(c, { q: c.q }));
    for (const [name, rv, js] of [['estimate', c.est, r.estimate], ['interval limit', c.ci, r.ci]]) {
      if (typeof rv === 'number') {
        assert.equal(js.status, 'ok', `${c.set.name} ${name}: R ${rv}, page ${js.status}`);
        note('pubbias_svalue fixed', rel(js.value, rv));
        assert.ok(rel(js.value, rv) < 1e-10, `${c.set.name} ${name}: page ${js.value}, R ${rv}`);
        values++;
      } else assert.ok(js.status === 'not-possible' || js.status === 'already', `${c.set.name} ${name}: R ${rv}, page ${js.status} ${js.value}`);
    }
    n++;
  }
  assert.ok(n >= 100 && values >= 80, `${n} ${values}`);
});

test('S-values, robust model: the page finds the root; R\'s optimize() answer is right to 4 or 5 digits (R fault 5)', () => {
  let n = 0, worstR = 0;
  for (const row of ref.sval) {
    const c = svalCase(row);
    if (c.model !== 'robust' || c.err !== null || c.alpha !== 0.05) continue;
    const r = P.svalue(opts(c, { q: c.q, tau2Naive: c.set.tau2 }));
    for (const [name, rv, js, exact] of [['estimate', c.est, r.estimate, c.rootEst], ['interval limit', c.ci, r.ci, c.rootCi]]) {
      if (typeof rv === 'number' && rv !== ARTEFACT) {
        assert.equal(js.status, 'ok', `${c.set.name} ${name}`);
        assert.ok(exact !== null);
        note('pubbias_svalue robust: page vs exact root (uniroot on pubbias_meta)', rel(js.value, exact));
        note('pubbias_svalue robust: R optimize() vs exact root', rel(rv, exact));
        assert.ok(rel(js.value, exact) < 1e-10, `${c.set.name} ${name}: page ${js.value}, root ${exact}`);
        assert.ok(rel(rv, exact) < 1e-3);
        worstR = Math.max(worstR, rel(rv, exact));
        n++;
      } else if (rv === ARTEFACT) {
        // R fault 6: favoured direction opposite to the estimate. R returns optimize()'s first step as the S-value.
        assert.ok(js.status === 'not-possible' || js.status === 'already', `${c.set.name} ${name}: ${js.status}`);
      } else assert.equal(js.status, STATUS(rv), `${c.set.name} ${name}: R ${rv}, page ${js.status} ${js.value}`);
    }
  }
  assert.ok(n >= 30, 'values ' + n);
  assert.ok(worstR > 1e-6, 'R is measurably off: ' + worstR);
});

test('R fault 2: the robust S-value ignores alpha_select (always 0.05); the page uses the level asked for', () => {
  let n = 0, differ = 0;
  for (const row of ref.sval) {
    const c = svalCase(row);
    if (c.model !== 'robust' || c.alpha === 0.05 || c.set.name === 'small-units') continue;
    let r;
    try { r = P.svalue(opts(c, { q: c.q, tau2Naive: c.set.tau2 })); } catch (e) { assert.equal(c.err, ZERO_AFF); continue; }
    if (c.err !== null) { assert.equal(c.err, ZERO_AFF); continue; }   // R fault 3: tested below
    for (const [rv, js, exact, exact05] of [[c.est, r.estimate, c.rootEst, c.rootEst05], [c.ci, r.ci, c.rootCi, c.rootCi05]]) {
      if (js.status !== 'ok') continue;
      assert.ok(exact !== null && rel(js.value, exact) < 1e-10, `${c.set.name}: page ${js.value}, root at alpha ${c.alpha} ${exact}`);
      if (typeof rv === 'number' && exact05 !== null) {
        assert.ok(rel(rv, exact05) < 1e-3, `R's value ${rv} is the root at alpha 0.05 (${exact05})`);
        if (rel(rv, exact) > 1e-3) differ++;
      } else if (typeof rv === 'string' && rv.startsWith('>')) differ++;
      n++;
    }
  }
  assert.ok(n >= 20 && differ >= 10, `${n} ${differ}`);
});

test('R fault 3: pubbias_svalue stops "zero affirmative studies" at alpha_select 0.1 when there are some (its first fit uses 0.05)', () => {
  let n = 0;
  for (const row of ref.sval) {
    const c = svalCase(row);
    if (c.err !== ZERO_AFF || c.alpha === 0.05) continue;
    let r = null;
    try { r = P.svalue(opts(c, { q: c.q })); } catch (e) { continue; }
    assert.ok(r.kAffirmative > 0 && r.kNonaffirmative > 0);
    n++;
  }
  assert.ok(n >= 4, 'cases ' + n);
});

test('R fault 4 in pubbias_svalue: small units stop with "missing value where TRUE/FALSE needed"; the page answers', () => {
  let n = 0;
  for (const row of ref.sval) {
    const c = svalCase(row);
    if (c.err !== NA_CRASH) continue;
    assert.equal(c.set.name, 'small-units');
    const r = P.svalue(opts(c, { q: c.q }));
    assert.ok(['ok', 'not-possible', 'already', 'above-max'].includes(r.ci.status));
    n++;
  }
  assert.ok(n >= 6, 'cases ' + n);
});

test('R fault 7: the fixed-effects S-value output reports the critical value as the number of studies', () => {
  const c = svalCase(ref.sval.find((row) => { const x = svalCase(row); return x.model === 'fixed' && x.err === null && x.set.name === 'bcg' && x.level === 0.95 && x.small; }));
  assert.ok(Math.abs(c.k - P.qtUpper(0.025, 12)) < 1e-10, 'values$k is qt(0.975, 12) = ' + c.k);
  assert.equal(P.svalue(opts(c, { q: c.q })).k, 13);
});

test('an S-value is a root: at that selection ratio the corrected estimate (or interval limit) is q', () => {
  let n = 0;
  for (const name of ['bcg', 'raudenbush1985', 'bangertdrowns2004', 'synclus', 'synneg']) {
    const s = ref.sets.find((x) => x.name === name);
    for (const modelType of ['robust', 'fixed']) for (const q of [0, 0.05, -0.05]) {
      const o = { yi: s.yi, vi: s.vi, cluster: s.cluster || undefined, modelType, q };
      let r;
      try { r = P.svalue(o); } catch (e) { assert.equal(e.code, 'q-side'); continue; }
      const sign = r.favorPositive ? 1 : -1;
      if (r.estimate.status === 'ok') { const m = P.meta(Object.assign({}, o, { selectionRatio: r.estimate.value })); assert.ok(Math.abs(m.stats.estimate - q) < 1e-9, `${name} estimate ${m.stats.estimate}`); n++; }
      if (r.ci.status === 'ok') {
        const m = P.meta(Object.assign({}, o, { selectionRatio: r.ci.value }));
        const limit = sign > 0 ? m.stats.ciLower : m.stats.ciUpper;
        assert.ok(Math.abs(limit - q) < 1e-9, `${name} ${modelType} limit ${limit} at ${r.ci.value}`); n++;
      }
    }
  }
  assert.ok(n >= 12, 'roots checked ' + n);
});

test('E-value of a pooled log risk ratio and its interval: EValue::evalues.RR', () => {
  const pb = new F.AdvancedPublicationBias();
  for (const [est, lo, hi, thr, point, ciLo, ciHi] of ref.ev) {
    const e = pb._eValueFromLimits(est, lo, hi, thr);
    note('evalues.RR (point)', rel(e.point, point));
    assert.ok(rel(e.point, point) < 1e-12, `point ${e.point} ${point}`);
    const rci = ciLo !== null ? ciLo : ciHi;
    note('evalues.RR (interval limit)', rel(e.ci, rci));
    assert.ok(rel(e.ci, rci) < 1e-12, `interval ${e.ci} ${rci}`);
  }
});

test('the HTA engine returns the corrected estimate (it used to return the unadjusted one)', () => {
  const pb = new F.AdvancedPublicationBias();
  const s = ref.sets.find((x) => x.name === 'bangertdrowns2004');
  const data = s.yi.map((y, i) => ({ effect: y, se: Math.sqrt(s.vi[i]) }));
  const r = pb.mathurVanderWeele(data, { selectionRatio: 4 });
  const c = metaCase(ref.meta.find((row) => { const x = metaCase(row); return x.set === s && x.fav && x.model === 'robust' && x.small && x.alpha === 0.05 && x.level === 0.95 && x.tails === 1 && x.eta === 4; }));
  assert.ok(Math.abs(r.publicationBias.corrected.estimate - c.stats[0]) < 1e-4);
  assert.ok(Math.abs(r.sensitivityAnalysis.adjustedForSelection - c.stats[0]) < 1e-4);
  assert.ok(r.sensitivityAnalysis.adjustedForSelection < r.publicationBias.uncorrected.estimate - 0.05, 'the correction moves the estimate');
  assert.ok(Math.abs(r.publicationBias.worstCase.estimate - c.worst[0]) < 1e-4);
  assert.equal(r.publicationBias.kAffirmative, c.kA);
  assert.equal(r.publicationBias.sValue.estimate.status, 'not-possible');
  assert.equal(r.publicationBias.sValue.ci.status, 'not-possible');
  assert.ok(r.eValueCorrected.point < r.eValue.point && r.eValueCorrected.point > 1);
  assert.equal(r.sensitivityContour.length, 14);
  assert.match(r.publicationBias.rCode, /pubbias_meta\(yi = yi, vi = vi, selection_ratio = 4/);
  // a selection ratio of 1 is "no selection": corrected equals uncorrected
  const r1 = pb.mathurVanderWeele(data);
  assert.equal(r1.publicationBias.corrected.estimate, r1.publicationBias.uncorrected.estimate);
  // nothing to correct with: the engine says why instead of returning the unadjusted estimate as "adjusted"
  const none = pb.mathurVanderWeele([{ effect: 0.1, se: 0.2 }, { effect: 0.05, se: 0.2 }, { effect: -0.1, se: 0.3 }], { selectionRatio: 4 });
  assert.match(none.publicationBias.error, /no affirmative studies/);
  assert.ok(Number.isNaN(none.sensitivityAnalysis.adjustedForSelection));
});

test('clusters: effects from the same study are allowed for by the robust model', () => {
  const s = ref.sets.find((x) => x.name === 'synclus');
  const a = P.meta({ yi: s.yi, vi: s.vi, cluster: s.cluster, selectionRatio: 4 }), b = P.meta({ yi: s.yi, vi: s.vi, selectionRatio: 4 });
  assert.equal(a.stats.estimate, b.stats.estimate);
  assert.ok(a.stats.df < b.stats.df && a.stats.se !== b.stats.se);
});

test('report', () => {
  if (process.env.MV_REPORT) for (const k of Object.keys(report).sort()) console.log(`${k} | ${report[k].n} | ${report[k].max.toExponential(1)}`);
});
