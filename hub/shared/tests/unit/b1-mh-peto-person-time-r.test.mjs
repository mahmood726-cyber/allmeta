// mh-peto/person-time.js against meta 8.3-0 metainc() and metafor 4.8-0 rma.mh() on 40 data sets
// (mh-peto/validate/person-time-reference.R -> person-time-reference.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const M = require(path.join(root, 'mh-peto/person-time.js'));
const fx = JSON.parse(fs.readFileSync(path.join(root, 'mh-peto/validate/person-time-reference.json'), 'utf8'));
const S = Object.fromEntries(fx.sets.map((s) => [s.id, s]));
const rowsOf = (s) => s.e1.map((_, i) => ({ e1: s.e1[i], t1: s.t1[i], e2: s.e2[i], t2: s.t2[i] }));
const ITER = new Set(['REML', 'ML', 'PM', 'EB']); // metafor finds these by iteration with a stopping rule

function tally() {
  const m = {};
  return { rec(name, a, b, where) { const d = a === b ? 0 : Math.abs(a - b) / Math.max(1e-300, Math.abs(a)); const o = m[name] = m[name] || { n: 0, d: 0, w: '' }; o.n++; if (!(d <= o.d)) { o.d = d; o.w = where; } return d; },
    print(t) { for (const [k, v] of Object.entries(m)) t.diagnostic(`${k}: n = ${v.n}, largest relative difference = ${v.d.toExponential(2)} (${v.w})`); }, m };
}
// Newton step of the (restricted) likelihood score, relative to tau2: 0 at the exact optimum.
function relStep(y, v, t, reml) {
  const w = v.map((x) => 1 / (x + t)), sw = w.reduce((a, b) => a + b, 0), mu = w.reduce((a, b, i) => a + b * y[i], 0) / sw, sw2 = w.reduce((a, b) => a + b * b, 0);
  const g = w.reduce((a, b, i) => a + b * b * (y[i] - mu) ** 2, 0) - (reml ? sw - sw2 / sw : sw);
  const info = reml ? sw2 - 2 * w.reduce((a, b) => a + b ** 3, 0) / sw + (sw2 / sw) ** 2 : sw2;
  return Math.abs(g / info) / t;
}

test('the fixture is the output of the committed R script: versions, 40 data sets, every fit present and none failed', () => {
  assert.match(fx.versions.meta, /^8\.3[.-]0$/); assert.match(fx.versions.metafor, /^4\.8[.-]0$/);
  assert.equal(fx.sets.length, 40); assert.equal(fx.fits.filter((f) => f.error).length, 0);
  const variants = new Set(fx.fits.map((f) => f.id + '|' + f.drop));
  assert.equal(fx.fits.length, variants.size * 6 * 8);
  assert.ok(fx.sets.some((s) => s.e1.some((e, i) => e === 0 && s.e2[i] === 0)), 'studies with no events in either group are covered');
  assert.match(fs.readFileSync(path.join(root, 'mh-peto/validate/person-time-reference.R'), 'utf8'), /metainc\(e1, t1, e2, t2/);
});

test('study estimates, Mantel-Haenszel, Cochran and inverse variance common effect, Q, I2, H equal metainc()', (t) => {
  const T = tally(); let refused = 0;
  for (const f of fx.fits) {
    if (f.tau !== 'REML') continue;
    const where = [f.id, f.drop ? 'drop00' : 'all', f.sm, f.method].join(' ');
    let r;
    try { r = M.fit(rowsOf(S[f.id]), { sm: f.sm, method: f.method, tau: 'DL', dropDoubleZero: f.drop }); }
    catch (e) { // the page refuses where R prints a non-finite common estimate (no events at all in one group)
      assert.ok(typeof f.TEc === 'string' || f.TEc === null || typeof f.seTEc === 'string' || f.seTEc === null, where + ': page refused but R is finite: ' + e.message);
      refused++; continue;
    }
    assert.equal(r.k, f.k, where);
    if (f.kMH !== null) assert.equal(r.kMH, f.kMH, where);
    const used = r.studies.filter((s) => s.included);
    used.forEach((s, i) => { T.rec('study TE', f.TE[i], s.te, where); T.rec('study seTE', f.seTE[i], s.se, where); assert.equal(s.incr, f.incr[i], where); if (f.wc[i] !== null) T.rec('common weight', f.wc[i], s.wCommon, where); });
    T.rec('common TE', f.TEc, r.common.te, where); T.rec('common seTE', f.seTEc, r.common.se, where);
    T.rec('common lower', f.lowerc, r.common.lower, where); T.rec('common upper', f.upperc, r.common.upper, where);
    T.rec('common z', f.zc, r.common.stat, where); T.rec('common p', f.pc, r.common.p, where);
    T.rec('Q', f.Q, r.Q, where);
    if (f.pQ !== null) { T.rec('p of Q', f.pQ, r.pQ, where); T.rec('I2', f.I2, r.I2, where); T.rec('H', f.H, r.H, where); }
  }
  T.print(t); t.diagnostic(`refused where R is not finite: ${refused}`);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-11, `${k} ${v.d} ${v.w}`);
  assert.ok(T.m['common TE'].n >= 280);
});

test('Mantel-Haenszel estimate and test equal metafor::rma.mh(measure = "IRR" / "IRD")', (t) => {
  const T = tally();
  for (const f of fx.mhf) {
    const where = [f.id, f.drop ? 'drop00' : 'all', f.sm, f.correct].join(' ');
    assert.ok(!f.error, where);
    if (f.beta === null) { assert.throws(() => M.fit(rowsOf(S[f.id]), { sm: f.sm, method: 'MH', dropDoubleZero: f.drop }), /cannot be estimated|no standard error/, where); continue; }
    const r = M.fit(rowsOf(S[f.id]), { sm: f.sm, method: 'MH', tau: 'DL', dropDoubleZero: f.drop });
    T.rec('rma.mh estimate', f.beta, r.common.te, where); T.rec('rma.mh SE', f.se, r.common.se, where);
    T.rec('rma.mh lower', f.lower, r.common.lower, where); T.rec('rma.mh upper', f.upper, r.common.upper, where);
    if (f.sm === 'IRR') { T.rec('MH test', f.MH, f.correct ? r.mhTest.statisticCorrected : r.mhTest.statistic, where); T.rec('MH test p', f.MHp, f.correct ? r.mhTest.pCorrected : r.mhTest.p, where); }
    else assert.equal(r.mhTest, null);
  }
  T.print(t);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-11, `${k} ${v.d} ${v.w}`);
});

test('tau2 and the random-effects model: closed-form estimators equal R to rounding; for iterative ones the page is at the optimum and R is within its stopping rule', (t) => {
  const T = tally(), L = tally(); let pageBetter = 0, both = 0, rBoundaryDust = 0, worstPage = 0, worstR = 0;
  for (const f of fx.fits) {
    if (f.tau2 === null) continue; // one study
    const where = [f.id, f.drop ? 'drop00' : 'all', f.sm, f.method, f.tau].join(' ');
    for (const [j, ci] of [[0, 'classic'], [1, 'HK']]) {
      let r; try { r = M.fit(rowsOf(S[f.id]), { sm: f.sm, method: f.method, tau: f.tau, ci, dropDoubleZero: f.drop }); } catch (e) { continue; }
      const X = ITER.has(f.tau) ? L : T, tag = ITER.has(f.tau) ? 'iterative ' : 'closed-form ';
      if (j === 0) {
        if (f.tau2 < 1e-11 && r.tau2 === 0) { if (f.tau2 > 0) rBoundaryDust++; } else X.rec(tag + 'tau2', f.tau2, r.tau2, where);
        X.rec(tag + 'TE', f.TEr, r.random.te, where);
        X.rec(tag + 'prediction lower', f.lowerp[0], r.predict.lower, where); X.rec(tag + 'prediction upper', f.upperp[0], r.predict.upper, where);
        if (f.wr) r.studies.filter((s) => s.included).forEach((s, i) => X.rec(tag + 'weight', f.wr[i], s.wRandom, where));
        if ((f.tau === 'ML' || f.tau === 'REML') && f.tau2 > 1e-11 && r.tau2 > 0) {
          const u = r.studies.filter((s) => s.included), y = u.map((s) => s.te), v = u.map((s) => s.se ** 2);
          const sp = relStep(y, v, r.tau2, f.tau === 'REML'), sr = relStep(y, v, f.tau2, f.tau === 'REML');
          both++; if (sp <= sr) pageBetter++; worstPage = Math.max(worstPage, sp); worstR = Math.max(worstR, sr);
        }
      }
      X.rec(tag + 'seTE ' + ci, f.seTEr[j], r.random.se, where); X.rec(tag + 'lower ' + ci, f.lowerr[j], r.random.lower, where);
      X.rec(tag + 'upper ' + ci, f.upperr[j], r.random.upper, where); X.rec(tag + 'statistic ' + ci, f.statr[j], r.random.stat, where); X.rec(tag + 'p ' + ci, f.pr[j], r.random.p, where);
    }
  }
  T.print(t); L.print(t);
  t.diagnostic(`ML/REML optimum: remaining Newton step relative to tau2, page ${worstPage.toExponential(2)}, R ${worstR.toExponential(2)}; page at least as close in ${pageBetter} of ${both}; R left a positive tau2 below 1e-11 where the optimum is 0 in ${rBoundaryDust} fits`);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-10, `${k} ${v.d} ${v.w}`);
  for (const [k, v] of Object.entries(L.m)) assert.ok(v.d < 5e-5, `${k} ${v.d} ${v.w}`);
  assert.ok(worstPage < 1e-10, 'page tau2 is at the likelihood optimum');
  assert.ok(pageBetter >= 0.95 * both);
});

test('studies with no events in either group: kept as metainc does, with a note; the option leaves them out (R with subset)', () => {
  const rows = [{ e1: 0, t1: 100, e2: 0, t2: 110 }, { e1: 3, t1: 200, e2: 6, t2: 190 }, { e1: 0, t1: 150, e2: 2, t2: 160 }, { e1: 5, t1: 300, e2: 0, t2: 310 }, { e1: 7, t1: 120.5, e2: 9, t2: 100 }];
  const a = M.fit(rows, { sm: 'IRR' });
  assert.equal(a.k, 5); assert.equal(a.kMH, 3);
  assert.ok(Math.abs(a.studies[0].te - Math.log(110 / 100)) < 1e-15, 'the kept study estimate is person-time 2 / person-time 1');
  assert.ok(a.notes.some((n) => /no events in either group/.test(n) && /says nothing about the rates/.test(n)));
  const b = M.fit(rows, { sm: 'IRR', dropDoubleZero: true });
  assert.equal(b.k, 4); assert.equal(b.kAll, 5); assert.equal(b.studies[0].included, false);
  assert.equal(b.common.te, a.common.te, 'no weight in the Mantel-Haenszel estimate either way');
  assert.notEqual(b.Q, a.Q);
  assert.deepEqual(M.fit(rows.slice(1), { sm: 'IRR' }).random, b.random);
});

test('input reading and refusals', () => {
  const p = M.parse('study, e1, t1, e2, t2\n# note\nA, 3, 200, 6, 190\nB; 0; 150.5; 2; 160\nC\t5\t300\t0\t310\n');
  assert.equal(p.errors.length, 0); assert.equal(p.rows.length, 3); assert.deepEqual(p.rows[1], { label: 'B', e1: 0, t1: 150.5, e2: 2, t2: 160 });
  const bad = M.parse('A, 3, 200, 6\nB, 2.5, 100, 1, 100\nC, 1, 0, 1, 100\nD, 1, 1e2, 0x10, 5\nE, -1, 10, 1, 10\nF, 1, 10, 1, 10');
  assert.equal(bad.rows.length, 1); assert.equal(bad.errors.length, 5);
  assert.match(bad.errors[0].message, /needs 5 values/); assert.match(bad.errors[1].message, /whole numbers/); assert.match(bad.errors[2].message, /greater than 0/); assert.match(bad.errors[3].message, /not a plain number/);
  assert.equal(M.parse(M.EXAMPLE).rows.length, 7);
  assert.throws(() => M.fit([{ e1: 1, t1: 10, e2: 1, t2: 10 }], { sm: 'IRD', method: 'Cochran' }), /not available for IRD/);
  assert.throws(() => M.fit([{ e1: 1, t1: 10, e2: 1, t2: 10 }], { sm: 'IRSD', method: 'MH' }), /not available for IRSD/);
  assert.throws(() => M.fit([{ e1: 0, t1: 10, e2: 1, t2: 10 }, { e1: 0, t1: 5, e2: 2, t2: 9 }], { sm: 'IRR' }), /no events at all in group 1/);
  assert.throws(() => M.fit([{ e1: 0, t1: 10, e2: 0, t2: 10 }], { sm: 'IRR', dropDoubleZero: true }), /No study is left/);
  assert.throws(() => M.fit([{ e1: 1.5, t1: 10, e2: 1, t2: 10 }], {}), /not valid/);
  assert.throws(() => M.fit([{ e1: 1, t1: 10, e2: 1, t2: 10 }], { tau: 'XX' }), /Unknown tau/);
});

test('example equals the printed meta result; R code and CSV; the page mounts the panel outside autosave', () => {
  const rows = M.parse(M.EXAMPLE).rows, lc = S.lungcancer;
  assert.deepEqual(rows.map((r) => r.e1), lc.e1); assert.deepEqual(rows.map((r) => r.t2), lc.t2);
  const r = M.fit(rows, { sm: 'IRR', method: 'MH', tau: 'DL', ci: 'HK' });
  const f = fx.fits.find((x) => x.id === 'lungcancer' && x.sm === 'IRR' && x.method === 'MH' && x.tau === 'DL' && !x.drop);
  assert.ok(Math.abs(r.common.te - f.TEc) < 1e-13); assert.ok(Math.abs(r.random.lower - f.lowerr[1]) < 1e-12);
  const code = M.rCall(rows, { sm: 'IRR', method: 'MH', tau: 'REML', ci: 'HK', dropDoubleZero: true });
  assert.match(code, /metainc\(e1, t1, e2, t2, studlab = study, data = dat, sm = "IRR", method = "MH"/); assert.match(code, /method\.random\.ci = "HK"/);
  assert.match(code, /subset\(dat, !\(e1 == 0 & e2 == 0\)\)/); assert.match(code, /"British Doctors"/); assert.match(code, /rma\.mh\(x1i = e1, t1i = t1/);
  assert.doesNotMatch(M.rCall(rows, { sm: 'IRSD' }), /rma\.mh/);
  const csv = M.csv(M.fit([{ label: '=cmd, "x"', e1: 1, t1: 10, e2: 2, t2: 10 }, { e1: 3, t1: 10, e2: 2, t2: 12 }], {})).split('\n');
  assert.equal(csv[0].split(',').length, 16); assert.ok(csv[1].startsWith('study,"\'=cmd, ""x"""'), csv[1]);
  assert.ok(csv.some((l) => l.startsWith('Mantel-Haenszel test')));
  const html = fs.readFileSync(path.join(root, 'mh-peto/index.html'), 'utf8');
  assert.match(html, /<section id="mh-pt"/); assert.match(html, /<script src="random-effects.js"><\/script>\n<script src="person-time.js"><\/script>/);
  assert.match(html, /:not\(\[id\^="mhpt-"\]\)/);
});

// One study, meta 8.3-0: metainc(0, 100, 6, 120, sm = "IRR", method = "Inverse", prediction = TRUE) reports Q = 0 and
// seTE.predict = NA. Rounding in the weighted mean must not show as "Q 9.156e-32", and the CSV must not carry a
// prediction standard error where there is no prediction interval.
test('one study: Q is exactly 0 and the prediction interval has no standard error, as metainc reports', () => {
  for (const sm of ['IRR', 'IRD', 'IRSD']) {
    const r = M.fit([{ e1: 0, t1: 100, e2: 6, t2: 120 }], { sm, method: 'Inverse' });
    assert.equal(r.Q, 0, sm); assert.ok(Number.isNaN(r.predict.se), sm + ' ' + r.predict.se); assert.ok(Number.isNaN(r.predict.lower));
    const line = M.csv(r).split('\n').find((l) => l.startsWith('prediction interval'));
    assert.equal(line.split(',').slice(6, 10).join(','), ',NA,NA,NA', sm);
  }
  const two = M.fit([{ e1: 3, t1: 90, e2: 7, t2: 110 }, { e1: 14, t1: 400, e2: 9, t2: 380 }], { sm: 'IRR' });
  assert.ok(two.predict.se > 0 && two.Q > 0);
});
