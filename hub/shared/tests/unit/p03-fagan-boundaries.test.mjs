import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

for (const [path, name] of [
  ['shared/dta-bivariate.js', 'AlmDTABivariate'],
  ['dta-sroc/plus-bivariate.js', 'AlmDTAPlusBivariate'],
]) {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8'), context);
  const { fagan } = context[name];

  test(`${path}: string zero prevalence keeps infinite-LR posteriors undefined`, () => {
    assert.deepEqual({ ...fagan(Infinity, 0.2, '0') }, { preProb: 0, postPos: NaN, postNeg: 0 });
    assert.deepEqual({ ...fagan(0.2, Infinity, '0') }, { preProb: 0, postPos: 0, postNeg: NaN });
  });

  test(`${path}: numeric strings match numeric inputs at boundaries and in the interior`, () => {
    for (const args of [[Infinity, 0.2, 0], [0.2, Infinity, 0], [8, 0, 1], [0, 8, 1],
      [8, 0.2, 0], [8, 0.2, 1], [Infinity, 0, 0.2], [0, Infinity, 0.2], [8, 0.2, 0.125]]) {
      assert.deepEqual({ ...fagan(...args.map(String)) }, { ...fagan(...args) });
    }
  });

  test(`${path}: infinite LR at zero prevalence has an undefined posterior`, () => {
    // Se=0.8, Sp=1: P(D | +) = (0*0.8) / (0*0.8 + 1*0) = 0/0.
    assert.deepEqual({ ...fagan(Infinity, 0.2, 0) }, { preProb: 0, postPos: NaN, postNeg: 0 });
    // The same posterior rule applies to either likelihood-ratio argument.
    assert.deepEqual({ ...fagan(0.2, Infinity, 0) }, { preProb: 0, postPos: 0, postNeg: NaN });
  });

  test(`${path}: zero LR at prevalence one keeps an undefined posterior`, () => {
    assert.deepEqual({ ...fagan(8, 0, 1) }, { preProb: 1, postPos: 1, postNeg: NaN });
    assert.deepEqual({ ...fagan(0, 8, 1) }, { preProb: 1, postPos: NaN, postNeg: 1 });
  });

  test(`${path}: defined boundary posteriors remain exact`, () => {
    assert.deepEqual({ ...fagan(8, 0.2, 0) }, { preProb: 0, postPos: 0, postNeg: 0 });
    assert.deepEqual({ ...fagan(8, 0.2, 1) }, { preProb: 1, postPos: 1, postNeg: 1 });
    assert.deepEqual({ ...fagan(Infinity, 0, 0.2) }, { preProb: 0.2, postPos: 1, postNeg: 0 });
  });
}
