// multilevel-ma/vcalc.js (and the full-matrix path of che-engine.js) against R: metafor 4.8-0 vcalc(), Matrix 1.7-5 nearPD(),
// clubSandwich 0.7.1 impute_covariance_matrix(), and rma.mv + clubSandwich CR2 with the built matrix
// (multilevel-ma/validate/vcalc-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const V = require(join(root, 'multilevel-ma', 'vcalc.js'));
const E = require(join(root, 'multilevel-ma', 'che-engine.js'));
const ref = JSON.parse(readFileSync(join(root, 'multilevel-ma', 'validate', 'vcalc-reference.json'), 'utf8'));
const rowsOf = (c) => c.data.study.map((s, i) => { const r = { cluster: s, y: c.data.yi[i], v: c.data.vi[i] }; for (const f of V.FIELDS) if (c.data[f]) r[f] = c.data[f][i]; return r; });
const rhoSpec = (r) => (r && r.names ? { names: r.names, matrix: r.names.map((_, i) => r.names.map((__, j) => r.matrix[j * r.names.length + i])) } : r);
const optsOf = (c) => { const o = { nearpd: c.nearpd }; if (c.phi !== undefined) o.phi = c.phi;
  if (c.rho !== undefined) { const t = !!c.data.type, ob = !!c.data.obs; if (t && ob) { o.rhoWithin = c.rho[0]; o.rhoBetween = c.rho[1]; } else if (t) o.rhoBetween = rhoSpec(c.rho); else o.rhoWithin = rhoSpec(c.rho); } return o; };
const rl = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
const byId = (id) => ref.cases.find((c) => c.id === id);
const blockDiff = (res, c, order) => { let d = 0; res.clusters.forEach((cl, k) => { const bi = order ? c.clusters.indexOf(cl.label) : k, n = cl.idx.length; assert.equal(c.V[bi].length, n * n);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) d = Math.max(d, rl(res.V[cl.idx[a]][cl.idx[b]], c.V[bi][b * n + a])); }); return d; };

test('reference: metafor 4.8-0, 37 vcalc cases, 7 nearPD matrices, 9 impute_covariance_matrix calls, 76 model fits', () => {
  assert.match(ref.provenance.versions.metafor, /^4\.8/); assert.match(ref.provenance.versions.Matrix, /^1\.7/);
  assert.equal(ref.cases.length, 37); assert.equal(ref.nearpd.length, 7); assert.equal(ref.impute.length, 9); assert.equal(ref.fits.length, 76);
  assert.equal(ref.cases.filter((c) => c.error).length, 0);
});

test('vcalc: the covariance matrix equals R in every case (identical without repair, 2e-13 with nearpd), and R\'s warnings are reproduced', () => {
  let n = 0, plain = 0, repaired = 0, entries = 0;
  for (const c of ref.cases) {
    if (/group with itself|negative phi with half/.test(c.id)) continue;
    const res = V.build(rowsOf(c), optsOf(c)); n++;
    assert.deepEqual(res.clusters.map((x) => x.label), c.clusters, c.id);
    const d = blockDiff(res, c); entries += c.V.reduce((a, b) => a + b.length, 0);
    if (c.nearpd) { repaired++; assert.ok(d < 2e-13, `${c.id}: ${d}`); } else { plain++; assert.equal(d, 0, c.id); }
    res.clusters.forEach((cl, i) => assert.ok(Math.abs((cl.repaired ? cl.eigenMinAfter : cl.eigenMin) - c.eigmin[i]) < 1e-14, `${c.id} eigenvalue of ${cl.label}`));
    if (c.id !== 'multi-arm: all pairwise in T4, rows of T4 reordered') assert.deepEqual(res.warnings, c.warnings, c.id);
  }
  assert.equal(n, 35); assert.equal(plain, 31); assert.equal(repaired, 4); assert.ok(entries > 9000, String(entries));
});

test('every argument of vcalc changes the matrix as in R: obs, type, tables, groups, sizes, times, subgroup', () => {
  // metafor's help example: study 3 of dat.knapp2017 has several patient groups against one control group
  const k = V.build(rowsOf(byId('knapp2017: shared groups, sizes, obs with a correlation table')), optsOf(byId('knapp2017: shared groups, sizes, obs with a correlation table')));
  const s3 = k.clusters.find((c) => c.label === '3'); assert.equal(s3.idx.length, 4); assert.ok(s3.R[0][1] > 0.3 && s3.R[0][1] < 0.6);
  // two contrasts that share only the control group, equal sizes: correlation 0.5
  const two = V.build([{ cluster: 'a', v: 0.1, grp1: 'B', grp2: 'A' }, { cluster: 'a', v: 0.2, grp1: 'C', grp2: 'A' }, { cluster: 'b', v: 0.1, grp1: 'B', grp2: 'A' }], {});
  assert.ok(Math.abs(two.R[0][1] - 0.5) < 1e-15); assert.equal(two.R[0][2], 0); assert.ok(Math.abs(two.V[0][1] - 0.5 * Math.sqrt(0.1) * Math.sqrt(0.2)) < 1e-16);
  // sizes: n_control / sqrt((n_B + n_control)(n_C + n_control)) in the usual form
  const sz = V.build([{ cluster: 'a', v: 0.1, grp1: 'B', grp2: 'A', w1: 40, w2: 20 }, { cluster: 'a', v: 0.2, grp1: 'C', grp2: 'A', w1: 10, w2: 20 }], {});
  assert.ok(Math.abs(sz.R[0][1] - (1 / 20) / Math.sqrt((1 / 40 + 1 / 20) * (1 / 10 + 1 / 20))) < 1e-15);
  // no shared group: 0; the same two groups the other way round: -1
  assert.equal(V.build([{ cluster: 'a', v: 1, grp1: 'B', grp2: 'A' }, { cluster: 'a', v: 1, grp1: 'D', grp2: 'C' }], {}).R[0][1], 0);
  assert.ok(Math.abs(V.build([{ cluster: 'a', v: 1, grp1: 'B', grp2: 'A' }, { cluster: 'a', v: 1, grp1: 'A', grp2: 'B' }], {}).R[0][1] + 1) < 1e-15);
  // time: phi^|difference|
  const t = V.build([{ cluster: 'a', v: 1, time1: 1 }, { cluster: 'a', v: 1, time1: 3 }, { cluster: 'a', v: 4, time1: 3.5 }], { phi: 0.9 });
  assert.ok(Math.abs(t.R[0][1] - 0.81) < 1e-15); assert.ok(Math.abs(t.R[1][2] - Math.pow(0.9, 0.5)) < 1e-15); assert.ok(Math.abs(t.V[1][2] - 2 * Math.pow(0.9, 0.5)) < 1e-15);
  // type and obs
  const to = V.build([{ cluster: 'a', v: 1, type: 'x', obs: 1 }, { cluster: 'a', v: 1, type: 'x', obs: 2 }, { cluster: 'a', v: 1, type: 'y', obs: 1 }], { rhoWithin: 0.7, rhoBetween: 0.4 });
  assert.ok(Math.abs(to.R[0][1] - 0.7) < 1e-15); assert.ok(Math.abs(to.R[0][2] - 0.4) < 1e-15); assert.ok(Math.abs(to.R[1][2] - 0.4) < 1e-15);
  // subgroup cuts a study into independent blocks
  const sg = V.build([{ cluster: 'a', v: 1, obs: 1, subgroup: 'm' }, { cluster: 'a', v: 1, obs: 2, subgroup: 'm' }, { cluster: 'a', v: 1, obs: 3, subgroup: 'f' }], { rhoWithin: 0.7 });
  assert.ok(Math.abs(sg.R[0][1] - 0.7) < 1e-15); assert.equal(sg.R[0][2], 0); assert.deepEqual(sg.clusters.map((c) => c.label), ['a.m', 'a.f']);
  // rows of a study need not be next to each other
  const un = V.build([{ cluster: 'a', v: 1, obs: 1 }, { cluster: 'b', v: 2, obs: 1 }, { cluster: 'a', v: 3, obs: 2 }], { rhoWithin: 0.5 });
  assert.ok(Math.abs(un.V[0][2] - 0.5 * Math.sqrt(3)) < 1e-15); assert.equal(un.V[0][1], 0); assert.equal(un.V[1][2], 0);
});

test('singular matrices: R\'s warning depends on the order of the rows, the page\'s verdict does not', () => {
  // T4 holds B-A, C-A and C-B: the third is the difference of the first two, so the block is singular whatever the order
  const ids = ['multi-arm: shared control, all pairwise in T4 (singular)', 'multi-arm: all pairwise in T4, rows of T4 reordered', 'multi-arm: all pairwise in T4, T4 reordered again'];
  const rWarns = ids.map((id) => byId(id).warnings.length);
  assert.deepEqual(rWarns, [1, 0, 1]);                       // R: warns, does not warn, warns
  for (const id of ids) { const c = byId(id), res = V.build(rowsOf(c), {}), t4 = res.clusters.find((x) => x.label === 'T4');
    assert.equal(t4.status, 'singular', id); assert.ok(Math.abs(t4.eigenMin) < 1e-15); assert.equal(res.usable, false); assert.match(res.notes.join(' '), /Cluster T4 has a correlation matrix that is singular/);
    assert.ok(Math.abs(c.eigmin[c.clusters.indexOf('T4')]) < 1e-15); }
  // in the order R passes, its eigenvalue is tiny and positive (above 2.2e-16), the page still says singular
  const c = byId(ids[1]); assert.ok(c.eigmin[c.clusters.indexOf('T4')] > 2.220446049250313e-16);
  // a clearly indefinite table is called that
  const bad = V.build(rowsOf(byId('three outcomes: inconsistent correlation table')), optsOf(byId('three outcomes: inconsistent correlation table')));
  assert.ok(bad.clusters.every((x) => x.status === 'indefinite' && x.eigenMin < -0.5)); assert.match(bad.notes.join(' '), /not a valid correlation matrix/);
  // and valid ones pass
  for (const id of ['assink2016: obs, rho 0.6', 'ishak2007: time, phi 0.97', 'everything: type, obs, groups, times, sizes']) assert.ok(V.build(rowsOf(byId(id)), optsOf(byId(id))).clusters.every((x) => x.status === 'positive definite' && x.pdR));
});

test('where R returns numbers without a message, the page refuses: a group against itself, and a negative autocorrelation with fractional times', () => {
  const self = byId('a contrast of a group with itself (row 2)'); assert.equal(self.warnings.length, 0); assert.equal(self.nan, 0);      // R: a full matrix, no warning
  assert.throws(() => V.build(rowsOf(self), {}), (e) => e.refusal === true && /^Row 2: the two groups and time points of the contrast are the same/.test(e.message));
  const neg = byId('negative phi with half time steps'); assert.equal(neg.warnings.length, 0); assert.ok(neg.nan > 0);                 // R: NaN in V, no warning
  assert.throws(() => V.build(rowsOf(neg), optsOf(neg)), (e) => e.refusal === true && /negative autocorrelation/.test(e.message));
  // with equal sizes R's matrix for a self-contrast is NaN: here the page refuses the same way
  assert.throws(() => V.build([{ cluster: 'a', v: 1, grp1: 'A', grp2: 'A' }, { cluster: 'a', v: 1, grp1: 'B', grp2: 'A' }], {}), (e) => e.refusal === true);
  // a negative autocorrelation with whole time steps is fine, as in R
  const c = byId('ishak2007: time, phi -0.6'); assert.equal(blockDiff(V.build(rowsOf(c), optsOf(c)), c), 0);
});

test('refusals: missing settings and malformed input', () => {
  const R = (rows, o, re) => assert.throws(() => V.build(rows, o), (e) => e.refusal === true && re.test(e.message), String(re));
  const two = [{ cluster: 'a', v: 1 }, { cluster: 'a', v: 1 }];
  R([{ cluster: 'a', v: 1 }], {}, /At least two/); R([{ cluster: '', v: 1 }, { cluster: 'a', v: 1 }], {}, /study label/); R([{ cluster: 'a', v: 0 }, { cluster: 'a', v: 1 }], {}, /positive/);
  R(two.map((r, i) => ({ ...r, type: i })), {}, /between different types/); R(two.map((r, i) => ({ ...r, obs: i })), {}, /repeated estimates/); R(two.map((r, i) => ({ ...r, time1: i })), {}, /phi/);
  R(two.map((r, i) => ({ ...r, time1: i })), { phi: 1.2 }, /between -1 and 1/); R(two.map((r, i) => ({ ...r, obs: i })), { rhoWithin: 1.5 }, /between -1 and 1/);
  R(two.map((r) => ({ ...r, grp2: 'A' })), {}, /only grp1, both/); R(two.map((r) => ({ ...r, grp1: 'B', w1: 3, w2: 4 })), {}, /w2 needs grp2/); R(two.map((r) => ({ ...r, time1: 1, time2: 2 })), { phi: 0.5 }, /time2 needs grp2/);
  R([{ cluster: 'a', v: 1, obs: 1 }, { cluster: 'a', v: 1 }], { rhoWithin: 0.5 }, /Row 2: "obs" is empty/); R(two.map((r) => ({ ...r, grp1: 'B', grp2: 'A', w1: 0, w2: 4 })), {}, /must be positive/);
  R(two.map((r, i) => ({ ...r, obs: 'o' + i })), { rhoWithin: { names: ['o0'], matrix: [[1]] } }, /no row for "o1"/);
  R(two.map((r, i) => ({ ...r, obs: 'o' + i })), { rhoWithin: { names: ['o0', 'o1'], matrix: [[1, 0.5], [0.4, 1]] } }, /not symmetric/);
  assert.throws(() => V.impute(two, {}), (e) => e.refusal === true && /constant correlation \(r\), an autocorrelation/.test(e.message));
  assert.throws(() => V.impute(two, { ar1: 0.5 }), (e) => e.refusal === true && /numeric time/.test(e.message));
});

test('Matrix::nearPD(corr = TRUE): same matrix (1e-14), same number of iterations, on 7 matrices of size 3 to 10', () => {
  let worst = 0;
  for (const m of ref.nearpd) { const x = []; for (let i = 0; i < m.n; i++) { x.push([]); for (let j = 0; j < m.n; j++) x[i].push(m.x[j * m.n + i]); }
    const r = V.nearPD(x); assert.equal(r.iterations, m.iterations); assert.equal(r.converged, m.converged); assert.ok(Math.abs(r.normF - m.normF) < 1e-14);
    for (let i = 0; i < m.n; i++) { assert.equal(r.mat[i][i], 1); for (let j = 0; j < m.n; j++) worst = Math.max(worst, Math.abs(r.mat[i][j] - m.mat[j * m.n + i])); }
    const ev = V.eigen(r.mat).values; assert.ok(ev[m.n - 1] > 0); const e0 = V.eigen(x).values; m.eig.forEach((v, i) => assert.ok(Math.abs(v - e0[i]) < 1e-13)); }
  assert.ok(worst < 1e-14, String(worst));
  // a valid matrix is returned unchanged to rounding
  const ok = [[1, 0.5, 0.2], [0.5, 1, 0.3], [0.2, 0.3, 1]], r = V.nearPD(ok); r.mat.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - ok[i][j]) < 1e-12)));
  // repaired blocks say so, and keep what was entered
  const c = byId('three outcomes: inconsistent table, nearpd'), res = V.build(rowsOf(c), optsOf(c));
  assert.ok(res.clusters.every((x) => x.repaired && Math.abs(x.original[0][1] - 0.9) < 1e-15 && x.nearPD.converged && x.pdRAfter)); assert.equal(res.usable, true); assert.match(res.notes.join(' '), /replaced by the nearest valid correlation matrix/);
  assert.ok(Math.abs(res.clusters[0].R[0][1] - 0.9) > 0.1);
});

test('clubSandwich impute_covariance_matrix: 9 calls (r, ar1, both, smooth_vi, subgroup, unsorted studies) to 5e-16', () => {
  let worst = 0;
  for (const c of ref.impute) { const rows = rowsOf(c); if (!c.subgroup) rows.forEach((r) => delete r.subgroup);
    const res = V.impute(rows, { r: c.args.r, ar1: c.args.ar1, smooth: !!c.args.smooth_vi }); const d = blockDiff(res, c, true); worst = Math.max(worst, d); assert.ok(d < 5e-16, `${c.id}: ${d}`); }
  assert.ok(worst < 5e-16);
  // r alone is vcalc with one correlation between different estimates
  const c = ref.impute.find((x) => x.id === 'assink: r 0.6'), rows = rowsOf(c), a = V.impute(rows, { r: 0.6 }), b = V.build(rows.map((r, i) => ({ ...r, obs: i })), { rhoWithin: 0.6 });
  a.V.forEach((row, i) => row.forEach((v, j) => assert.ok(rl(v, b.V[i][j]) < 5e-16)));
});

test('the multilevel model with the built matrix: 72 fits equal the exact maximum in R (log-likelihood 5e-11), CR2 equals clubSandwich (1e-11)', () => {
  let n = 0, refused = 0; const w = { ll: 0, est: 0, var: 0, se: 0, cr2: 0, df: 0, p: 0, ci: 0, shipped: 0, shippedLl: -Infinity };
  for (const f of ref.fits) { const c = byId(f.id), rows = rowsOf(c), res = V.build(rows, optsOf(c)), x = f.exact;
    if (!res.usable) { refused++; assert.equal(f.id, 'knapp2017: shared groups and sizes only'); assert.match(f.warnings, /'V' appears to be not positive definite/);
      assert.throws(() => E.fit(rows, { V: res.V, model: f.model, method: f.method }), (e) => e.refusal === true && /is not positive definite, so the model cannot be fitted/.test(e.message)); continue; }
    assert.ok(!x.error, f.id); const r = E.fit(rows, { V: res.V, model: f.model, method: f.method }); n++;
    const sc = Math.max(x.tau2 + x.omega2, c.data.vi.reduce((a, b) => a + b) / c.data.vi.length), s = Math.sqrt(sc);
    assert.ok(r.logLik > x.ll - 5e-11, `${f.id} ${f.model} ${f.method}`); assert.equal(r.rho, null);
    w.ll = Math.max(w.ll, Math.abs(r.logLik - x.ll)); w.est = Math.max(w.est, Math.abs(r.mu - x.mu) / s); w.var = Math.max(w.var, Math.abs(r.tau2 - x.tau2) / sc, Math.abs(r.omega2 - x.omega2) / sc);
    w.se = Math.max(w.se, rl(r.modelBased.se, x.se)); w.cr2 = Math.max(w.cr2, rl(r.cr2.se, x.cr2se), rl(r.cr2.se, x.club.se)); w.df = Math.max(w.df, rl(r.cr2.df, x.cr2df), rl(r.cr2.df, x.club.df));
    w.p = Math.max(w.p, Math.abs(r.cr2.p - x.club.p)); w.ci = Math.max(w.ci, Math.abs(r.cr2.lower - x.club.lower) / s, Math.abs(r.cr2.upper - x.club.upper) / s);
    assert.ok(!f.shipped.error, f.id); w.shipped = Math.max(w.shipped, Math.abs(f.shipped.mu - r.mu) / s); w.shippedLl = Math.max(w.shippedLl, r.logLik - f.shipped.ll); }
  assert.equal(n, 72); assert.equal(refused, 4);
  assert.ok(w.ll < 5e-11, 'll ' + w.ll); assert.ok(w.est < 1e-12, 'est ' + w.est); assert.ok(w.var < 1e-12, 'var ' + w.var); assert.ok(w.se < 1e-12, 'se ' + w.se);
  assert.ok(w.cr2 < 1e-11, 'cr2 ' + w.cr2); assert.ok(w.df < 1e-12, 'df ' + w.df); assert.ok(w.p < 1e-11, 'p ' + w.p); assert.ok(w.ci < 1e-11, 'ci ' + w.ci);
  // rma.mv with default settings: within 1e-6 of the same estimate, never above the page's likelihood by more than rounding
  assert.ok(w.shipped < 1e-6, 'shipped ' + w.shipped); assert.ok(w.shippedLl > -1e-10 && w.shippedLl < 1e-8, String(w.shippedLl));
});

test('a full matrix given to the model is checked; a constant correlation gives the same fit either way', () => {
  const c = byId('assink2016: obs, rho 0.6'), rows = rowsOf(c), res = V.build(rows, optsOf(c));
  const a = E.fit(rows, { V: res.V }), b = E.fit(rows, { rho: 0.6 });
  assert.ok(Math.abs(a.mu - b.mu) < 1e-12 && Math.abs(a.tau2 - b.tau2) < 1e-12 && Math.abs(a.cr2.se - b.cr2.se) < 1e-12 && Math.abs(a.logLik - b.logLik) < 1e-10);
  const bad = res.V.map((r) => r.slice()); bad[0][99] = bad[99][0] = 0.001;
  assert.throws(() => E.fit(rows, { V: bad }), (e) => e.refusal === true && /belong to different studies/.test(e.message));
  const asym = res.V.map((r) => r.slice()); asym[0][1] *= 1.01;
  assert.throws(() => E.fit(rows, { V: asym }), (e) => e.refusal === true && /not symmetric/.test(e.message));
  assert.throws(() => E.fit(rows, { V: res.V.slice(1) }), (e) => e.refusal === true && /one row and one column per effect size/.test(e.message));
});

test('R code and CSV carry the same call and numbers', () => {
  const c = byId('everything: type, obs, groups, times, sizes'), rows = rowsOf(c), res = V.build(rows, optsOf(c)), f = E.fit(rows, { V: res.V });
  const code = V.rCode(rows, res, { model: 'CHE', method: 'REML', level: 0.95 });
  assert.match(code, /V <- vcalc\(vi, cluster = study, type = type, obs = obs, grp1 = grp1, grp2 = grp2, time1 = time1, time2 = time2, w1 = w1, w2 = w2, data = dat, rho = list\(0\.6, 0\.3\), phi = 0\.7\)/);
  assert.match(code, /rma\.mv\(yi, V, random = ~ 1 \| study\/esid, data = dat, method = "REML"\)/); assert.match(code, /coef_test\(fit, vcov = "CR2", cluster = dat\$study\)/);
  const k = byId('knapp2017: shared groups, sizes, obs with a correlation table'), kc = V.rCode(rowsOf(k), V.build(rowsOf(k), optsOf(k)), null);
  assert.match(kc, /rho = matrix\(c\(1, 0\.4, 0\.4, 0\.4, 0\.7, 0\.28/); assert.match(kc, /dimnames = list\(c\("1\.1", "1\.2"/); assert.ok(!/rma\.mv/.test(kc));
  const n = byId('three outcomes: inconsistent table, nearpd'); assert.match(V.rCode(rowsOf(n), V.build(rowsOf(n), optsOf(n)), null), /nearpd = TRUE\)/);
  const im = V.impute(rows, { r: 0.4, ar1: 0.7 }); assert.match(V.rCode(rows, im, null), /impute_covariance_matrix\(dat\$vi, cluster = dat\$study, r = 0\.4, ti = dat\$time1, ar1 = 0\.7, return_list = FALSE\)/);
  const csv = V.csvFit(res, f); assert.match(csv, new RegExp('^estimate,' + String(f.mu).replace('.', '\\.') + '$', 'm')); assert.match(csv, new RegExp('^se_cr2,' + String(f.cr2.se).replace('.', '\\.') + '$', 'm')); assert.match(csv, /^function,vcalc$/m);
  const m = V.csvMatrix(rows, res, 'V').trim().split('\n'); assert.equal(m.length, rows.length + 1); assert.equal(m[1].split(',')[1], String(res.V[0][0])); assert.match(m[0], /^covariance,"S1 #1","S1 #2"/);
  assert.equal(V.csvMatrix(rows, res, 'R').trim().split('\n')[2].split(',')[1], String(res.R[1][0]));
});

test('vcalc: study "A.B" with subgroup "C" and study "A" with subgroup "B.C" are one cluster in R; the page keeps that and warns', () => {
  const rows = [{ cluster: 'A.B', subgroup: 'C', y: 0.1, v: 0.01, obs: 1 }, { cluster: 'A.B', subgroup: 'C', y: 0.2, v: 0.01, obs: 2 }, { cluster: 'A', subgroup: 'B.C', y: 0.3, v: 0.01, obs: 1 }, { cluster: 'Z', subgroup: 'C', y: 0.4, v: 0.01, obs: 1 }];
  const r = V.build(rows, { rhoWithin: 0.5 });
  assert.equal(r.clusters.length, 2);                       // R's numbers are kept: A.B.C holds three rows
  assert.deepEqual(r.clusters[0].idx, [0, 1, 2]);
  assert.ok(r.notes.some((n) => /A\.B/.test(n) && /B\.C/.test(n) && /same cluster|one cluster|same group/.test(n)), r.notes.join(' | '));
  const ok = V.build([{ cluster: 'A', subgroup: 'B', y: 0.1, v: 0.01, obs: 1 }, { cluster: 'A', subgroup: 'B', y: 0.2, v: 0.01, obs: 2 }, { cluster: 'C', subgroup: 'D', y: 0.3, v: 0.01, obs: 1 }], { rhoWithin: 0.5 });
  assert.ok(!ok.notes.some((n) => /one cluster/.test(n)));
});

test('vcalc: a correlation of 1 - 2e-16 with repair ticked is explained, not answered with "tick the repair option"', () => {
  const rows = [{ cluster: 's', y: 0.1, v: 0.01, obs: 1 }, { cluster: 's', y: 0.2, v: 0.01, obs: 2 }];
  const r = V.build(rows, { rhoWithin: 0.9999999999999998, nearpd: true });
  assert.equal(r.usable, false);
  assert.ok(!/tick the repair option/.test(r.notes.join(' ')), r.notes.join(' | '));
  assert.match(r.notes.join(' '), /repair option is ticked/);
});
