import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { input, reference, loadEngine, comparisons, checkGroup, near } from './r/mh-peto-edge-harness.mjs';

const oracle = reference();
const engine = loadEngine();
const groups = comparisons(engine,oracle);

test('P10 control: native R fixture, exact inputs, generator and package versions', () => {
  assert.equal(oracle.schema,'mh-peto-edge-reference-v1');
  assert.deepEqual(oracle.input,input);
  for (const name of ['input','script']) {
    const file = name === 'input' ? 'mh-peto-edge-input.json' : 'mh-peto-edge-reference.R';
    const bytes = readFileSync(new URL(`./r/${file}`,import.meta.url));
    assert.equal(oracle.provenance[`${name}_md5`],createHash('md5').update(String(bytes).replace(/\r\n/g, '\n')).digest('hex'));
  }
  assert.match(oracle.provenance.R,/^R version /);
  for (const pkg of ['metafor','meta','metadat','jsonlite']) assert.match(oracle.provenance.packages[pkg],/^\d+\./);
  assert.equal(Object.keys(oracle.configurations).length,input.cases.length*3);
  assert.equal(oracle.provenance.numeric_precision,'jsonlite digits=NA');
});

for (const group of groups) test(`P10 parity: ${group.name}`, () => checkGroup(group));

// R's k.yi counts informative Peto tables. The old draft used k (all retained
// input rows), producing twelve TODOs. Compare the native informative counts
// directly, including actual leaveOneOut output and non-estimable omissions.
for (const cfg of input.cases) {
  const ref = oracle.configurations[`${cfg.id}|OR`];
  const fits = [{ name: 'full', actual: engine.analyse(cfg.rows, 'OR'), ref: ref.peto }];
  if (ref.loo) {
    const loo = engine.leaveOneOut(cfg.rows, 'OR');
    ref.loo.forEach((r, i) => fits.push({ name: `omit${i + 1}`, actual: loo.rows[i], ref: r.peto }));
  }
  for (const fit of fits) test(`P10 Peto count parity: ${cfg.id}|${fit.name}`, () => {
    const actual = fit.name === 'full' ? fit.actual.het.peto : fit.actual.peto;
    if (fit.ref.error) {
      assert.equal(actual.k, 0);
      assert.equal(actual.df, null);
      for (const key of ['QE', 'QEp', 'I2', 'H2']) assert.equal(actual[key], null);
      if (fit.name === 'full') assert.equal(fit.actual.petoFit, null);
      else assert.equal(actual.beta, null);
    } else {
      for (const key of ['k', 'df', 'QE', 'QEp', 'I2', 'H2']) {
        near(actual[key], fit.ref.values[key], `${cfg.id}|${fit.name}.${key}`);
      }
    }
  });
}

test('P10 control: Peto counts exclude uninformative tables', () => {
  for (const [id, k] of [['regular_control', 3], ['one_informative', 1], ['loo_boundary', 2]]) {
    const ref = oracle.configurations[`${id}|OR`].peto.values;
    assert.equal(ref.k, k);
    assert.equal(ref.df, k - 1);
  }
});

test('P10 planted defect: Peto includes uninformative tables in Q degrees of freedom', () => {
  const cfg = input.cases.find(c => c.id === 'loo_boundary');
  const ref = oracle.configurations['loo_boundary|OR'].peto.values;
  near(engine.analyse(cfg.rows, 'OR').het.peto.QEp, ref.QEp, 'unchanged-engine control');
  const mutant = loadEngine([
    'if ((a === 0 && c === 0) || (b === 0 && d === 0)) { yi.push(NaN); vi.push(NaN); return; }',
    'if ((a === 0 && c === 0) || (b === 0 && d === 0)) { yi.push(0); vi.push(Infinity); return; }',
  ]).analyse(cfg.rows, 'OR').het.peto;
  for (const key of ['k', 'df', 'QEp']) {
    assert.throws(() => near(mutant[key], ref[key], `planted wrong ${key}`), { code: 'ERR_ASSERTION' });
  }
});

test('P10 control: homogeneous DL tau2=0 and heterogeneous DL tau2>0 are exercised', () => {
  for (const measure of ['OR','RR','RD']) {
    assert.equal(oracle.configurations[`exact_null|${measure}`].dl.values.tau2,0);
    assert.ok(oracle.configurations[`dl_heterogeneous|${measure}`].dl.values.tau2>0);
  }
});
test('P10 control: comparison rejects missing, NaN, infinity and false zero evidence', () => {
  for (const bad of [undefined,NaN,Infinity,'0',false]) assert.throws(() => near(bad,0,'invalid'));
  assert.throws(() => near(0,null,'undefined is not zero'));
  assert.throws(() => near(null,0,'zero is not undefined'));
});

// Mutate only the in-memory source. The unchanged engine is the positive control;
// each mutant must fail the very same fresh-R assertion. No production files change.
const plants = [
  ['CI quantile rounded to 1.96',['var Z975 = 1.959963984540054;','var Z975 = 1.96;'],'two_single_zero|OR|mh.inference'],
  ['Peto finite population variance',['(n * n * (n - 1))','(n * n * n)'],'two_unbalanced|OR|peto.inference'],
  ['heterogeneity degrees of freedom',['var df = k - 1, I2 = Math.max(0, 100 * (Q - df) / Q);','var df = k, I2 = Math.max(0, 100 * (Q - df) / Q);'],'two_unbalanced|OR|mh.effective-count'],
  ['metabin zero-cell increment',["var inc = (incl && (n1 - a === 0 || a === 0 || n2 - c === 0 || c === 0)) ? 0.5 : 0;","var inc = (incl && (n1 - a === 0 || a === 0 || n2 - c === 0 || c === 0)) ? 1 : 0;"],'two_single_zero|OR|meta.inference'],
  ['per-study RD uses corrected counts',['var p1 = r.e1 / r.n1, p2 = r.e2 / r.n2;','var p1 = a / (a+b), p2 = c / (c+d);'],'two_single_zero|RD|study.intervals'],
];
for (const [name,mutation,id] of plants) test(`P10 planted defect: ${name}`, () => {
  checkGroup(groups.find(g => g.name === id));
  const changed = comparisons(loadEngine(mutation),oracle).find(g => g.name === id);
  assert.throws(() => checkGroup(changed),{code:'ERR_ASSERTION'});
});
test('P10 planted defect: leave-one-out removes the wrong table', () => {
  const cfg = input.cases.find(c => c.id === 'loo_boundary');
  const mutation = ['return j !== i; }), measure)), flags = {};','return j !== (i + 1) % rows.length; }), measure)), flags = {};'];
  const altered = loadEngine(mutation).leaveOneOut(cfg.rows,'OR');
  const ref = oracle.configurations['loo_boundary|OR'].loo[0].mh.values;
  const correct = engine.leaveOneOut(cfg.rows,'OR').rows[0].mh;
  near(correct.beta,ref.beta,'control first omission');
  assert.throws(() => near(altered.rows[0].mh.beta,ref.beta,'wrong omission'),{code:'ERR_ASSERTION'});
});
