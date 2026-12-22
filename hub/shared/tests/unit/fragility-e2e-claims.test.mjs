// Regression contracts for the scope claimed by the fragility workflow suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const source = readFileSync(new URL('../fragility-e2e.spec.mjs', import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const { page } = require('../../../../fragility/tests/harness.cjs');

test('the exhaustive reference claims only a toward-null minimum', () => {
  // R/metafor DL: four changes away from the null remove significance through
  // increased heterogeneity. This does not invalidate the greedy algorithm.
  const { ctx } = page();
  for (const measure of ['OR', 'RR']) {
    const studies = [{ e1: 8, n1: 100, e0: 18, n0: 100 }, { e1: 5, n1: 90, e0: 14, n0: 95 }];
    assert.equal(ctx.AlmFragility.fragility(studies, { measure }).FI, 5);
    studies[1].e1 = 1;
    const result = ctx.AlmFragility.fragility(studies, { measure });
    assert.ok(result.pooled.lo < 0 && result.pooled.hi > 0);
    assert.doesNotMatch(source, /the true minimum number of changes/);
  }
  const title = source.match(/test\('two studies: ([^']+)'/)[1];
  assert.match(title, /toward-null/);
});

test('the built-in example checks prediction intervals separately for all claimed measures', () => {
  const example = source.slice(source.indexOf("test('built-in example:"), source.indexOf("test('direction of effect:"));
  const segments = [example.split('// RR:')[0], example.split('// RR:')[1].split('// RD:')[0], example.split('// RD:')[1]];
  // Independent R/metafor reference: b +/- qt(.975, k-1)*sqrt(tau2+se^2),
  // exponentiated for OR/RR, rounded to the page's three decimal places.
  for (const [i, interval] of ['0.216–0.723', '0.256–0.757', '-0.147–-0.035'].entries()) {
    assert.ok(segments[i].includes(`await expect(row(page, '95% prediction interval')).toHaveText('${interval}')`),
      `missing independent ${['OR', 'RR', 'RD'][i]} prediction-interval assertion`);
  }
});

test('the reset title distinguishes input invalidation from example recomputation', () => {
  const { el } = page();
  el('measure').value = 'RR';
  el('measure').events.change();
  el('btn-run').events.click();
  el('btn-example').events.click();
  assert.match(el('tbody').innerHTML, /Pooled RR/);
  assert.equal(el('btn-export').disabled, false);
  const title = source.match(/test\('changing the data, ([^']+)'/)[1];
  assert.match(title, /example recomputes the main result/);
  assert.match(title, /main export enabled/);
  assert.doesNotMatch(title, /loading the example clears every panel and disables every export/);
});
