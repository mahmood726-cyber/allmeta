// dosresmeta 2.2.0 fault register, lane l2, topics Two-stage, One-stage, Random effects
// (I015, I021, I022, I071-I073, I133, I135, I147-I149 and the row-order neighbours of I017).
// What is pinned: the parts of the dose-response-ma page that do not show these specific faults on the tested
// inputs. The default REML/ML stopping point does depend on the dose unit, as in dosresmeta (I015, I073);
// that is the subject of draft PR #1584 and is not pinned here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const require = createRequire(import.meta.url);
const DR = require('../../../../shared/dose-response.js');
globalThis.AlmDoseResponse = DR;
const FP = require('../../../../dose-response-ma/fracpol.js');
const page = dosePage();
const rows = page.exampleRows;
const parse = lines => { const by = new Map();
  for (const line of lines) { const p = line.split(',').map(s => s.trim()); if (!by.has(p[0])) by.set(p[0], { id: p[0], rows: [] });
    by.get(p[0]).rows.push({ dose: +p[1], cases: +p[2], n: +p[3], logrr: +p[4], se: p[5] === '' ? null : +p[5], type: p[6] }); }
  return [...by.values()]; };
const studies = parse(rows);
const scaled = f => studies.map(s => ({ id: s.id, rows: s.rows.map(r => ({ ...r, dose: r.dose * f })) }));
const FACTORS = [1e-6, 1e-3, 1, 1e3, 1e6];
const MODELS = [['linear', {}], ['quadratic', {}], ['3-knot spline', { model: 'rcs', knots: 3 }], ['4-knot spline', { model: 'rcs', knots: 4 }]];
// log RR and SE at the dose that is 30 in the entered unit against 5
const at30 = (f, o) => { const r = DR.fitDR(scaled(f), o); assert.ok(r.ok, `dose x ${f}: ${r.error}`); return r.predict([30 * f], 5 * f)[0]; };

test('I015, I073: fixed-effect fits do not change with the dose unit, from x 1e-6 to x 1e6 (every curve, both approaches)', () => {
  for (const [name, m] of MODELS) for (const proc of ['2stage', '1stage']) {
    const o = { model: m.model || name, knots: m.knots, proc, method: 'fixed' }, base = at30(1, o);
    for (const f of FACTORS) { const p = at30(f, o);
      assert.ok(Math.abs(p.logRR - base.logRR) <= 1e-9 * base.se && Math.abs(p.se - base.se) <= 1e-9 * base.se, `${name} ${proc} dose x ${f}: ${p.logRR} ± ${p.se} against ${base.logRR} ± ${base.se}`); }
  }
});

test('I015, I073: REML and ML carried to the optimum (opts.polish) do not change with the dose unit, from x 1e-3 to x 1e6', () => {
  for (const [name, m] of MODELS) for (const proc of ['2stage', '1stage']) for (const method of ['reml', 'ml']) {
    const o = { model: m.model || name, knots: m.knots, proc, method, polish: true }, base = at30(1, o);
    for (const f of [1e-3, 1e3, 1e6]) { const p = at30(f, o);
      assert.ok(Math.abs(p.logRR - base.logRR) <= 1e-6 * base.se && Math.abs(p.se - base.se) <= 1e-6 * base.se, `${name} ${proc} ${method} dose x ${f}: ${p.logRR} ± ${p.se} against ${base.logRR} ± ${base.se}`); }
  }
});

test('I015: the linear two-stage default (dosresmeta stopping rule) moves by less than 1e-5 SE between units', () => {
  for (const method of ['reml', 'ml']) { const o = { model: 'linear', proc: '2stage', method }, base = at30(1, o);
    for (const f of FACTORS) assert.ok(Math.abs(at30(f, o).logRR - base.logRR) <= 1e-5 * base.se, `${method} dose x ${f}`); }
});

test('a fractional polynomial with a typed shift that is scaled with the unit does not change with the unit (fixed effect)', () => {
  for (const powers of [[0.5], [0, 1], [-1, -1]]) {
    const pred = f => { const r = FP.fit(scaled(f), powers, { shift: 0.5 * f, method: 'fixed' }); assert.ok(r.ok, r.error); return r.predict([30 * f], 5 * f)[0]; }, base = pred(1);
    for (const f of [1e-3, 1e3]) { const p = pred(f); assert.ok(Math.abs(p.logRR - base.logRR) <= 1e-8 * base.se && Math.abs(p.se - base.se) <= 1e-8 * base.se, `FP(${powers}) dose x ${f}: ${p.logRR} against ${base.logRR}`); }
  }
});

// I071: 18 of 26 one-stage quadratic fits to dosresmeta's data stop at 100 evaluations; on alcohol_cvd REML the RR at 30 g
// is 0.758 at the stop and 0.794 with maxiter = 5000 (webR). I135: the warning does not say which setting to change.
test('I071, I135: a one-stage fit that stops at the 100-evaluation cap says so, and the engine can carry it on', () => {
  const r = page.run({ shape: 'quadratic', proc: '1stage', method: 'REML', pdoses: '30' });
  assert.equal(r.last.converged, false);
  assert.match(r.messages, /stopped at its iteration limit \(100 likelihood evaluations, dosresmeta's default\) before converging/);
  assert.ok(Math.abs(r.last.predictions[0].rr - 0.758) < 2e-3, `RR at 30 at the cap: ${r.last.predictions[0].rr} (dosresmeta 0.7579)`);
  // dosresmeta's unrounded alcohol_cvd rows (the page example is rounded to 6 decimals)
  const full = JSON.parse(readFileSync(new URL('../_dr_data_full.json', import.meta.url), 'utf8')).map((rows, i) => ({ id: String(i + 1), rows }));
  const more = DR.fitDR(full, { model: 'quadratic', proc: '1stage', method: 'reml', maxiter: 5000 });
  assert.equal(more.converged, true);
  assert.ok(Math.abs(more.coef[0] - -0.030232434) < 1e-8 && Math.abs(more.coef[1] - 0.000751435) < 1e-8, `maxiter 5000: ${more.coef} (dosresmeta -0.030232434, 0.000751435)`);
  assert.ok(Math.abs(more.predict([30], 0)[0].rr - 0.79399) < 1e-5, `RR at 30 with maxiter 5000: ${more.predict([30], 0)[0].rr} (dosresmeta 0.79399)`);
  const top = DR.fitDR(full, { model: 'quadratic', proc: '1stage', method: 'reml', polish: true });
  assert.ok(Math.abs(top.logLik - more.logLik) < 1e-6 && Math.abs(top.predict([30], 0)[0].rr - 0.79399) < 1e-4, 'the fit carried to the optimum agrees with the long run');
  const linear = page.run({ proc: '1stage', method: 'REML' });
  assert.equal(linear.last.converged, true); assert.doesNotMatch(linear.messages, /iteration limit/);
});

// Row order: dosresmeta silently changes the pooled slope when a study's rows are not adjacent (-0.0005 instead of -0.0044)
// and its BLUPs and vpc assume the reference is each study's first row (I021, I022).
test('rows of a study in any order, or interleaved with other studies, give the same study coefficients, Psi and pooled curve', () => {
  const reversed = []; for (const s of studies) reversed.push(...rows.filter(l => l.split(',')[0].trim() === s.id).reverse());
  const interleaved = rows.slice().sort((a, b) => +a.split(',')[1] - +b.split(',')[1]);           // all studies mixed, by dose
  const refLast = []; for (const s of studies) { const mine = rows.filter(l => l.split(',')[0].trim() === s.id); refLast.push(...mine.slice(1), mine[0]); }
  for (const o of [{ shape: 'linear' }, { shape: 'quadratic' }, { shape: 'spline3', method: 'ML' }, { shape: 'quadratic', proc: '1stage' }, { shape: 'linear', cov: 'h' }, { shape: 'linear', method: 'PM' }]) {
    const base = page.run({ ...o, data: rows.join('\n') }).last;
    for (const [name, data] of [['reversed', reversed], ['interleaved', interleaved], ['reference last', refLast]]) {
      const r = page.run({ ...o, data: data.join('\n') }).last, tag = `${JSON.stringify(o)} ${name}`;
      assert.equal(r.k, 6, tag);
      const id = p => p.id, mine = new Map(r.perStudy.map(p => [id(p), p]));
      for (const p of base.perStudy) p.beta.forEach((b, j) => assert.ok(Math.abs(mine.get(p.id).beta[j] - b) <= 1e-9 * Math.sqrt(p.cov[j][j]), `${tag}: study ${p.id} coefficient ${j + 1}`));
      // interleaving changes the order of the studies, which moves an iterative fit in its last digits
      base.beta.forEach((b, j) => assert.ok(Math.abs(r.beta[j] - b) <= 1e-5 * Math.sqrt(base.cov[j][j]), `${tag}: pooled coefficient ${j + 1}: ${r.beta[j]} against ${b}`));
      if (base.Psi) base.Psi.forEach((row, a) => row.forEach((v, b) => assert.ok(Math.abs(r.Psi[a][b] - v) <= 1e-4 * Math.max(base.Psi[a][a], base.Psi[b][b]), `${tag}: Psi[${a}][${b}] ${r.Psi[a][b]} against ${v}`)));
    }
  }
});

test('I021, I022, I147-I149: the page reports no BLUPs and no variance partition coefficients', () => {
  const r = page.run({ shape: 'quadratic', proc: '1stage' });
  for (const key of Object.keys(r.last)) assert.doesNotMatch(key, /blup|vpc/i);
  assert.match(r.studies, /— \(one-stage\)/); // no per-study coefficients are claimed for a one-stage fit
});
