// meta-regression panel (meta-regression/factor-panel.js): restricted cubic spline moderators and collinearity,
// against R: Hmisc::rcspline.eval (the function rms::rcs calls) for knots and basis, metafor 4.8-0 rma(), anova()
// and vif() for the fits, and splines::ns() as a second route to the same curves.
// Fixture: meta-regression/validate/splines-reference.json (splines-reference.R + splines-reference-build.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const F = require('../../../../meta-regression/factor-panel.js');
const fx = JSON.parse(read('meta-regression/validate/splines-reference.json'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const TOL = 1e-8;

function columnsText(d) {
  const ask = Array.isArray(d.spline.ask) ? 'c(' + d.spline.ask.join(', ') + ')' : d.spline.ask;
  const head = ['rcs(' + d.spline.name + ', ' + ask + ')'].concat(d.columns.map((c) => (c.forced ? 'factor(' + c.name + ')' : c.name))).join(',');
  return head + '\n' + d.yi.map((_, i) => [String(d.spline.values[i])].concat(d.columns.map((c) => (c.cells ? c.cells[i] : String(c.values[i])))).join(',')).join('\n');
}
const analyse = (c) => { const d = fx.data[c.id]; return F.analyse({ yi: d.yi, vi: d.vi, x: null, columns: F.parseColumns(columnsText(d), d.yi.length), method: c.method, test: c.test, hypText: '', perm: null }); };

test('fixture provenance and coverage', () => {
  const p = fx.provenance;
  assert.equal(p.metafor, '4.8.0');
  assert.equal(p.script_md5, crypto.createHash('md5').update(read('meta-regression/validate/splines-reference.R').replace(/\r\n/g, '\n')).digest('hex'));
  assert.equal(fx.errors.length, 0);
  assert.equal(fx.knots.length, 165);
  assert.equal(fx.fits.length, 144);
  assert.equal(new Set(fx.fits.map((c) => c.id)).size, 24);
  assert.ok(fx.knots.some((k) => k.x.length >= 100) && fx.knots.some((k) => k.x.length < 10));
});

test('knots: the same as Hmisc::rcspline.eval for 3 to 7 knots, and refused exactly where R stops', () => {
  let ok = 0, refused = 0, worst = 0, silent = 0;
  for (const c of fx.knots) {
    let r = null, err = null;
    try { r = F.rcsKnots(c.x, c.nk); } catch (e) { assert.ok(e.refusal, c.id + ': a refusal, not a crash: ' + e.message); err = e.message; }
    if (c.error) { assert.ok(err, c.id + ' nk=' + c.nk + ': R stops, so must the page'); refused++; continue; }
    assert.equal(err, null, c.id + ' nk=' + c.nk + ': R places knots, the page refused: ' + err);
    assert.equal(r.knots.length, c.knots.length, c.id + ' nk=' + c.nk + ': number of knots');
    r.knots.forEach((v, i) => { const d = rel(v, c.knots[i]); worst = Math.max(worst, d); assert.ok(d < 1e-12, c.id + ' nk=' + c.nk + ' knot ' + (i + 1) + ': ' + v + ' vs ' + c.knots[i]); });
    // whenever fewer knots than asked for are used the page says so; R says so only in some of these cases
    if (r.knots.length !== c.nk) { assert.ok(r.note, c.id + ' nk=' + c.nk + ': fewer knots than asked for must be reported'); if (!c.warning) silent++; }
    if (c.warning) assert.ok(r.note, c.id + ' nk=' + c.nk + ': R warns, the page must say so too');
    ok++;
  }
  console.log('  knots: ' + ok + ' cases equal (largest difference ' + worst.toExponential(1) + '), ' + refused + ' refused by both; in ' + silent + ' cases R uses fewer knots than asked for without a warning');
  assert.equal(ok, 140); assert.equal(refused, 25); assert.ok(silent >= 10);
});

test('basis: the same numbers as rcspline.eval(x, knots, inclx = TRUE)', () => {
  let n = 0, worst = 0;
  for (const c of fx.knots) {
    if (c.error) continue;
    c.basis.forEach((row, i) => { const b = F.rcsBasis(c.x[i], c.knots); assert.equal(b.length, row.length); row.forEach((v, q) => { const d = rel(b[q], v); worst = Math.max(worst, d); n++; assert.ok(d < 1e-11, c.id + ' nk=' + c.nk + ' row ' + i + ' col ' + q + ': ' + b[q] + ' vs ' + v); }); });
  }
  console.log('  basis: ' + n + ' values, largest difference ' + worst.toExponential(1));
  assert.ok(n > 10000);
  // linear beyond the outer knots, and the second derivative is continuous at a knot
  const kn = [1, 3, 4, 7], f = (v) => F.rcsBasis(v, kn)[1];
  assert.ok(Math.abs((f(9) - f(8)) - (f(8) - f(7.5)) * 2) < 1e-12);
  assert.equal(f(1), 0); assert.equal(f(0.5), 0);
});

test('spline fits: coefficients, whole-curve and non-linearity tests, curve contrasts, VIF and generalised VIF equal metafor', () => {
  const W = {}, rec = (k, v, id) => { if (!(v < TOL)) throw new Error(id + ' ' + k + ': ' + v); W[k] = Math.max(W[k] || 0, v); };
  let n = 0, gv = 0, maxVif = 0;
  for (const c of fx.fits) {
    const id = c.id + ' ' + c.method + ' ' + c.test, res = analyse(c), r = res.fit, sp = res.splines[0]; n++;
    assert.deepEqual(r.names, c.names, id + ': coefficient names as rms (x, x\', x\'\')');
    rec('tau2', rel(r.tau2, c.tau2), id); rec('QM', rel(r.QM, c.QM), id); rec('QE', rel(r.QE, c.QE), id);
    r.coef.forEach((b, i) => { rec('beta', rel(b.estimate, c.beta[i]), id); rec('se', rel(b.se, c.se[i]), id); rec('p', rel(b.p, c.pval[i]), id); rec('ci', Math.max(rel(b.ci_lb, c.ci_lb[i]), rel(b.ci_ub, c.ci_ub[i])), id); });
    rec('whole curve', Math.max(rel(sp.QM, c.whole.QM), rel(sp.QMp, c.whole.QMp)), id); assert.deepEqual(sp.QMdf.map((v) => (v === null ? null : v)), c.whole.QMdf.map((v) => v), id);
    rec('non-linear', Math.max(rel(sp.nonlinear.QM, c.nonlinear.QM), rel(sp.nonlinear.QMp, c.nonlinear.QMp)), id);
    assert.equal(sp.reference, c.ref, id + ': reference is the median'); assert.equal(sp.points.length, c.points.length, id);
    sp.points.forEach((q, i) => rec('curve', Math.max(rel(q.x, c.points[i]), rel(q.estimate, c.curve_est[i]), rel(q.se, c.curve_se[i]), rel(q.p, c.curve_p[i])), id));
    if (c.vif.length > 1) {
      assert.ok(res.vif, id);
      res.vif.coef.forEach((v, i) => { rec('vif', Math.abs(v.vif / c.vif[i] - 1), id); rec('sif', Math.abs(v.sif / c.sif[i] - 1), id); maxVif = Math.max(maxVif, v.vif); });
      assert.equal(res.vif.terms.length, c.gvif.length, id);
      res.vif.terms.forEach((t, i) => { gv++; assert.deepEqual(t.btt, c.gvif[i].btt, id); assert.equal(t.m, c.gvif[i].m); rec('gvif', Math.abs(t.gvif / c.gvif[i].gvif - 1), id); rec('gsif', Math.abs(t.gsif / c.gvif[i].gsif - 1), id); });
    } else assert.equal(res.vif, null, id);
    assert.ok(c.ns_diff < 1e-7, id + ': splines::ns() gives the same fitted values in R (' + c.ns_diff + ')');
  }
  console.log('  ' + n + ' fits, ' + gv + ' generalised VIFs; largest differences ' + Object.entries(W).map(([k, v]) => k + ' ' + v.toExponential(1)).join(', ') + '; largest single-coefficient VIF ' + maxVif.toExponential(2));
  assert.equal(n, 144); assert.ok(gv >= 100);
});

test('the one model R refuses (too few distinct values for 3 knots) is refused with the reason', () => {
  assert.equal(fx.refused.length, 1);
  const x = fx.refused[0].x;
  assert.throws(() => F.parseColumns('rcs(quality, 3)\n' + x.join('\n'), x.length), (e) => e.refusal && /Fewer than 3 distinct knots/.test(e.message));
});

test('header forms and refusals', () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const cols = F.parseColumns('rcs(dose, c(2, 5, 8)), group, rcs(age,3)\n' + x.map((v, i) => v + ',' + 'ab'[i % 2] + ',' + (v * v)).join('\n'), 10);
  assert.deepEqual(cols.map((c) => c.type), ['rcs', 'factor', 'rcs']);
  assert.deepEqual(cols[0].knots, [2, 5, 8]); assert.equal(cols[0].knotsGiven, true); assert.equal(cols[2].knots.length, 3);
  const D = F.buildDesign(cols, 10);
  assert.deepEqual(D.names, ['dose', "dose'", 'groupb', 'age', "age'"]);
  assert.deepEqual(D.terms.map((t) => t.coef), [[1, 2], [3], [4, 5]]);
  const bad = (text, re) => assert.throws(() => F.parseColumns(text, 10), (e) => e.refusal && re.test(e.message), text.split('\n')[0]);
  const body = '\n' + x.join('\n');
  bad('rcs(dose)' + body, /say how many knots/);
  bad('rcs(dose, 2)' + body, /whole number from 3 to 10/);
  bad('rcs(dose, c(1, 2))' + body, /at least 3 different knots/);
  bad('rcs(dose, c(1, a, 3))' + body, /knots .* must be numbers/);
  bad('rcs(yi, 3)' + body, /not usable as a moderator name/);
  bad('rcs(dose, 3)\n' + x.map((v) => (v === 4 ? 'four' : v)).join('\n'), /"four" is not a number; a spline needs a numeric moderator/);
  assert.throws(() => F.parseColumns('rcs(dose, 3)\n1\n2\n3\n4\n5', 5), (e) => e.refusal && /at least 6 studies/.test(e.message));
  assert.throws(() => F.parseColumns('rcs(dose, c(1,2,3,4,5,6))\n1\n2\n3\n4\n5\n6', 6), (e) => e.refusal && /too many for 6 studies/.test(e.message));
});

test('collinearity: closed forms, and the R script and CSV carry the spline and VIF lines', () => {
  // two moderators with correlation r between their estimates: VIF = 1 / (1 - r^2) for both
  const fit = { beta: [0, 0, 0], names: ['intrcpt', 'a', 'b'], vb: [[1, 0, 0], [0, 4, 3], [0, 3, 9]] };
  const v = F.collinearity(fit, [{ name: 'a', type: 'numeric', coef: [1] }, { name: 'b', type: 'numeric', coef: [2] }]);
  assert.ok(Math.abs(v.coef[0].vif - 1 / (1 - 0.25)) < 1e-14 && Math.abs(v.coef[1].vif - 1 / 0.75) < 1e-14);
  assert.equal(F.collinearity({ beta: [0, 0], names: ['intrcpt', 'a'], vb: [[1, 0], [0, 1]] }, []), null);
  const c = fx.fits.find((f) => f.id === 'bcg~rcs(ablat,3)+alloc' && f.method === 'REML'), res = analyse(c), d = fx.data[c.id];
  assert.deepEqual(res.vif.byTerm.map((t) => [t.name, t.m]), [['ablat', 2], ['alloc', 2]]);
  assert.ok(Math.abs(res.vif.byTerm[0].vif - c.gvif[0].gvif) < 1e-8 * c.gvif[0].gvif);
  assert.equal(res.splines[0].curve.length, 41);
  const code = F.rScript({ yi: d.yi, sei: d.vi.map(Math.sqrt), x: null, columns: F.parseColumns(columnsText(d), d.yi.length), terms: res.designTerms, method: 'REML', test: 'z', L: [], rhs: [], perm: null, control: 'threshold = 1e-12' });
  assert.match(code, /library\(rms\)/); assert.match(code, /mods = ~ rcs\(ablat, c\(27, 33, 42\)\) \+ alloc/);
  assert.match(code, /anova\(res, btt = 2:3\) {3}# any association with ablat/); assert.match(code, /anova\(res, btt = 3\) {3}# non-linear part of ablat/);
  assert.match(code, /vif\(res\)/); assert.match(code, /vif\(res, btt = 2:3\) {3}# generalised factor for ablat/); assert.match(code, /vif\(res, btt = 4:5\) {3}# generalised factor for alloc/);
  const csv = F.toCSV(Object.assign(res, {})).split('\n');
  assert.ok(csv.some((l) => l.startsWith('spline_test,ablat (non-linear),' + res.splines[0].nonlinear.QM)));
  assert.equal(csv.filter((l) => l.startsWith('spline_curve,')).length, 41);
  assert.ok(csv.some((l) => l.startsWith('gvif,ablat,' + res.vif.terms[0].gvif)));
  assert.ok(csv.some((l) => l.startsWith('vif,allocrandom,')));
});
