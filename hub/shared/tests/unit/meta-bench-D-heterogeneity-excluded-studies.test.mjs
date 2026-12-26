// Test bench: faults registered for R package meta 9.0-0 (register rows 6, 7, 8, 19, 27, 46-48, 67, 101, 108), run
// against the allmeta pages that do the same job. Pins that the pages do not show these faults on the tested inputs:
//   rows 6, 7   heterogeneity intervals (tau^2, I^2, H) must come from the analysed studies only, also when a study
//               is left out or has a missing effect (meta feeds the R_b interval the SEs of every study);
//   row 8       the IQWiG6 Hartung-Knapp rule must be decided on the analysed studies (meta compares with the
//               DerSimonian-Laird interval of all studies, excluded ones included);
//   row 27      the ad hoc correction of the Hartung-Knapp prediction interval is applied when q < 1;
//   rows 46-48  lower limit <= estimate <= upper limit for tau^2, I^2 and H;
//   rows 19, 67 subgroups with a common tau^2 after leaving a study out (meta 8.3-0 stops with an error here);
//   row 108     the tau^2 interval method does not depend on which estimator was chosen first.
// Pages: forest-plot (pooling-options.js), heterogeneity (index.html engine), cumulative-subgroup (extended analysis
// with its exclude column, and subgroup-tests.js). None of them computes R_b, so rows 6, 7, 48 and 101 are pinned
// through the intervals the pages do report.
// Reference: fixtures/meta-bench-D-heterogeneity-excluded-studies.json, made by
// meta-bench-D-heterogeneity-excluded-studies.R with meta 8.3-0 / metafor 4.8-0 (R 4.5.1, webR). "dropped" is
// metagen() on the data set without the study (the correct value); "meta_exclude" / "meta_missing" is what meta
// 8.3-0 returns when the study is passed and excluded or missing (kept to show where meta differs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadEngine } from './p05-heterogeneity-engine.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
const P = require('../../../../forest-plot/pooling-options.js');
const S = require('../../../../cumulative-subgroup/subgroup-tests.js');
const F = JSON.parse(read('hub/shared/tests/fixtures/meta-bench-D-heterogeneity-excluded-studies.json'));
const hetCompute = loadEngine();

// the extended-analysis engine of cumulative-subgroup (inline script #csx-engine)
function loadCsx() {
  const html = read('cumulative-subgroup/index.html');
  const src = html.match(/<script id="csx-engine">([\s\S]*?)<\/script>/)[1];
  const ctx = vm.createContext({}); ctx.window = ctx;
  vm.runInContext(read('shared/ma-core.js'), ctx);
  vm.runInContext(src, ctx, { filename: 'cumulative-subgroup/index.html#csx-engine' });
  return ctx.AlmCsx;
}
const Csx = loadCsx();

const TOL = 1e-7; // REML tau^2 from two different iterations (R stops near 1e-9); closed-form quantities agree far closer
const near = (a, b, what, tol = TOL) => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);
// tau^2 limits: meta takes them from metafor confint(), whose uniroot() stops at its default tolerance (about 1.2e-4);
// the page solves the Q-profile equation to the last bit (checked in qProfileExact below), so the two agree to 3e-4.
const QP = 3e-4;
function qProfileExact(st, lo, hi, what) {
  const genQ = (t) => { let sw = 0, swy = 0; for (const s of st) { const w = 1 / (s.se * s.se + t); sw += w; swy += w * s.est; } const m = swy / sw; let q = 0; for (const s of st) q += (s.est - m) ** 2 / (s.se * s.se + t); return q; };
  const df = st.length - 1, H = globalThis.AlmHetCI;
  if (lo > 0) near(genQ(lo), H.chiSqQuantile(0.975, df), what + ': generalised Q at the lower limit', 1e-9);
  if (hi > 0) near(genQ(hi), H.chiSqQuantile(0.025, df), what + ': generalised Q at the upper limit', 1e-9);
}
const studies = (y, se, skip) => y.map((e, i) => ({ label: 'S' + (i + 1), est: e, se: se[i] })).filter((_, i) => i !== skip - 1);
const CI = { classic: 'classic', HK: 'HK', HK_se: 'HK-se', HK_ci: 'HK-ci', HK_IQWiG6: 'HK-IQWiG6' };

test('provenance: meta 8.3-0, and meta 8.3-0 itself shows the registered faults on these inputs', () => {
  assert.equal(F.provenance.meta, '8.3.0');
  const a = F.rows_6_7;
  // rows 6 and 7 in meta: the R_b limits differ from those of the data set without the study; I^2, H, tau^2 do not
  assert.ok(Math.abs(a.meta_exclude.Rb[2] - a.dropped.Rb[2]) > 0.05, 'row 6 is present in meta 8.3-0');
  assert.ok(Math.abs(a.meta_missing.Rb[1] - a.dropped_missing.Rb[1]) > 0.05, 'row 7 is present in meta 8.3-0');
  // row 8 in meta: the IQWiG6 interval with exclude = 6 differs from the interval of the five analysed studies
  assert.ok(Math.abs(F.row_8['DL|HK-IQWiG6'].meta_exclude[1] - F.row_8['DL|HK-IQWiG6'].dropped[1]) > 0.01, 'row 8 is present in meta 8.3-0');
  assert.match(F.subgroups['DL|classic|common'].meta_exclude.error, /differing number of rows/, 'meta 8.3-0 stops for exclude + common tau^2');
});

test('rows 6, 7 (forest-plot): tau^2, I^2 and H intervals after leaving a study out are those of the analysed studies', () => {
  const a = F.rows_6_7;
  for (const [skip, ref] of [[a.excluded, a.dropped], [a.missing, a.dropped_missing]]) {
    const r = P.analyze(studies(a.y, a.se, skip), { method: 'REML', ci: 'classic', pi: 'V' });
    assert.equal(r.k, ref.k);
    near(r.het.tau2, ref.tau2[0], 'tau2'); near(r.het.tau2_lo, ref.tau2[1], 'tau2 lower', QP); near(r.het.tau2_hi, ref.tau2[2], 'tau2 upper', QP);
    qProfileExact(studies(a.y, a.se, skip), r.het.tau2_lo, r.het.tau2_hi, 'forest-plot');
    near(r.het.I2, ref.I2[0], 'I2', 1e-12); near(r.het.I2_lo, ref.I2[1], 'I2 lower', 1e-12); near(r.het.I2_hi, ref.I2[2], 'I2 upper', 1e-12);
    near(r.het.H, ref.H[0], 'H', 1e-12); near(r.het.H_lo, ref.H[1], 'H lower', 1e-12); near(r.het.H_hi, ref.H[2], 'H upper', 1e-12);
    near(r.het.Q, ref.Q, 'Q', 1e-12);
    near(r.random.est, ref.random[0], 'random'); near(r.random.lo, ref.random[2], 'random lower'); near(r.random.hi, ref.random[3], 'random upper');
  }
});

test('rows 6, 7 (heterogeneity page): a row with a missing effect or SE blocks the analysis; it is never half-used', () => {
  const a = F.rows_6_7;
  for (const bad of ['NA', '', 'x']) {
    // the engine helper writes "Study i,<effect>,<se>" lines and runs the page's own parser and computeAll
    for (const res of [hetCompute({ yi: a.y.map((y, i) => (i === 0 ? bad : y)), se: a.se }, 'reml'), hetCompute({ yi: a.y, se: a.se.map((s, i) => (i === 0 ? bad : s)) }, 'reml')]) {
      assert.equal(res.k, 0, `missing value "${bad}" must leave no partial data set`);
      assert.equal(res.notPooled, true);
    }
  }
  // the data set without that study: Q-profile tau^2 interval and model I^2 equal R's for the analysed studies
  const keep = a.y.map((_, i) => i).filter((i) => i !== a.missing - 1);
  const res = hetCompute({ yi: keep.map((i) => a.y[i]), se: keep.map((i) => a.se[i]) }, 'reml'), ref = a.dropped_missing;
  assert.equal(res.k, ref.k);
  near(res.tau2, ref.tau2[0], 'tau2'); near(res.qpci.tau2Lo, ref.tau2[1], 'tau2 lower', QP); near(res.qpci.tau2Hi, ref.tau2[2], 'tau2 upper', QP);
  qProfileExact(keep.map((i) => ({ est: a.y[i], se: a.se[i] })), res.qpci.tau2Lo, res.qpci.tau2Hi, 'heterogeneity');
  near(res.sum.Q, ref.Q, 'Q', 1e-12); near(res.sum.I2 / 100, ref.I2[0], 'Q-based I2', 1e-12);
  assert.ok(res.qpci.tau2Lo <= res.tau2 && res.tau2 <= res.qpci.tau2Hi && res.qpci.I2Lo <= res.sum.I2Model && res.sum.I2Model <= res.qpci.I2Hi);
});

test('row 8 (forest-plot): the Hartung-Knapp ad hoc rules, IQWiG6 included, are decided on the analysed studies', () => {
  const a = F.row_8;
  for (const method of ['DL', 'REML', 'PM']) for (const ci of ['HK', 'HK-se', 'HK-ci', 'HK-IQWiG6']) {
    const ref = a[`${method}|${ci}`].dropped, r = P.analyze(studies(a.y, a.se, a.excluded), { method, ci, pi: 'V' });
    near(r.random.est, ref[0], `${method} ${ci} estimate`); near(r.random.lo, ref[1], `${method} ${ci} lower`); near(r.random.hi, ref[2], `${method} ${ci} upper`);
    near(r.random.se, ref[3], `${method} ${ci} se`);
  }
  // and the page's interval is not the one meta 8.3-0 gives with exclude = 6 (which looked at the excluded study)
  const mine = P.analyze(studies(a.y, a.se, a.excluded), { method: 'DL', ci: 'HK-IQWiG6', pi: 'V' });
  assert.ok(Math.abs(mine.random.lo - a['DL|HK-IQWiG6'].meta_exclude[1]) > 0.01);
});

test('row 27 (forest-plot): the ad hoc correction of the Hartung-Knapp prediction interval is applied when q < 1', () => {
  const a = F.row_27, st = studies(a.y, a.se, 0);
  for (const [pi, key] of [['V', 'V'], ['HTS', 'HTS'], ['HK', 'HK'], ['HK-se', 'HK_se']]) {
    const r = P.analyze(st, { method: 'REML', ci: 'classic', pi });
    near(r.predict.lo, a[key][0], `${pi} lower`); near(r.predict.hi, a[key][1], `${pi} upper`);
  }
  const hk = P.analyze(st, { method: 'REML', ci: 'classic', pi: 'HK' }), se = P.analyze(st, { method: 'REML', ci: 'classic', pi: 'HK-se' });
  assert.ok(hk.het.q < 1 && se.predict.hi - se.predict.lo > 5 * (hk.predict.hi - hk.predict.lo), 'the correction changes the interval in these data');
});

test('rows 6-8, 46-48 (forest-plot): 30 random data sets with one study left out, five interval rules, four prediction rules', () => {
  const PI = { classic: 'V', HK: 'HK', HK_se: 'HK-se', HK_ci: 'HTS', HK_IQWiG6: 'V' };
  let n = 0;
  for (const c of F.neighbours) for (const key of Object.keys(CI)) {
    const ref = c[key], tag = `k=${c.y.length - 1} ${key}`, r = P.analyze(studies(c.y, c.se, c.excluded), { method: 'REML', ci: CI[key], pi: PI[key] });
    assert.equal(r.k, ref.k, tag);
    near(r.het.tau2, ref.tau2[0], tag + ' tau2'); near(r.random.est, ref.random[0], tag + ' estimate', 1e-6);
    near(r.random.lo, ref.random[2], tag + ' lower', 1e-6); near(r.random.hi, ref.random[3], tag + ' upper', 1e-6);
    assert.ok(Math.abs(r.random.p - ref.random[5]) <= 1e-6, `${tag} p: page ${r.random.p} vs R ${ref.random[5]}`);
    near(r.common.est, ref.common[0], tag + ' common', 1e-12); near(r.common.lo, ref.common[2], tag + ' common lower', 1e-9);
    if (ref.predict[0] !== null) { near(r.predict.lo, ref.predict[0], tag + ' PI lower', 1e-6); near(r.predict.hi, ref.predict[1], tag + ' PI upper', 1e-6); }
    else assert.equal(r.predict.lo, null, tag + ' PI undefined (HTS with k = 2)');
    // R's Q-profile search stops at tau2.max = 100 unless told otherwise; the page reports the root itself
    if (ref.tau2[2] !== null && ref.tau2[2] < 99) { near(r.het.tau2_lo, ref.tau2[1], tag + ' tau2 lower', QP); near(r.het.tau2_hi, ref.tau2[2], tag + ' tau2 upper', QP); }
    qProfileExact(studies(c.y, c.se, c.excluded), r.het.tau2_lo, r.het.tau2_hi, tag);
    for (const [x, lo, hi, R3] of [[r.het.I2, r.het.I2_lo, r.het.I2_hi, ref.I2], [r.het.H, r.het.H_lo, r.het.H_hi, ref.H]]) {
      near(x, R3[0], tag + ' I2/H', 1e-12);
      if (R3[1] === null) { assert.equal(lo, null); continue; }
      near(lo, R3[1], tag + ' I2/H lower', 1e-12); near(hi, R3[2], tag + ' I2/H upper', 1e-12);
      assert.ok(lo <= x && x <= hi, `${tag}: lower ${lo} <= ${x} <= upper ${hi}`);   // rows 46-48: limits not swapped
    }
    assert.ok(r.het.tau2_lo <= r.het.tau2_hi, tag + ' tau2 limits ordered');
    n++;
  }
  assert.equal(n, 150);
});

test('row 108 (forest-plot): the tau^2 interval is the Q-profile interval whichever estimator is chosen, and the R call says so', () => {
  const a = F.rows_6_7, st = studies(a.y, a.se, 0), base = P.analyze(st, { method: 'DL', ci: 'classic', pi: 'V' });
  for (const method of P.METHODS) {
    const r = P.analyze(st, { method, ci: 'classic', pi: 'V' });
    assert.equal(r.het.tau2_lo, base.het.tau2_lo, method); assert.equal(r.het.tau2_hi, base.het.tau2_hi, method);
    assert.match(P.rCode(st, { method, ci: 'classic', pi: 'V' }), /method\.tau\.ci = "QP"/, method);
  }
});

test('rows 6-8 (cumulative-subgroup, extended analysis): a row with exclude = 1 changes nothing but the list of excluded rows', () => {
  const a = F.rows_6_7, head = 'label,est,se,year,group,exclude';
  const row = (i, ex) => `S${i + 1},${a.y[i]},${a.se[i]},${2000 + i},${F.subgroups.g[i]},${ex}`;
  const withFlag = [head].concat(a.y.map((_, i) => row(i, i === a.excluded - 1 ? '1' : i % 2 ? '0' : ''))).join('\n');
  const without = [head].concat(a.y.map((_, i) => i).filter((i) => i !== a.excluded - 1).map((i) => row(i, ''))).join('\n');
  for (const method of ['DL', 'PM', 'HE', 'HS', 'HSk', 'SJ', 'EB', 'FE', 'FIXED']) for (const view of ['cumulative', 'subgroup']) for (const order of ['year', 'vi', 'effect']) {
    const s = { format: 'se', view, order, method, tau2: '0.04' };
    const A = JSON.parse(JSON.stringify(Csx.analyze(withFlag, s))), B = JSON.parse(JSON.stringify(Csx.analyze(without, s)));
    assert.deepEqual(A.excluded, [a.excluded - 1]); assert.deepEqual(B.excluded, []);
    const strip = (x) => (x.steps || x.groups.concat([x.overall])).map((o) => ({ ...o, members: undefined, id: undefined }));
    assert.deepEqual(strip(A), strip(B), `${method} ${view} ${order}`);
    if (view === 'cumulative') assert.equal(A.steps.some((o) => o.label === 'S' + a.excluded), false, 'the excluded study is never a step');
  }
  // against R: DerSimonian-Laird overall row of the subgroup view = metagen on the eight analysed studies
  const ref = F.neighbours.length && F.rows_6_7.dropped, o = Csx.analyze(withFlag, { format: 'se', view: 'subgroup', order: 'year', method: 'FE' }).overall;
  near(o.est, ref.common[0], 'common estimate', 1e-12); near(o.se, ref.common[1], 'common SE', 1e-12); near(o.Q, ref.Q, 'Q', 1e-12);
  // a fixed tau^2 is used as given (rows 23, 102, 109: a preset value that is reported must be the one used)
  const fx = (t) => Csx.analyze(without, { format: 'se', view: 'subgroup', order: 'year', method: 'FIXED', tau2: String(t) }).overall;
  for (const t of [0, 0.01, 4]) {
    const r = fx(t), w = a.y.map((_, i) => i).filter((i) => i !== a.excluded - 1).map((i) => 1 / (a.se[i] ** 2 + t));
    near(r.se, Math.sqrt(1 / w.reduce((p, q) => p + q, 0)), `fixed tau2 ${t} SE`, 1e-13); assert.equal(r.tau2, t); assert.equal(r.tau2_source, 'fixed');
  }
  assert.ok(fx(4).se > 5 * fx(0.01).se);
});

test('rows 19, 67 (cumulative-subgroup, subgroup tests): common or separate tau^2 after a study is left out equals metagen on the analysed studies', () => {
  const a = F.rows_6_7, g = F.subgroups.g, keep = a.y.map((_, i) => i).filter((i) => i !== F.subgroups.excluded - 1);
  const st = keep.map((i) => ({ yi: a.y[i], vi: a.se[i] * a.se[i], group: g[i] }));
  let n = 0;
  for (const method of ['DL', 'REML', 'PM']) for (const ci of ['classic', 'HK']) for (const tau of ['common', 'separate']) {
    const ref = F.subgroups[`${method}|${ci}|${tau}`].dropped, r = S.analyze(st, { method, tau, ci }), tag = `${method} ${ci} ${tau}`;
    if (tau === 'common') near(r.tau2, ref.tau2, tag + ' tau2');
    near(r.between.Q, ref.Qb, tag + ' Q between', 1e-6); assert.ok(Math.abs(r.between.p - ref.pQb) <= 1e-6, tag + ' p');
    r.groups.forEach((x, j) => { assert.equal(x.k, ref.k[j], tag); near(x.est, ref.TE[j], tag + ' estimate', 1e-6); near(x.se, ref.se[j], tag + ' SE', 1e-6);
      near(x.lo, ref.lower[j], tag + ' lower', 1e-6); near(x.hi, ref.upper[j], tag + ' upper', 1e-6); });
    n++;
  }
  assert.equal(n, 12);
});
