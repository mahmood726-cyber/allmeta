'use strict';
// B8: metafor::escalc pre-post change measures (SMCC/SMCR/SMCRH/SMCRP/SMCRPH/CLESCN/AUCCN/ROMC/CVRC/VRC), every
// vtype, correct TRUE/FALSE, against fixtures from tests/fixtures/prepost-escalc-oracle.R (R 4.5.1, metafor 4.8-0).
// Fails on main (prepost-escalc.js does not exist there). Run: node --test effect-size-converter/tests/prepost-escalc.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../prepost-escalc.js');
const oracle = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/prepost-escalc-oracle.json'), 'utf8'));
// |js - R| <= tol * max(1, |R|) for every output. tol = 1e-10, except the two large-n inputs (ni = 5000, 250000):
// there R's own Hedges factor exp(lgamma(m/2) - lgamma((m-1)/2)) loses ~eps * lgamma(m/2) (about 2e-10 at
// ni = 250000; see the cmi test below, where this page's factor matches the asymptotic series to 4e-16), and the
// UB variance 1 - (m-2)/(m c^2) cancels that error up by a factor ~ m. So ni >= 5000: 1e-9, and 1e-6 for vtype UB.
const tolOf = c => c.inputs.ni < 5000 ? 1e-10 : c.vtype === 'UB' ? 1e-6 : 1e-9;
const KEYS = [['yi', 'yi'], ['vi', 'vi'], ['sei', 'sei'], ['lb', 'ci_lb'], ['ub', 'ci_ub']];

test('oracle covers every measure and vtype, with R and refusal cases', () => {
  assert.ok(oracle.cases.length > 900);
  for (const [m, M] of Object.entries(api.MEASURES))
    for (const v of M.vtypes) assert.ok(oracle.cases.some(c => c.measure === m && c.vtype === v && c.yi !== undefined && c.yi !== null), m + ' ' + v);
});

test('matches metafor::escalc where R gives a finite estimate and positive variance; refuses everywhere else', () => {
  let compared = 0, refused = 0, maxRel = 0, maxLarge = 0;
  const bad = [];
  for (const c of oracle.cases) {
    const rOk = c.error === undefined && c.yi !== null && c.vi !== null && c.vi > 0;
    let res, err;
    try { res = api.compute(c.measure, c.inputs, { vtype: c.vtype, correct: c.correct }); }
    catch (e) { if (!(e instanceof RangeError)) throw e; err = e; }
    const tag = `${c.measure}/${c.vtype}/correct=${c.correct} ${JSON.stringify(c.inputs)}`;
    if (!rOk) { if (!err) bad.push('should refuse: ' + tag + ' (R: ' + (c.error || 'yi/vi NA or vi <= 0') + ')'); else refused++; continue; }
    if (err) { bad.push('refused but R computes: ' + tag + ': ' + err.message); continue; }
    for (const [k, rk] of KEYS) {
      const d = Math.abs(res[k] - c[rk]) / Math.max(1, Math.abs(c[rk]));
      if (c.inputs.ni < 5000) maxRel = Math.max(maxRel, d); else maxLarge = Math.max(maxLarge, d);
      if (!(d <= tolOf(c))) bad.push(`${tag} ${k}: js ${res[k]} R ${c[rk]} (scaled diff ${d})`);
    }
    compared++;
  }
  console.log(`compared ${compared}, refused ${refused}, max scaled diff ${maxRel} (ni < 5000), ${maxLarge} (ni >= 5000)`);
  assert.deepEqual(bad, []);
  assert.ok(compared > 600 && refused > 100);
});

test('vtypes escalc rejects for a measure are refused', () => {
  const x = { m1i: 10, m2i: 7, sd1i: 3, sd2i: 2.5, ni: 20, ri: 0.5 };
  assert.throws(() => api.compute('SMCRH', x, { vtype: 'UB' }), /vtype/);
  assert.throws(() => api.compute('SMCRP', x, { vtype: 'LS2' }), /vtype/);
  assert.throws(() => api.compute('ROMC', x, { vtype: 'AV' }), /vtype/);
  assert.throws(() => api.compute('SMCR', { ...x, ni: 12.5 }), /whole number/);
});

test('R script re-runs escalc with the same measure, vtype and correction', () => {
  const r = api.compute('SMCR', { m1i: 10, m2i: 7, sd1i: 3, ni: 20, ri: 0.5 }, { vtype: 'UB', correct: false });
  const s = api.rScript(r);
  assert.match(s, /metafor::escalc\(measure = "SMCR", m1i = 10, m2i = 7, sd1i = 3, ni = 20, ri = 0.5, correct = FALSE, vtype = "UB"\)/);
  assert.match(s, /gsl/);
  assert.match(s, /check\("pre-post SMCR vi", as.numeric\(pp_e\$vi\), /);
});

test('Hedges factor is exact at large df (R lgamma differences are the less precise side there)', () => {
  for (const m of [4999, 49999, 249999, 2e6]) {
    const series = 1 - 3 / (4 * m) - 7 / (32 * m * m);   // next term O(m^-3)
    assert.ok(Math.abs(api._cmi(m, true) - series) <= 1 / m ** 3 + 4e-16, String(m));
  }
  assert.ok(Math.abs(api._cmi(2, true) - 1 / Math.sqrt(Math.PI)) < 1e-15);   // Gamma(1) / (sqrt(1) Gamma(1/2))
});

test('2F1(1/2, 1/2; 3/2; 1 - r^2) = acos(r) / sqrt(1 - r^2), both branches', () => {
  for (const r of [0.9, 0.6, 0.5, 0.2, 0.02, 1e-4, 1e-6]) {
    const z = 1 - r * r, want = Math.acos(r) / Math.sqrt(z);
    assert.ok(Math.abs(api._hyp2f1Half(1.5, r) - want) < 1e-14 * want, String(r));
  }
});

// Codex (pc2, metafor 5.2-1): metafor 5.0-1 made escalc's default correct = TRUE bias-correct ROMC and CVRC, so a script
// that leaves correct = out disagrees with this page (which follows metafor 4.8-0) under 5.x.
const X6 = { m1i: 24.3, m2i: 19.8, sd1i: 6.1, sd2i: 5.4, ni: 30, ri: 0.62 };
test('R script passes correct = and vtype = explicitly for every measure, vtype and correction', () => {
  for (const [m, M] of Object.entries(api.MEASURES))
    for (const vtype of M.vtypes)
      for (const correct of [true, false]) {
        const r = api.compute(m, X6, { vtype, correct });
        const want = M.correct && correct ? 'TRUE' : 'FALSE';
        const call = api.rScript(r).split('\n').find(l => l.includes('metafor::escalc('));
        assert.ok(call.includes(`correct = ${want}, vtype = "${vtype}")`), `${m}/${vtype}/${correct}: ${call}`);
      }
});

test('ROMC and CVRC: computed uncorrected (metafor 4.8-0), labelled for metafor 5.x, script says correct = FALSE', () => {
  assert.equal(api.METAFOR_VERSION, '4.8-0');
  for (const m of ['ROMC', 'CVRC']) {
    const r = api.compute(m, X6);   // page default
    assert.equal(r.correct, false);
    assert.match(r.note, /metafor 5\.0-1 or later.*correct = FALSE/);
    const s = api.rScript(r);
    assert.match(s, new RegExp(`metafor::escalc\\(measure = "${m}", .*, correct = FALSE, vtype = "LS"\\)`));
    assert.match(s, /## .*metafor 4\.8-0/);
  }
  for (const m of ['SMCC', 'VRC', 'CLESCN']) assert.equal(api.compute(m, X6).note, undefined);
  // the default numbers are unchanged: ROMC = log(m1/m2), CVRC = log(sd1/m1) - log(sd2/m2)
  assert.equal(api.compute('ROMC', X6).yi, Math.log(24.3 / 19.8));
  assert.equal(api.compute('CVRC', X6).yi, Math.log(6.1 / 24.3) - Math.log(5.4 / 19.8));
});
