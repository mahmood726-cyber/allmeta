// nma-pro-v2 (NMA Pro v8.0): the dose-response model must use both doses of a row, must not depend on the direction
// a row is typed in, and must not depend on the dose unit. Runs the page's own DoseResponseNMA (main inline script).
// Reference: R 4.5.1, optimize() over log(ED50) of the weighted residual sum of squares of y = Emax * (f(d1) - f(d2)),
// f(d) = d / (ED50 + d): ED50 = 20.19214891, Emax = -1.174759703, RSS = 1.628733379.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, effectRow } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const DR = get('DoseResponseNMA');
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);

const RAW = [[5,0,-0.20,0.10],[10,0,-0.45,0.12],[20,0,-0.55,0.11],[40,0,-0.85,0.10],[80,0,-0.90,0.13],[40,10,-0.42,0.12],
  [80,20,-0.30,0.14],[0,40,0.75,0.11],[10,0,-0.35,0.10],[20,5,-0.40,0.12]];
const blankZero = d => (d === 0 ? '' : d); // a placebo arm has no dose typed
const rows = ({ flip = () => false, scale = 1 } = {}) => RAW.map(([d1, d2, y, se], i) => flip(i)
  ? effectRow(`s${i + 1}`, d2 ? 'Drug' : 'Placebo', 'Drug', -y, se, { dose1: blankZero(d2 * scale), dose2: blankZero(d1 * scale) })
  : effectRow(`s${i + 1}`, 'Drug', d2 ? 'Drug' : 'Placebo', y, se, { dose1: blankZero(d1 * scale), dose2: blankZero(d2 * scale) }));
const fit = data => DR.analyze(data, { effectMeasure: 'SMD', modelType: 'emax' });

test('Emax and ED50 equal the R reference for the contrast model', () => {
  const r = fit(rows());
  assert.equal(r.applicable, true, r.message);
  close(r.parameters.ED50, 20.19214891, 2e-5, 'ED50');
  close(r.parameters.Emax, -1.174759703, 2e-6, 'Emax');
  close(r.RSS, 1.628733379, 1e-8, 'weighted residual sum of squares');
  assert.equal(r.parameters.E0, 0, 'no intercept: dose 0 against dose 0 is 0');
  assert.equal(r.nRows, 10);
});

test('the curve does not change when rows are typed the other way round', () => {
  const base = fit(rows());
  for (const flip of [() => true, i => i % 2 === 0, i => i === 7]) {
    const r = fit(rows({ flip }));
    close(r.parameters.ED50, base.parameters.ED50, 1e-7, 'ED50');
    close(r.parameters.Emax, base.parameters.Emax, 1e-9, 'Emax');
  }
});

test('the dose unit does not change the curve (mg or g)', () => {
  const base = fit(rows());
  for (const scale of [0.001, 1000]) {
    const r = fit(rows({ scale }));
    assert.equal(r.applicable, true, r.message);
    close(r.parameters.ED50 / scale, base.parameters.ED50, 1e-6, `ED50 with doses x ${scale}`);
    close(r.parameters.Emax, base.parameters.Emax, 1e-8, `Emax with doses x ${scale}`);
  }
});

test('exact Emax data are recovered, head-to-head dose comparisons included', () => {
  const f = d => -1.5 * d / (25 + d);
  const data = [[10, 0], [25, 0], [50, 0], [100, 0], [100, 25], [50, 10], [200, 50]].map(([a, b], i) =>
    effectRow(`e${i}`, 'Drug', b ? 'Drug' : 'Placebo', f(a) - f(b), 0.1, { dose1: a, dose2: blankZero(b) }));
  const r = fit(data);
  close(r.parameters.ED50, 25, 1e-5, 'ED50');
  close(r.parameters.Emax, -1.5, 1e-6, 'Emax');
  assert.equal(r.ed50AtBound, false);
  // plotted points sit on the curve: the row's effect plus the fitted effect of its lower dose
  r.doseData.forEach(p => close(p.yi, f(p.dose), 1e-5, `point at dose ${p.dose}`));
});

test('rows without a dose, or with the same dose on both sides, are left out and counted', () => {
  const data = rows();
  data.push(effectRow('nodose', 'Drug', 'Placebo', -0.5, 0.1, { dose1: '', dose2: '' }));
  data.push(effectRow('same', 'Drug', 'Drug', -0.5, 0.1, { dose1: 20, dose2: 20 }));
  const r = fit(data);
  assert.equal(r.nRows, 10);
  assert.equal(r.nSkipped, 1, 'the same-dose row is counted as left out; the row with no dose is not a dose row');
  close(r.parameters.ED50, 20.19214891, 2e-5, 'ED50 unchanged');
});
