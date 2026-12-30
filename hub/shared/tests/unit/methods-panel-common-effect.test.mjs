import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const req = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../');
const write = req(path.join(root, 'shared/methods-text.js'));
const corr = req(path.join(root, 'correlation-ma/methods-panel.js'));

test('correlation-ma: a common-effect fit does not report tau-squared or an estimator for between-study variance', () => {
  const spec = corr({ applicable: true, k: 5, method: 'FE', test: 'z', r: .31, r_lo: .2, r_hi: .41, tau2_z: 0, I2: 12.5 }, {});
  assert.equal(spec.model, 'common');
  assert.equal(spec.heterogeneity, false);
  assert.ok(!/tau-squared/i.test(spec.resultsText), spec.resultsText);
  assert.match(spec.resultsText, /I-squared 12\.5%/);
  const w = write.write(spec), all = [w.paragraph, w.results].join(' ');
  assert.ok(!/tau-squared|tau2/i.test(all), all);
});

test('correlation-ma: a random-effects fit still reports tau-squared', () => {
  const spec = corr({ applicable: true, k: 5, method: 'REML', test: 'z', r: .31, r_lo: .2, r_hi: .41, tau2_z: .0123, I2: 40 }, {});
  assert.equal(spec.heterogeneity, true);
  assert.match(spec.resultsText, /tau-squared 0\.0123/);
});
