// dta-sroc "Pooled diagnostic odds ratio and likelihood ratios" panel (dta-sroc/uni-panel.js) against R:
// metafor 4.8-0 rma(method = "DL") + confint() and rma.mh() on the continuity-corrected tables (the page's numbers),
// and mada 0.5.12 madauni() + summary() (the numbers the page reports as "mada prints ...").
// Fixture: dta-sroc/validate/madauni-reference.json, written by madauni-reference.R + madauni-reference-build.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const U = require('../../../../dta-sroc/uni-panel.js');
const fx = JSON.parse(read('dta-sroc/validate/madauni-reference.json'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const studiesOf = (id) => { const d = fx.data[id]; return d.TP.map((_, i) => ({ TP: d.TP[i], FN: d.FN[i], FP: d.FP[i], TN: d.TN[i] })); };

test('fixture provenance: mada 0.5.12, metafor 4.8-0, script hash, coverage', () => {
  const p = fx.provenance;
  assert.equal(p.mada, '0.5.12'); assert.equal(p.metafor, '4.8.0');
  assert.equal(p.script_md5, crypto.createHash('md5').update(read('dta-sroc/validate/madauni-reference.R').replace(/\r\n/g, '\n')).digest('hex'));
  assert.ok(Object.keys(fx.data).length >= 18);
  assert.ok(fx.cases.length >= 250);
  for (const c of fx.cases) assert.ok(c.mada && c.metafor, `${c.id} ${c.control} ${c.type}: both references present`);
  for (const ctl of U.CONTROLS) for (const ty of U.TYPES) assert.ok(fx.cases.some((c) => c.control === ctl && c.type === ty));
});

test('DSL: estimate, SE, interval, z, p, tau^2, Q, I^2 and the Q-profile intervals equal metafor rma(method = "DL") + confint()', () => {
  const bad = []; let n = 0, worst = 0;
  const near = (tag, a, b, tol = 1e-9) => { n++; const e = rel(a, b); if (e > worst) worst = e; if (!(e <= tol)) bad.push(`${tag}: app ${a} vs R ${b}`); };
  for (const c of fx.cases) {
    const r = U.pool(studiesOf(c.id), { type: c.type, method: 'DSL', control: c.control, level: c.level }), R = c.metafor, tag = `${c.id} ${c.control} ${c.level} ${c.type}`;
    r.studies.forEach((s, i) => { near(tag + ` yi[${i}]`, s.ln, R.yi[i]); near(tag + ` vi[${i}]`, s.se * s.se, R.vi[i]); });
    near(tag + ' beta', r.estimate, R.beta); near(tag + ' se', r.se, R.se); near(tag + ' ci.lb', r.lower, R.ci[0]); near(tag + ' ci.ub', r.upper, R.ci[1]);
    near(tag + ' z', r.z, R.zval); near(tag + ' p', r.p, R.pval); near(tag + ' tau2', r.tau2, R.tau2); near(tag + ' QE', r.Q, R.QE); near(tag + ' QEp', r.Qp, R.QEp);
    near(tag + ' I2', r.I2, R.I2, 1e-8);
    // confint(): metafor finds the roots with uniroot (tol 1e-13 here)
    near(tag + ' tau2.lb', r.tau2_lower, R.tau2_ci[0], 1e-8); near(tag + ' tau2.ub', r.tau2_upper, R.tau2_ci[1], 1e-8);
    near(tag + ' I2.lb', r.I2_lower, R.I2_ci[0], 1e-7); near(tag + ' I2.ub', r.I2_upper, R.I2_ci[1], 1e-7);
  }
  assert.deepEqual(bad.slice(0, 15), [], bad.length + ' of ' + n + ' values differ');
  console.log(`  DSL vs metafor: ${fx.cases.length} cases, ${n} values, largest difference ${worst.toExponential(2)}`);
});

test('MH: estimate, SE, interval and Q equal metafor rma.mh() on the corrected tables (odds ratio; likelihood ratios as risk ratios)', () => {
  const bad = []; let n = 0, worst = 0;
  const near = (tag, a, b, tol = 1e-10) => { n++; const e = rel(a, b); if (e > worst) worst = e; if (!(e <= tol)) bad.push(`${tag}: app ${a} vs R ${b}`); };
  for (const c of fx.cases) {
    const r = U.pool(studiesOf(c.id), { type: c.type, method: 'MH', control: c.control, level: c.level }), R = c.metafor, tag = `${c.id} ${c.control} ${c.level} ${c.type}`;
    near(tag + ' beta', r.estimate, R.mh_beta); near(tag + ' se', r.se, R.mh_se); near(tag + ' ci.lb', r.lower, R.mh_ci[0]); near(tag + ' ci.ub', r.upper, R.mh_ci[1]);
    near(tag + ' QE', r.Q, R.mh_QE, 1e-9); near(tag + ' QEp', r.Qp, R.mh_QEp, 1e-9);
  }
  assert.deepEqual(bad.slice(0, 15), [], bad.length + ' of ' + n + ' values differ');
  console.log(`  MH vs metafor: ${fx.cases.length} cases, ${n} values, largest difference ${worst.toExponential(2)}`);
});

test('result.mada reproduces what mada::madauni() and summary() print (DSL and MH)', () => {
  const bad = []; let n = 0;
  const near = (tag, a, b, tol = 1e-9) => { n++; if (!(rel(a, b) <= tol)) bad.push(`${tag}: app ${a} vs mada ${b}`); };
  for (const c of fx.cases) {
    const S = studiesOf(c.id), M = c.mada, tag = `${c.id} ${c.control} ${c.level} ${c.type}`;
    const d = U.pool(S, { type: c.type, method: 'DSL', control: c.control, level: c.level });
    near(tag + ' dsl coef', d.mada.coef, M.dsl_coef); near(tag + ' dsl vcov', d.mada.vcov, M.dsl_vcov); near(tag + ' tau_sq', d.mada.tau_sq, M.tau_sq);
    near(tag + ' mada Q', d.mada.Q, M.Q); near(tag + ' mada Qp', d.mada.Qp, M.Qp); near(tag + ' mada Isq', d.mada.Isq, M.Isq, 1e-8);
    near(tag + ' ci.lb', d.lower, M.ci[0]); near(tag + ' ci.ub', d.upper, M.ci[1]);
    // mada: uniroot with its default tolerance (about 1e-4 on tau^2)
    near(tag + ' mada tau_sq lower', d.mada.tau_sq_lower, M.tau_sq_ci[0], 5e-4); near(tag + ' mada tau_sq upper', d.mada.tau_sq_upper, M.tau_sq_ci[1], 5e-4);
    const h = U.pool(S, { type: c.type, method: 'MH', control: c.control, level: c.level });
    near(tag + ' mh coef', h.mada.coef, M.mh_coef); near(tag + ' mh vcov', h.mada.vcov, M.mh_vcov); near(tag + ' mh Q', h.mada.Q, M.mh_Q);
  }
  assert.deepEqual(bad.slice(0, 15), [], bad.length + ' of ' + n + ' values differ');
});

test('the documented differences from mada are real: its Q, I^2, tau^2 interval and MH variance are not the standard ones', () => {
  // Dementia (33 studies, zero cells): mada prints Q = 40.0 (p 0.16) and I^2 = 20% for the DOR where Cochran's Q is 244 and I^2 87%.
  const c = fx.cases.find((x) => x.id === 'Dementia' && x.control === 'all' && x.level === 0.95 && x.type === 'DOR');
  assert.ok(c.mada.Q < 45 && c.metafor.QE > 240);
  assert.ok(c.mada.Isq < 25 && c.metafor.I2 > 85);
  assert.ok(c.mada.tau_sq_ci[0] === 0 && c.metafor.tau2_ci[0] > 0.4);
  // without zero cells mada's MH estimate is the Mantel-Haenszel estimate, but its variances are not
  let agree = 0, vdiff = 0;
  for (const x of fx.cases) {
    const d = fx.data[x.id]; if ([...d.TP, ...d.FN, ...d.FP, ...d.TN].some((v) => v === 0)) continue;
    assert.ok(rel(x.mada.mh_coef, x.metafor.mh_beta) < 1e-10, `${x.id} ${x.type}`); agree++;
    if (Math.abs(x.mada.mh_vcov - x.metafor.mh_se ** 2) > 1e-3 * x.metafor.mh_se ** 2) vdiff++;
  }
  assert.ok(agree >= 30); assert.ok(vdiff >= agree * 0.9, `variance differs in ${vdiff} of ${agree}`);
});

test('distribution helpers, refusals, R script and CSV', () => {
  assert.ok(Math.abs(U._qnorm(0.975) - 1.959963984540054) < 1e-14);
  assert.ok(Math.abs(U._qnorm(0.95) - 1.6448536269514722) < 1e-14);
  assert.ok(Math.abs(U._qchisqUpper(0.025, 32) - 49.480437742971695) < 1e-9);
  assert.ok(Math.abs(U._pchisqUpper(3.841458820694124, 1) - 0.05) < 1e-12);
  const S = studiesOf('AuditC');
  assert.throws(() => U.pool(S.slice(0, 1), {}), /at least 2 studies/);
  assert.throws(() => U.pool(S, { control: 'none' }), /zero cell without continuity correction/);
  assert.throws(() => U.pool(S, { type: 'AUC' }), /Unknown measure/);
  assert.throws(() => U.pool([{ TP: 1, FP: -1, FN: 2, TN: 3 }, S[0]], {}), /FP must be a count/);
  assert.throws(() => U.pool(S, { level: 1.2 }), /confidence level/);
  const all = U.poolAll(S, { method: 'DSL' });
  assert.deepEqual(all.map((r) => r.type), ['DOR', 'posLR', 'negLR']);
  assert.equal(all[0].correctedStudies, S.length);
  assert.equal(U.pool(S, { control: 'single' }).correctedStudies, S.filter((s) => [s.TP, s.FP, s.FN, s.TN].includes(0)).length);
  const script = U.rScript(S, { method: 'MH', control: 'single', correction: 0.5, level: 0.95 });
  assert.match(script, /add <- ifelse\(rowSums\(d == 0\) > 0, 0\.5, 0\)/); assert.match(script, /rma\.mh\(ai = FN, bi = TP, ci = TN, di = FP, data = dc, measure = "RR"/);
  assert.match(script, /madauni\(d, type = ty, method = "MH", correction = 0\.5, correction\.control = "single"\)/);
  const csv = U.toCSV(all).trim().split('\n');
  assert.equal(csv.length, 4); assert.ok(csv.every((l) => l.split(',').length === 20));
});
