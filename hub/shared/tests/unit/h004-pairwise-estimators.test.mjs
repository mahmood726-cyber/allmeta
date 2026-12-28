import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(fs.readFileSync(new URL('./h004-pairwise-estimators-reference.json', import.meta.url)));
const files = ['Pairwiseai/pairwise-pro-v2_2_evalue (5).html',
  'Pairwiseai/e156-submission/assets/pairwise-pro-v2_2_evalue (5).html'];
// Like neighbouring page-engine tests, execute the page's own named functions.
function engine(file) {
  const source = fs.readFileSync(new URL(file, root), 'utf8');
  const fn = name => {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${file}: missing ${name}`);
    let depth = 0;
    for (let i = source.indexOf('{', start); i < source.length; i++) {
      if (source[i] === '{') depth++;
      if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(`Unclosed ${name}`);
  };
  const ctx = vm.createContext({Math, log: {warn() {}}});
  vm.runInContext(['sum','mean','pnorm','estimateTau2_DL','estimateTau2_REML',
    'estimateTau2_ProfileLikelihood','estimateTau2_PM','estimateTau2_ML',
    'estimateTau2_HS','estimateTau2_SJ','estimateTau2_HE','estimateTau2_EB',
    'estimateTau2','calculatePooledEstimate'].map(fn).join('\n'), ctx);
  return ctx;
}
for (const file of files) {
  const api = engine(file);
  test(`${file}: EB refuses an unconverged estimate`, () => {
    assert.throws(() => api.estimateTau2_EB([-2,3],[.01,2],0), /EB.*converge/);
  });
  for (const fixture of ref.cases) for (const method of ['HS','SJ','EB']) {
    test(`${file}: ${fixture.id} ${method} matches independent R formula and pool`, () => {
      const fit = api.estimateTau2(fixture.y, fixture.v, method);
      const got = {...api.calculatePooledEstimate(fixture.y, fixture.v, fit.tau2),tau2:fit.tau2};
      const tolerance = method === 'EB' ? 1e-4 : 1e-6;
      assert.equal(fit.method, method);
      assert.equal(fit.converged, true);
      for (const [key, expected] of Object.entries(fixture.expected[method])) {
        const actual = Array.isArray(expected) ? got[key] : [got[key]];
        for (const [i, value] of (Array.isArray(expected) ? expected : [expected]).entries())
          assert.ok(Math.abs(actual[i]-value) <= tolerance,
            `${key}[${i}]: ${actual[i]} vs ${value} (tol ${tolerance})`);
      }
    });
  }
}
