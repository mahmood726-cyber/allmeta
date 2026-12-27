import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// nma-pro-v2, "MAIC/STC" button. Reference: base R, fixtures/nma-pro-maic-reference.R.
const html = readFileSync(new URL('../../../../nma-pro-v2/nma-pro-v8.0.html', import.meta.url), 'utf8');
const R = JSON.parse(readFileSync(new URL('../fixtures/nma-pro-maic-reference.json', import.meta.url), 'utf8'));
const cut = (from, to) => { const s = html.indexOf(from); assert.ok(s > 0, from); const e = html.indexOf(to, s); assert.ok(e > s, to); return html.slice(s, e); };
const braces = from => { // one object literal, comments skipped
  const s = html.indexOf(from); assert.ok(s > 0, from);
  for (let i = html.indexOf('{', s), d = 0; i < html.length; i++) {
    if (html[i] === '/' && html[i + 1] === '/') { i = html.indexOf('\n', i); continue; }
    if (html[i] === '{') d++; else if (html[i] === '}' && !--d) return html.slice(s, i + 1) + ';\n';
  }
};
const page = vm.runInNewContext(
  braces('const Matrix={') + cut('const MAICAnalysis={', 'const ValueOfInformation={') + ';({MAICAnalysis})',
  { getCritVal: () => 1.959963984540054, AppState: {}, Math, Number, TreatmentRanking: { createSeededRNG: seed => {
    let x = seed; const random = () => (x = (x * 16807) % 2147483647) / 2147483647;
    return { random, rnorm: (m, s) => m + s * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()) };
  } } });
const M = page.MAICAnalysis;
const ipd = (y = R.y) => ({ treatment: 'A', comparator: 'P', patients: R.arm.map((arm, i) => ({ arm, age: R.age[i], male: R.male[i], outcome: y[i] })) });
const agg = { meanAge: R.target[0], propMale: R.target[1] };
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: page ${a}, R ${b}`);

test('nma-pro MAIC: the weights match the target means and equal the method-of-moments weights of R', () => {
  const r = M.analyze(ipd(), agg, { effectMeasure: 'OR' });
  assert.equal(r.applicable, true);
  for (const c of r.covariateBalance) { assert.equal(c.balanced, true, c.covariate); close(+c.after, c.target, 0.005, c.covariate); }
  close(r.effectiveESS, R.ess[0], 1e-6, 'ESS');
  assert.equal(r.weights.min, R.wmin[0].toFixed(3));
  assert.equal(r.weights.max, R.wmax[0].toFixed(3));
});

test('nma-pro MAIC: weighted OR, RR and RD with HC0 standard errors equal R', () => {
  for (const em of ['OR', 'RR', 'RD']) {
    const r = M.analyze(ipd(), agg, { effectMeasure: em });
    close(r.adjustedEffect, R[em][0], 1e-6, em);
    close(r.adjustedSE, R[em][1], 1e-6, em + ' SE');
  }
});

test('nma-pro MAIC: the SE of a mean difference scales with the outcome', () => {
  const a = M.analyze(ipd(), agg, { effectMeasure: 'SMD' }), b = M.analyze(ipd(R.y.map(v => 10 * v)), agg, { effectMeasure: 'SMD' });
  close(b.adjustedSE / a.adjustedSE, 10, 1e-9, 'ratio');
  assert.match(a.effectLabel, /not standardised/);
});

test('nma-pro MAIC: a target that no weights can reach, a hazard ratio and an arm without events are refused', () => {
  assert.match(M.analyze(ipd(), { meanAge: 90, propMale: 0.55 }, {}).message, /age: it lies outside the range/);
  assert.match(M.analyze(ipd(), { meanAge: 40.1, propMale: 0.999 }, {}).message, /No weights match all target means/);
  assert.match(M.analyze(ipd(), agg, { effectMeasure: 'HR' }).message, /event times/);
  const none = R.y.map((v, i) => R.arm[i] === 'P' ? 0 : v);
  assert.equal(M.analyze(ipd(none), agg, { effectMeasure: 'OR' }).applicable, false);
  assert.equal(M.analyze(ipd(none), agg, { effectMeasure: 'RD' }).applicable, true);
});

test('nma-pro MAIC: a covariate that already equals the target for every patient is accepted', () => {
  const s = ipd(); s.patients.forEach(p => { p.male = 1; });
  const r = M.analyze(s, { meanAge: R.target[0], propMale: 1 }, {});
  assert.equal(r.applicable, true);
  assert.ok(r.covariateBalance.every(c => c.balanced));
});

test('nma-pro MAIC: the built-in demonstration is matched and says that its data are simulated', () => {
  const d = M.generateDemo({ treatments: ['P', 'A', 'B'] });
  const r = M.analyze(d.ipdStudy, d.aggStudy, { effectMeasure: 'OR' });
  assert.ok(r.covariateBalance.every(c => c.balanced), JSON.stringify(r.covariateBalance));
  assert.ok(r.effectiveESS < r.originalESS - 1);
  assert.match(html, /do not report these numbers/);
});

// Second check: the last Newton step was refused when rounding kept the criterion from falling, and a target with good
// overlap was then reported as "No weights match all target means at once".
test('nma-pro MAIC: every target inside the data is matched', () => {
  const patients = Array.from({ length: 137 }, (_, i) => ({ arm: i % 2 ? 'A' : 'P', age: 40 + (i * 37 % 101) * 0.45, male: i * 7 % 10 < 7 ? 1 : 0, outcome: i * 11 % 5 < 2 ? 1 : 0 }));
  const refused = [];
  for (let meanAge = 46; meanAge <= 80; meanAge++) for (const propMale of [0.52, 0.6, 0.7, 0.8, 0.85, 0.9]) {
    const r = M.analyze({ treatment: 'A', comparator: 'P', patients }, { meanAge, propMale }, { effectMeasure: 'RD' });
    if (!r.applicable || !r.covariateBalance.every(c => c.balanced)) refused.push([meanAge, propMale]);
  }
  assert.deepEqual(refused, []);
});
