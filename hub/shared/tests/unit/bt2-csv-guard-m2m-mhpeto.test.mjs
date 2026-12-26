import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);

test('median-to-mean fivenum-batch toCSV neutralises formula study labels', () => {
  const B = require('../../../../median-to-mean/fivenum-batch.js');
  const p = B.parseStudies('study,n,min,q1,median,q3,max\n=HYPERLINK("x"),20,1,2,3,4,5\n-2+3,20,1,2,3,4,5\n-5,20,1,2,3,4,5');
  const lines = B.toCSV(B.analyse(p.studies, {})).split('\r\n');
  assert.ok(lines[1].startsWith(`"'=HYPERLINK(""x"")",20,1,2,3,4,5,`), lines[1]);
  assert.ok(lines[2].startsWith(`"'-2+3",20,`), lines[2]);
  assert.ok(lines[3].startsWith(`"-5",20,`), lines[3]); // numeric-looking label unchanged
});

test('mh-peto leave-one-out CSV neutralises formula study labels', () => {
  const html = readFileSync(new URL('../../../../mh-peto/index.html', import.meta.url), 'utf8');
  const a = html.indexOf('function looCsv()');
  const b = html.indexOf("document.getElementById('btn-loo').addEventListener");
  assert.ok(a > 0 && b > a);
  const src = html.slice(a, b);
  const m = { beta: 0.1, se: 0.2, lo: 0, hi: 1, z: 1, p: 0.5, QE: 0, QEp: 1, I2: 0, H2: 1 };
  const loo = { measure: 'RR', full: { mh: m }, rows: [{ omit: 1, label: '=HYPERLINK("x")', flags: {}, mh: m }, { omit: 2, label: '-2+3', flags: {}, mh: m }] };
  const fn = new Function('_lastLoo', 'looFlags', `${src}; return looCsv();`);
  const lines = fn(loo, () => []).split('\n');
  assert.ok(lines[2].startsWith(`1,"'=HYPERLINK(""x"")",0.1,`), lines[2]);
  assert.ok(lines[3].startsWith(`2,"'-2+3",0.1,`), lines[3]);
});
