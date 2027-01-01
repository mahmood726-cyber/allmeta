// proportion-ma/single-arm.js against meta 8.3-0 metarate() and metamean() on 70 data sets
// (proportion-ma/validate/single-arm-reference.R -> single-arm-reference.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const M = require(path.join(root, 'proportion-ma/single-arm.js'));
const fx = JSON.parse(fs.readFileSync(path.join(root, 'proportion-ma/validate/single-arm-reference.json'), 'utf8'));
const S = Object.fromEntries(fx.sets.map((s) => [s.id, s]));
const rowsOf = (s) => s.type === 'rate' ? s.events.map((e, i) => ({ events: e, time: s.time[i] })) : s.n.map((n, i) => ({ n, mean: s.mean[i], sd: s.sd[i] }));
const ITER = new Set(['REML', 'ML', 'PM', 'EB']);
const val = (x) => x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x;

// Square-root rates (IRS): where a limit is below 0 on the square-root scale meta 8.3-0 squares it (a positive rate,
// possibly above the estimate); the page shows 0. Those values are checked here and kept out of the comparison.
let irsNegative = 0;
function irsBelowZero(sm, onScale, rValue, shown, where) {
  if (sm !== 'IRS' || !(onScale < 0)) return false;
  assert.equal(shown, 0, where + ': a limit below 0 on the square-root scale is shown as 0');
  assert.ok(Math.abs(val(rValue) - onScale * onScale) <= 1e-9 * Math.max(1, onScale * onScale), where + ': R squares the negative limit');
  irsNegative++; return true;
}
function tally() {
  const m = {};
  return { rec(name, a, b, where) { a = val(a); const d = a === b || Math.abs(a - b) < 1e-14 ? 0 : Math.abs(a - b) / Math.max(1e-10, Math.abs(a)); const o = m[name] = m[name] || { n: 0, d: 0, w: '' }; o.n++; if (!(d <= o.d)) { o.d = d; o.w = where; } },
    print(t) { for (const [k, v] of Object.entries(m)) t.diagnostic(`${k}: n = ${v.n}, largest relative difference = ${v.d.toExponential(2)} (${v.w})`); }, m };
}
// (restricted) log-likelihood up to a constant
function logLik(y, v, t, reml) {
  const w = v.map((x) => 1 / (x + t)), sw = w.reduce((a, b) => a + b, 0), mu = w.reduce((a, b, i) => a + b * y[i], 0) / sw;
  return -0.5 * (v.reduce((a, x) => a + Math.log(x + t), 0) + w.reduce((a, b, i) => a + b * (y[i] - mu) ** 2, 0) + (reml ? Math.log(sw) : 0));
}
function relStep(y, v, t, reml) {
  const w = v.map((x) => 1 / (x + t)), sw = w.reduce((a, b) => a + b, 0), mu = w.reduce((a, b, i) => a + b * y[i], 0) / sw, sw2 = w.reduce((a, b) => a + b * b, 0);
  const g = w.reduce((a, b, i) => a + b * b * (y[i] - mu) ** 2, 0) - (reml ? sw - sw2 / sw : sw);
  const info = reml ? sw2 - 2 * w.reduce((a, b) => a + b ** 3, 0) / sw + (sw2 / sw) ** 2 : sw2;
  return Math.abs(g / info) / t;
}

test('the fixture is the output of the committed R script: 70 data sets, 6 measures, 8 estimators', () => {
  assert.match(fx.versions.meta, /^8\.3[.-]0$/);
  assert.equal(fx.sets.length, 70);
  assert.equal(fx.sets.filter((s) => s.type === 'rate').length, 36);
  assert.equal(fx.fits.length, (36 * 4 + 34 * 2) * 8);
  assert.ok(fx.fits.filter((f) => f.error).length <= 1, 'R itself stops in at most one fit');
  assert.ok(fx.sets.some((s) => s.type === 'rate' && s.events.includes(0)), 'studies with no events are covered');
});

test('study estimates and intervals, common effect, Q, I2, H and back-transformed values equal metarate() and metamean()', (t) => {
  const T = tally();
  for (const f of fx.fits) {
    if (f.tau !== 'REML' || f.error) continue;
    const s = S[f.id], where = f.id + ' ' + f.sm;
    const r = M.fit(rowsOf(s), { sm: f.sm, tau: 'DL', studyCi: s.type === 'rate' ? 'NAsm' : 't' });
    assert.equal(r.k, f.k, where); assert.equal(r.studyCi, f.sm === 'MLN' ? 'z' : f.ci, where);
    r.studies.forEach((x, i) => {
      T.rec('study TE', f.TE[i], x.te, where); T.rec('study seTE', f.seTE[i], x.se, where);
      if (f.lower[i] !== null) { T.rec('study lower', f.lower[i], x.lower, where); T.rec('study upper', f.upper[i], x.upper, where); } else assert.ok(Number.isNaN(x.lower), where);
      if (s.type === 'rate') assert.equal(x.incr, f.incr[i], where);
      T.rec('common weight', f.wc[i], x.wCommon, where);
    });
    T.rec('common TE', f.TEc, r.common.te, where); T.rec('common seTE', f.seTEc, r.common.se, where); T.rec('common lower', f.lowerc, r.common.lower, where); T.rec('common upper', f.upperc, r.common.upper, where);
    T.rec('Q', f.Q, r.Q, where);
    if (f.pQ !== null) { T.rec('p of Q', f.pQ, r.pQ, where); T.rec('I2', f.I2, r.I2, where); T.rec('H', f.H, r.H, where); }
    if (s.type === 'rate') T.rec('harmonic mean time', f.hm, r.harmonicMeanTime, where);
    ['common', 'commonLower', 'commonUpper'].forEach((key, j) => { if (!irsBelowZero(f.sm, [r.common.te, r.common.lower, r.common.upper][j], f.bt[j], r.display[key], where)) T.rec('back-transformed common', f.bt[j], r.display[key], where); });
  }
  for (const a of fx.alt) {
    const s = S[a.id], where = a.id + ' ' + a.sm + ' ' + a.ci;
    const r = M.fit(rowsOf(s), { sm: a.sm, tau: 'DL', studyCi: a.ci });
    r.studies.forEach((x, i) => { T.rec('study lower, ' + a.ci, a.lower[i], x.lower, where); T.rec('study upper, ' + a.ci, a.upper[i], x.upper, where); });
  }
  T.print(t);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-10, `${k} ${v.d} ${v.w}`);
  assert.ok(T.m['study upper, Poisson'].n > 500);
});

test('tau2, random effects and prediction interval: closed-form estimators equal R; iterative ones are at the optimum, R within its stopping rule', (t) => {
  const T = tally(), L = tally(); let both = 0, pageBetter = 0, worstPage = 0, worstR = 0, dust = 0, rFailed = 0; const rLower = [];
  for (const f of fx.fits) {
    const s = S[f.id], where = f.id + ' ' + f.sm + ' ' + f.tau;
    if (f.error) { // R stopped; the page still gives an estimate at the optimum
      const r = M.fit(rowsOf(s), { sm: f.sm, tau: f.tau }), y = r.studies.map((x) => x.te), v = r.studies.map((x) => x.se ** 2);
      assert.ok(r.tau2 === 0 || relStep(y, v, r.tau2, f.tau === 'REML') < 1e-9, where); rFailed++; continue;
    }
    if (f.tau2 === null) continue;
    const X = ITER.has(f.tau) ? L : T, tag = ITER.has(f.tau) ? 'iterative ' : 'closed-form ';
    if (f.tau === 'ML' || f.tau === 'REML') { // R must never be at a higher likelihood than the page; where it is clearly lower, R stopped at a wrong value
      const r0 = M.fit(rowsOf(s), { sm: f.sm, tau: f.tau }), y = r0.studies.map((x) => x.te), v = r0.studies.map((x) => x.se ** 2);
      const lp = logLik(y, v, r0.tau2, f.tau === 'REML'), lr = logLik(y, v, f.tau2, f.tau === 'REML');
      assert.ok(lp >= lr - 1e-9, where + ': page log-likelihood ' + lp + ' below R ' + lr);
      if (lp > lr + 1e-6) { rLower.push(`${where}: R tau2 ${f.tau2} (logLik ${lr.toFixed(4)}), page tau2 ${r0.tau2} (logLik ${lp.toFixed(4)})`); continue; }
    }
    for (const [j, ci] of [[0, 'classic'], [1, 'HK']]) {
      const r = M.fit(rowsOf(s), { sm: f.sm, tau: f.tau, ci });
      if (j === 0) {
        if (f.tau2 < 1e-11 * Math.max(1, f.seTEc ** 2 * 1e11) && r.tau2 === 0) { if (f.tau2 > 0) dust++; } else X.rec(tag + 'tau2', f.tau2, r.tau2, where);
        X.rec(tag + 'TE', f.TEr, r.random.te, where); X.rec(tag + 'prediction lower', f.lowerp[0], r.predict.lower, where); X.rec(tag + 'prediction upper', f.upperp[0], r.predict.upper, where);
        if (f.wr) r.studies.forEach((x, i) => X.rec(tag + 'weight', f.wr[i], x.wRandom, where));
        // R lists the random-effects estimate once per interval method, so the last four entries are the limits
        const nb = f.bt.length; const scale = { random: r.random.te, randomLower: r.random.lower, randomUpper: r.random.upper, predictLower: r.predict.lower, predictUpper: r.predict.upper };
        [['random', 3], ['randomLower', nb - 4], ['randomUpper', nb - 3], ['predictLower', nb - 2], ['predictUpper', nb - 1]].forEach(([key, q]) => { if (f.bt[q] !== null && !irsBelowZero(f.sm, scale[key], f.bt[q], r.display[key], where)) X.rec(tag + 'back-transformed', f.bt[q], r.display[key], where); });
        if ((f.tau === 'ML' || f.tau === 'REML') && f.tau2 > 0 && r.tau2 > 0) {
          const y = r.studies.map((x) => x.te), v = r.studies.map((x) => x.se ** 2), sp = relStep(y, v, r.tau2, f.tau === 'REML'), sr = relStep(y, v, f.tau2, f.tau === 'REML');
          both++; if (sp <= sr) pageBetter++; worstPage = Math.max(worstPage, sp); worstR = Math.max(worstR, sr);
        }
      }
      X.rec(tag + 'seTE ' + ci, f.seTEr[j], r.random.se, where); X.rec(tag + 'lower ' + ci, f.lowerr[j], r.random.lower, where); X.rec(tag + 'upper ' + ci, f.upperr[j], r.random.upper, where);
    }
  }
  T.print(t); L.print(t);
  t.diagnostic(`IRS limits below 0 on the square-root scale (page 0, R the square of the negative limit): ${irsNegative}`);
  assert.ok(irsNegative > 0, 'the corpus contains square-root-scale limits below 0');
  t.diagnostic(`ML/REML optimum: remaining Newton step relative to tau2, page ${worstPage.toExponential(2)}, R ${worstR.toExponential(2)}; page at least as close in ${pageBetter} of ${both}; R left tau2 dust where the optimum is 0 in ${dust} fits; R stopped without a result in ${rFailed}`);
  t.diagnostic(`R stopped at a lower likelihood than the page in ${rLower.length} ML/REML fits: ${rLower.join(' | ')}`);
  assert.ok(rLower.length <= 3);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-10, `${k} ${v.d} ${v.w}`);
  for (const [k, v] of Object.entries(L.m)) assert.ok(v.d < 1e-4, `${k} ${v.d} ${v.w}`);
  assert.ok(worstPage < 1e-9); assert.ok(pageBetter >= 0.95 * both);
});

test('input reading, refusals, back-transformation, R code and CSV', () => {
  const p = M.parse('study, events, time\nA, 3, 200\nB; 0; 150.5\nC\t5\t300\n', 'rate');
  assert.equal(p.errors.length, 0); assert.deepEqual(p.rows[1], { label: 'B', events: 0, time: 150.5 });
  const bad = M.parse('A, 3\nB, 2.5, 100\nC, 4, 0\nD, 1e1, 0x10\nE, 2, 30', 'rate');
  assert.equal(bad.rows.length, 1); assert.deepEqual(bad.errors.map((e) => e.line), [1, 2, 3, 4]);
  const badm = M.parse('A, 10, 5, 0\nB, 0, 5, 1\nC, 10, x, 1\nD, 12, -3, 2', 'mean');
  assert.equal(badm.rows.length, 1); assert.match(badm.errors[0].message, /SD must be greater than 0/); assert.match(badm.errors[1].message, /n must be a whole number/);
  assert.throws(() => M.fit(badm.rows, { sm: 'MLN' }), /log mean \(MLN\) needs every mean to be greater than 0/);
  assert.throws(() => M.fit([], { sm: 'IR' }), /No study/); assert.throws(() => M.fit([{ events: 1, time: 1 }], { sm: 'XX' }), /Unknown summary measure/);
  assert.throws(() => M.parse('', 'other'), /type must be/);
  assert.equal(M.backtransform(-0.1, 'IR'), 0); assert.equal(M.backtransform(0.01, 'IRFT', 100), 0); assert.equal(M.backtransform(3, 'IRS'), 9);
  for (const type of ['rate', 'mean']) { const e = M.parse(M.EXAMPLES[type], type); assert.equal(e.errors.length, 0); assert.ok(e.rows.length >= 5); }
  assert.deepEqual(M.parse(M.EXAMPLES.rate, 'rate').rows.map((r) => r.events), S.smoking_smokers.events);
  assert.deepEqual(M.parse(M.EXAMPLES.mean, 'mean').rows.map((r) => r.sd), S.Fleiss1993cont_psyc.sd);
  const rows = M.parse(M.EXAMPLES.rate, 'rate').rows;
  const code = M.rCall(rows, { sm: 'IRFT', tau: 'REML', ci: 'HK', studyCi: 'Poisson', scale: 1000 });
  assert.match(code, /metarate\(events, time, studlab = study, data = dat, sm = "IRFT", method\.ci = "Poisson"/); assert.match(code, /irscale = 1000/); assert.match(code, /"British Doctors"/);
  assert.match(M.rCall(M.parse(M.EXAMPLES.mean, 'mean').rows, { sm: 'MRAW', tau: 'DL' }), /metamean\(n, mean, sd, studlab = study, data = dat, sm = "MRAW", method\.ci = "t"/);
  const csv = M.csv(M.fit([{ label: '=x,"y"', events: 0, time: 10 }, { events: 3, time: 12 }], { sm: 'IRLN' })).split('\n');
  assert.ok(csv[1].startsWith('study,"\'=x,""y""",0,10,'), csv[1]); assert.ok(csv[1].endsWith('0.5 added,events per unit of person-time'), csv[1]); assert.equal(csv[0].split(',').length, csv[2].split(',').length);
  const html = fs.readFileSync(path.join(root, 'proportion-ma/index.html'), 'utf8');
  assert.match(html, /<section id="alm-single" data-alm-noautosave/); assert.match(html, /<script src="single-arm.js"><\/script>/);
  assert.ok(html.indexOf('<script src="../shared/upper-tail.js">') < html.indexOf('<script src="single-arm.js">'));
});

// meta 8.3-0: metamean(c(1, 20, 2, 50), c(4, 5, 6, 5.5), c(1, 2, 1.5, 0.8), sm = "MRAW", method.ci = "t") gives the study with
// n = 1 a normal interval (a t interval has no degrees of freedom there); the other studies keep t with n - 1 df.
test('raw mean, t study intervals: a study with n = 1 gets the normal interval, as metamean does, and the fit says so', () => {
  const rows = [[1, 4, 1], [20, 5, 2], [2, 6, 1.5], [50, 5.5, 0.8]].map(([n, mean, sd]) => ({ n, mean, sd }));
  const R = { lower: [2.0400360154599464, 4.0639711871601607, -7.4769652981406285, 5.2726425156034162], upper: [5.9599639845400532, 5.9360288128398393, 19.476965298140627, 5.7273574843965838] };
  const r = M.fit(rows, { sm: 'MRAW', tau: 'DL', studyCi: 't' });
  r.studies.forEach((x, i) => { assert.ok(Math.abs(x.lower - R.lower[i]) < 1e-12, 'lower ' + i + ': ' + x.lower); assert.ok(Math.abs(x.upper - R.upper[i]) < 1e-12, 'upper ' + i + ': ' + x.upper); });
  assert.ok(r.notes.some((n) => /n = 1/.test(n) && /normal/.test(n)), r.notes.join(' | '));
  const one = M.fit([{ n: 1, mean: 3.4, sd: 1.1 }], { sm: 'MRAW', studyCi: 't' });  // metamean(1, 3.4, 1.1): 1.2440396170059409 to 5.5559603829940585
  assert.ok(Math.abs(one.studies[0].lower - 1.2440396170059409) < 1e-12 && Math.abs(one.studies[0].upper - 5.5559603829940585) < 1e-12);
  assert.ok(!M.fit(rows.slice(1), { sm: 'MRAW', studyCi: 't' }).notes.some((n) => /n = 1/.test(n)), 'no note without such a study');
  assert.ok(!M.fit(rows, { sm: 'MRAW', studyCi: 'z' }).notes.some((n) => /n = 1/.test(n)), 'no note when z was asked for');
});

// One study: metarate() and metamean() report Q = 0 exactly; rounding in the weighted mean must not show as "Q 1.171e-31".
test('one study: Q is exactly 0, as R reports it', () => {
  assert.equal(M.fit([{ events: 7, time: 130.5 }], { sm: 'IR' }).Q, 0);
  assert.equal(M.fit([{ n: 12, mean: 3.4, sd: 1.1 }], { sm: 'MRAW' }).Q, 0);
  assert.match(M.csv(M.fit([{ events: 7, time: 130.5 }], { sm: 'IR' })), /Q 0; df 0; p NA/);
});
