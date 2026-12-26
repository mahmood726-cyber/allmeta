import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');
const ref = require('../../../../dta-glmm/validate/copula-reference.json');

test('README states the one-sided saved-fit NLL acceptance bound verified for MK2016', () => {
  const fit = C.fit(ref.data.MK2016, 'norm', 'bvn');
  const saved = ref.fits.find(f => f.data === 'MK2016' && f.margin === 'norm' && f.family === 'bvn');
  assert.equal(saved.code, 1);
  const readme = readFileSync(new URL('../../../../dta-glmm/README.md', import.meta.url), 'utf8');
  const bound = readme.match(/page NLL - saved R NLL <= (\d+e-\d+)/);
  assert.ok(bound, 'Document the signed acceptance bound; it is not an absolute agreement guarantee');
  assert.equal(Number(bound[1]), 1e-6);
  assert.ok(fit.negLogLik - saved.min <= Number(bound[1]));
  assert.match(readme, /not equality to 1e-9/);
});

for (const column of ['TP', 'FN', 'FP', 'TN']) {
  for (const change of ['append', 'truncate']) {
    test(`fit rejects ${change} in ${column} instead of dropping or misaligning counts`, () => {
      const d = structuredClone(ref.data.MRI);
      if (change === 'append') d[column].push(999);
      else d[column].pop();
      assert.throws(() => C.fit(d, 'norm', 'bvn'), /same length/);
    });
  }
}
