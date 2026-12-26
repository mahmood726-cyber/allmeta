// IPD-Meta-Pro Beyond-R 15 (Ecological Bias) and 16 (DEFT): the within-trial interaction, checked against R, and a tested verdict.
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

const rows = [];
for (let s = 0; s < 5; s++) for (let i = 0; i < 40; i++) {
  const t = i % 2, c = 50 + 3 * s + (i * 7) % 11;
  const y = Number((20 + 0.3 * c - 2 * t + 0.1 * t * (c - 50) + 3 * Math.sin(i * (s + 2))).toFixed(4));
  rows.push({ study: 'T' + s, arm: t ? 'Treatment' : 'Control', arm01: t, age: c, y });
}
const near = (a, b, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 2e-4, `${what}: ${a}, R gives ${b}`);
// R 4.x: per trial lm(y ~ t * (age - mean(age))), pooled by metafor::rma REML; across trials lm(difference ~ mean age).
const R = { within: 0.0804915, withinSE: 0.0872590, across: 0.0894262, acrossSE: 0.0241611, diff: 0.0089347, p: 0.9213928 };

for (const arm of ['arm', 'arm01']) test(`within and across estimates agree with R, treatment column "${arm}"`, () => {
  const e = call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', '${arm}', 'age', 'study')`, rows);
  near(e.withinStudyEffect.estimate, R.within, 'within');
  near(e.withinStudyEffect.se, R.withinSE, 'within SE');
  near(e.acrossStudyEffect.estimate, R.across, 'across');
  near(e.acrossStudyEffect.se, R.acrossSE, 'across SE');
  const d = call(`BeyondR40.deftApproach(__d, 'y', '${arm}', 'age', 'study')`, rows);
  near(d.deftEstimate.estimate, R.within, 'DEFT');
});

test('the verdict rests on a test of the difference', () => {
  for (const m of ['ecologicalBiasDecomp', 'centeredOneStageInteractionIPD']) {
    const e = call(`BeyondR40.${m}(__d, 'y', 'arm', 'age', 'study')`, rows).ecologicalBias;
    near(e.pValue, R.p, `${m} p`);
    assert.match(e.interpretation, /No clear difference/);
  }
  // Two trials: the across-trial line fits exactly, so nothing can be tested.
  const two = call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', 'arm', 'age', 'study')`, rows.filter(r => r.study < 'T2'));
  assert.equal(two.ecologicalBias.pValue, null);
  assert.match(two.ecologicalBias.interpretation, /Not tested/);
});

test('arms that cannot be read give a message, not "no ecological bias"', () => {
  const e = call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', 'arm', 'age', 'study')`, rows.map(r => ({ ...r, arm: r.arm01 ? 'X' : 'Y' })));
  assert.match(e.error, /ambiguous/);
});

test('patients with a blank covariate, outcome or arm are left out, not read as 0', () => {
  const holes = blank => rows.map((r, i) => i % 6 === 0 ? { ...r, age: blank } : i % 7 === 0 ? { ...r, y: blank } : i % 11 === 0 ? { ...r, arm: blank } : r);
  const kept = rows.filter((r, i) => i % 6 && i % 7 && i % 11);
  const run = d => call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', 'arm', 'age', 'study')`, d);
  assert.ok(Number.isFinite(run(kept).withinStudyEffect.estimate));
  for (const blank of ['', ' ', null]) assert.deepEqual(run(holes(blank)), run(kept));
});

test('with few trials the test allows for the uncertain across-trial SE', () => {
  const d = rows.filter(r => r.study < 'T3').map(r => ({ ...r, y: Number((r.y + (r.study === 'T1' && r.arm01 ? 1.5 : 0)).toFixed(4)) }));
  const e = call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', 'arm', 'age', 'study')`, d);
  // R: Satterthwaite df = (k - 2) * (se / se_across)^4; 2 * pt(-|difference / se|, df). The normal curve gives p 0.9082.
  near(e.ecologicalBias.df, 1.1808492, 'df');
  near(e.ecologicalBias.pValue, 0.9246520, 'p');
  // R: confint(lm(difference ~ mean age, weights = n)); t with 1 degree of freedom
  near(e.acrossStudyEffect.ci.lower, -4.5237091, 'across lower');
  near(e.acrossStudyEffect.ci.upper, 4.6028881, 'across upper');
});

test('arm labels that Run Analysis reads are read here too', () => {
  for (const [control, treated] of [['Usual care', 'Drug X'], ['Control', 'Intervention'], ['Placebo', 'Aspirin'], ['Sham', 'Device']]) {
    const e = call(`BeyondR40.ecologicalBiasDecomp(__d, 'y', 'arm', 'age', 'study')`, rows.map(r => ({ ...r, arm: r.arm01 ? treated : control })));
    near(e.withinStudyEffect?.estimate, R.within, `${control} / ${treated}`);
  }
});
