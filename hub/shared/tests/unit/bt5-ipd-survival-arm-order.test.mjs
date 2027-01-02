// IPD-Meta-Pro survival buttons 23-28: the control arm must not depend on the order of the rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };

// Three trials, 40 + 40 patients; times at exponential quantiles, the "new" arm lives twice as long. Rows of trial 2 start with the new arm.
const rows = (control, treated) => [0, 1, 2].flatMap(s => (s === 1 ? [1, 0] : [0, 1]).flatMap(arm => Array.from({ length: 40 }, (_, i) => {
  const t = -Math.log(1 - (i + 0.5) / 40) * 10 * (arm ? 2 : 1) * (1 + s / 10);
  return { study: 'T' + s, treatment: arm ? treated : control, time: Math.min(Number(t.toFixed(3)), 40), event: t > 40 ? 0 : 1 };
})));
const bundle = r => call(`buildValidatedSurvivalFeatureBundle(__d, { studyVar: 'study' })`, r);
const ratios = r => bundle(r).studies.map(s => Object.entries(s).find(([k]) => k.startsWith("landmark"))[1].hr);

test('labels that do not say which arm is the control are refused', () => {
  assert.match(bundle(rows('Drug A', 'Drug B')).error || '', /control arm cannot be told/);
  assert.match(bundle(rows('1', '2')).error || '', /control arm cannot be told/);
});

test('one recognisable arm is enough, in any row order', () => {
  const want = ratios(rows('Control', 'Treatment'));
  assert.equal(want.length, 3);
  assert.ok(want.every(x => x < 1), "hazard ratio below 1 in every trial");
  assert.deepEqual(ratios(rows('Placebo', 'Drug B')), want);
});

test('control labels that Run Analysis knows are accepted here too', () => {
  const want = ratios(rows('Control', 'Treatment'));
  for (const control of ['Usual care', 'Sham', 'SoC', 'Reference']) assert.deepEqual(ratios(rows(control, 'Drug X')), want, control);
});
