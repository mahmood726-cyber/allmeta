// IPD-Meta-Pro multiple imputation: fills covariates from trial, arm, outcome and other covariates; never the outcome or the arm.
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

// Three trials with mean age near 50, 60 and 70; age also rises with height. Every fifth age is blank, three outcomes and one arm are blank.
const rows = [0, 1, 2].flatMap(s => Array.from({ length: 80 }, (_, i) => {
  const height = 160 + (i * 7) % 20, truth = 50 + 10 * s + 0.5 * (height - 170) + 2 * Math.sin(i * 1.7 + s);
  return { patient_id: s * 100 + i, study: 'T' + s, treatment: i % 2 ? 'Treatment' : 'Control', outcome: Number((20 + 0.1 * truth + Math.cos(i * 2.3)).toFixed(2)), height, age: Number(truth.toFixed(1)), truth };
}));
rows.forEach((r, i) => { if (i % 5 === 3) r.age = null; });
rows[7].outcome = rows[90].outcome = rows[200].outcome = null;
rows[8].treatment = '';
const truth = rows.map(r => r.truth);
const data = rows.map(({ truth, ...r }) => r);
call(`(() => {
  APP.data = __d; APP.variables = Object.keys(__d[0]);
  APP.config = { ...APP.config, outcomeType: 'continuous', studyVar: 'study', treatmentVar: 'treatment', eventVar: 'outcome', timeVar: '' };
  for (const [id, v] of [['varStudy', 'study'], ['varTreatment', 'treatment'], ['varEvent', 'outcome'], ['varTime', ''], ['outcomeType', 'continuous']]) document.getElementById(id).value = v;
  return 1;
})()`, data);
const sets = call('MICEImputation.runMICE({ nImputations: 10, maxIterations: 5 })');
const blank = data.map((r, i) => r.age === null ? i : -1).filter(i => i >= 0);
const mean = x => x.reduce((a, b) => a + b, 0) / x.length;

test('imputed ages follow the trial and the other covariates', () => {
  assert.equal(sets.length, 10);
  for (const s of [0, 1, 2]) {
    const idx = blank.filter(i => data[i].study === 'T' + s);
    const got = mean(sets.flatMap(d => idx.map(i => d[i].age))), want = mean(idx.map(i => truth[i]));
    assert.ok(Math.abs(got - want) < 1, `trial ${s}: imputed mean ${got}, true mean ${want}`);
  }
  // Within trials: error of single imputed values about sqrt(2) times the residual SD (1.4), not the spread of age (3.2)
  const rmse = Math.sqrt(mean(sets.flatMap(d => blank.map(i => (d[i].age - truth[i]) ** 2))));
  assert.ok(rmse < 2.8, `RMSE ${rmse}`);
  const observed = new Set(data.map(r => r.age));
  assert.ok(sets.every(d => blank.every(i => observed.has(d[i].age))), 'matching takes values that were observed');
});

test('blank outcomes and arms stay blank, observed values stay as they are', () => {
  for (const d of sets) d.forEach((r, i) => {
    for (const k of ['outcome', 'treatment', 'study', 'height']) assert.equal(r[k], data[i][k], `${k}, row ${i}`);
    if (data[i].age !== null) assert.equal(r.age, data[i].age);
  });
});

test('the page does not claim to pool over imputed datasets', () => {
  const src = p.run('showMICEImputationModal.toString() + runMICEFromModal.toString()');
  assert.doesNotMatch(src, /Results are pooled|run analysis to pool/);
  const r = call(`BeyondR40.multipleImputationIPD(__d, ['age', 'sex'], 'study')`, data.map((r, i) => ({ ...r, sex: i % 9 === 0 ? '' : 'M' })));
  assert.deepEqual(r.missingValues.map(x => [x.variable, x.missing]), [['age', 48], ['sex', 27]]);
});

test('a trial that never recorded the covariate gets values like those of the other trials, not of their most extreme patients', () => {
  // Trial means near 50, 60 and 70 in T0 to T2 (SD about 3.2 in a trial); T3 has no ages at all
  const four = [...data, ...data.slice(0, 80).map(r => ({ ...r, patient_id: r.patient_id + 900, study: 'T3', age: null }))];
  const runs = call('(APP.data = __d, MICEImputation.runMICE({ nImputations: 20, maxIterations: 5 }))', four).map(d => d.filter(r => r.study === 'T3').map(r => r.age));
  for (const ages of runs) {
    const m = mean(ages), sd = Math.sqrt(mean(ages.map(a => (a - m) ** 2)));
    assert.ok(m > 47 && m < 73 && sd > 1.5, `mean ${m}, SD ${sd}`); // SD near 0 and ages at the ends of the range before
    assert.ok(new Set(ages).size > 15, `only ${new Set(ages).size} different ages for 80 patients`);
  }
});
