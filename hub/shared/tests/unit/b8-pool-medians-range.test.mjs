import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../../../../quantile-ma/pool-medians.js');

for (const cdModel of ['FE', 'RE']) {
  test(`confidence distributions ${cdModel}: refuse non-finite results from finite inputs`, () => {
    const rows = E.parse('study,mean,sd,n\nA,1e308,1,10\nB,1e308,1,10').rows;
    const refused = (e) => e.refusal === true && /numerical range/i.test(e.message);
    assert.throws(() => E.cd(rows, cdModel, 0.95), refused);
    assert.throws(() => E.analyse(rows, { method: 'cd', cdModel }), refused);
  });
}
