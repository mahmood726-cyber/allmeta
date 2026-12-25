import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
const K = require('../../../../prediction-interval-ma/page-kit.js');
const S = require('../../../../shared/proportion-beyond.js');
const html = readFileSync(new URL('../../../../prediction-interval-ma/index.html', import.meta.url), 'utf8');

// Run the actual page controller and exporter with a minimal DOM, real parser and engine.
function page(exp) {
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, { value: '', checked: false, innerHTML: '', addEventListener() {} });
    return nodes.get(id);
  };
  for (const [id, value] of Object.entries({ 'f-method': 'HTS', 'f-level': '0.95', 'f-B': '200', 'f-seed': '3141592', 'f-sampling': 'table', 'f-tail': 'above' })) get(id).value = value;
  get('f-exp').checked = exp;
  const window = { AlmPima: P, AlmPageKit: K, AlmProportionBeyond: S, alm: { analysisLifecycle: fn => fn } };
  const context = vm.createContext({ window, document: { getElementById: get, addEventListener() {} }, setTimeout: fn => fn() });
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  assert.ok(window.__almPima, get('input-issues').innerHTML);
  return { window, get };
}

for (const exp of [true, false]) test(`CSV exports displayed effects and intervals (exp=${exp}) with scale metadata`, () => {
  const { window, get } = page(exp);
  // Changing the control after a run must not change the saved result's export scale.
  get('f-exp').checked = !exp;
  const [header, ...rows] = window.__almPimaExports.csv().trim().split(/\r?\n/).map(line => line.split(','));
  const col = (row, name) => row[header.indexOf(name)];
  for (const row of rows) {
    const r = window.__almPima.results[row[0]];
    for (const [column, field] of [['average_effect', 'muhat'], ['pi_lower', 'lpi'], ['pi_upper', 'upi'], ['ci_lower', 'lci'], ['ci_upper', 'uci']]) {
      if (r[field] == null) { assert.equal(col(row, column), ''); continue; }
      const want = exp ? Math.exp(r[field]) : r[field];
      assert.equal(+col(row, column), want, `${row[0]} ${column}`);
      assert.ok(get('result').innerHTML.includes(K.fmt(want, 4)), `${row[0]} displayed ${column}`);
    }
    assert.equal(+col(row, 'tau2'), r.tau2h, 'variance stays on the analysis scale');
    assert.equal(col(row, 'effect_scale'), exp ? 'exp(analysis)' : 'analysis');
    assert.equal(col(row, 'tau2_scale'), 'analysis_squared');
  }
});

test('KR retains finite prediction limits beyond the squared-t overflow boundary', () => {
  const r = P.pima([.1, .2, .3], [.1, .1, .1775], { method: 'KR' });
  // R 4.6.0 stats::qt(.975, df), using the KR information/variance formulas with tau2=0.
  assert.ok(Math.abs(r.nup - .006977064897059959) < 1e-14);
  const q = 1.242911826396486e185;
  assert.ok(Number.isFinite(r.lpi) && Number.isFinite(r.upi), `${r.lpi}, ${r.upi}`);
  assert.ok(Math.abs((r.upi - r.muhat) / Math.sqrt(r.vmuhat) / q - 1) < 1e-9);
  assert.ok(Math.abs((r.muhat - r.lpi) / Math.sqrt(r.vmuhat) / q - 1) < 1e-9);
});

test('KR extreme tails agree with local R 4.6.0 at 90%, 95%, 99%, including genuine overflow', () => {
  // stats::qt with KR df from w=1/se^2, IE=w2/2-w3/w1+(w2/w1)^2/2,
  // v=(1+2*(w3/w1-(w2/w1)^2)/IE)/w1, df=2*IE/(v*w2)^2-1; tau2=0.
  const cases = [
    [.1774, [4.6795975664207472e131, 5.2094889901366248e171, 5.0360461042067444e264]],
    [.1775, [8.8877320464693751e141, 1.242911826396486e185, 1.8859742520913842e285]],
    [.1776, [8.2279773434921083e153, 4.6611847539415333e200, Infinity]]
  ];
  for (const [se, quantiles] of cases) for (const [i, alpha] of [.1, .05, .01].entries()) {
    const r = P.pima([.1, .2, .3], [.1, .1, se], { method: 'KR', alpha });
    const q = quantiles[i];
    if (q === Infinity) { assert.equal(r.lpi, -Infinity); assert.equal(r.upi, Infinity); }
    else for (const width of [r.upi - r.muhat, r.muhat - r.lpi]) {
      assert.ok(Math.abs(width / Math.sqrt(r.vmuhat) / q - 1) < 1e-9, `se=${se}, alpha=${alpha}: ${width}`);
    }
  }
});
