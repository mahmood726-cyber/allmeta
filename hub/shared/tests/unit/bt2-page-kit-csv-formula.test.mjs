import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

for (const page of ['exact-rare-events', 'rate-glmm', 'missing-outcome-ma', 'crossed-ma']) {
  test(`${page}: CSV export neutralises spreadsheet-formula labels but keeps numbers intact`, () => {
    const K = require(`../../../../${page}/page-kit.js`);
    const csv = K.toCSV([['=HYPERLINK("x")', '+1+1', '@SUM(A1)', '-2+3', '\tx', 'plain', -0.5, '-0.5', 'a,b']]);
    assert.equal(csv, `"'=HYPERLINK(""x"")",'+1+1,'@SUM(A1),'-2+3,'\tx,plain,-0.5,-0.5,"a,b"\r\n`);
  });
}
