// Node coverage of the draft's page-input cases, using the shipped parsers.
// Browser notices and user events require Playwright and are not exercised here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadEngine } from './p05-heterogeneity-engine.mjs';

const D = [[-0.31, 0.12], [0.42, 0.21], [1.95, 0.80], [-0.05, 0.15],
  [0.63, 0.18], [0.11, 0.09], [-0.48, 0.25], [0.27, 0.14]];
const run = loadEngine();
const fit = rows => run({ yi: rows.map(r => r[0]), se: rows.map(r => r[1]) }, 'reml');
const near = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-8, `${a} vs ${b}`);

test('M1: heterogeneity refuses missing effects and invalid SEs before pooling', () => {
  assert.equal(fit(D).k, 8, 'the undamaged input is usable');
  for (const [column, values] of [[0, ['', 'NA', '.', 'n/a']], [1, ['', 'NA', 0, -0.8]]]) {
    for (const value of values) {
      const rows = D.map(row => [...row]);
      rows[2][column] = value;
      const f = fit(rows);
      assert.equal(f.notPooled, true, `row 3, column ${column}: ${value}`);
      assert.equal(f.k, 0);
      assert.equal(f.sum, undefined, 'no partial or stale pool');
    }
  }
});

test('M1: deleting the damaged study gives the seven-study Q and REML reference', () => {
  const f = fit(D.filter((_, i) => i !== 2));
  assert.equal(f.k, 7);
  assert.equal(f.estimator, 'reml');
  near(f.sum.Q, 30.202844090962664);
  near(f.tau2, 0.10865754483392084);
  // Main distinguishes Q-based I2 from model-based I2 in its result object.
  near(f.sum.I2, 100 * (f.sum.Q - 6) / f.sum.Q);
  near(f.sum.I2Model, 83.73317579368948);
  assert.equal(f.loo.length, 7);
  assert.ok(f.loo.every(row => row.k === 6));
});

test('M6: correlation page parser excludes invalid n and r without coercing missing values', () => {
  const html = readFileSync(new URL('../../../../correlation-ma/index.html', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).filter(s => s.includes('function parse(text)'));
  assert.equal(scripts.length, 1);
  const source = scripts[0], marker = '    function run(testOverride) {';
  assert.equal(source.split(marker).length, 2);
  const parse = vm.runInNewContext(source.slice(0, source.indexOf(marker)) + 'return parse; })();', { window: {} });
  const clean = 'A, .3, 100\nC, .25, 100\nD, .3, 100';
  const expected = JSON.stringify(parse(clean));
  for (const bad of ['.35, -5', '.35, 0', '.35, 3', '1.7, 100', '1, 50', '-1, 50', '-1.2, 50', ', 100', 'NA, 100', '.35, ']) {
    assert.equal(JSON.stringify(parse(`A, .3, 100\nB, ${bad}\nC, .25, 100\nD, .3, 100`)), expected, bad);
  }
  assert.equal(parse(clean).length, 3);
  assert.equal(parse('A, 0, 100')[0].r, 0, 'zero is a valid correlation');
});
