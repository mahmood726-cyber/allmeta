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
const near = (got, want) => assert.ok(Math.abs(got - want) < 1e-6, `${got} != ${want}`);

// Exercise the real page controller, parser, engine, rendering and R exporter.
function page(data, method, tight = false) {
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', checked: false, innerHTML: '', listeners: {},
      addEventListener(event, fn) { this.listeners[event] = fn; }
    });
    return nodes.get(id);
  };
  for (const [id, value] of Object.entries({ 'f-method': method, 'f-level': '0.95',
    'f-B': '25000', 'f-seed': '3141592', 'f-sampling': 'table', 'f-tail': 'above' })) get(id).value = value;
  const window = { AlmPima: P, AlmPageKit: K, AlmProportionBeyond: S, alm: { analysisLifecycle: fn => fn } };
  const context = vm.createContext({ window, document: { getElementById: get, addEventListener() {} }, setTimeout: fn => fn() });
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  get('f-data').value = data;
  get('f-tight').checked = tight;
  get('btn-run').listeners.click();
  assert.ok(window.__almPima, get('input-issues').innerHTML);
  return { window, get };
}

test('converged REML escapes the zero-boundary basin and matches native metafor', () => {
  // Local R 4.6.0: metafor::rma.uni(yi=c(0,0,3.2), sei=c(.1,.1,1),
  // method='REML', control=list(threshold=1e-12))$tau2 = 2.319850958772251.
  // HK limits: weighted mean +/- qt(.975,1)*sqrt(tau2 + max(1,Q/2)/sum(w)).
  // Direct restricted log likelihood: -2.661460025258156 here vs -3.141009631225526 at zero.
  const y = [0, 0, 3.2], se = [.1, .1, 1];
  const r = P.pima(y, se, { method: 'HK', tight: true });
  near(r.tau2h, 2.319850958772251);
  near(r.lpi, -22.2658910081706836);
  near(r.upi, 23.9282978574032228);
  near(P.tau2REML(y, se, 100000, 1e-13), r.tau2h);
  for (const method of ['SJ', 'KR', 'APX']) near(P.pima(y, se, { method, tight: true }).tau2h, r.tau2h);
  // The default explicitly retains pimeta's stopping rules.
  assert.equal(P.pima(y, se, { method: 'HK' }).tau2h, 0);
});

test('HK convergence checkbox renders the positive solution without claiming only a slight difference', () => {
  const { window, get } = page('study,y,se\nA,0,.1\nB,0,.1\nC,3.2,1', 'HK', true);
  near(window.__almPima.results.HK.tau2h, 2.319850958772251);
  assert.ok(get('result').innerHTML.includes(K.fmt(-22.2658910081706836, 4)));
  assert.doesNotMatch(get('result').innerHTML, /differ slightly/);
  assert.doesNotMatch(window.__almPimaExports.rScript(), /differ slightly|solved to 1e-12/);
});

test('bootstrap out-of-range draws do not imply infinite percentile endpoints', () => {
  const { window, get } = page('study,y,se\nA,0,.1\nB,1,.1', 'boot');
  const r = window.__almPima.results.boot;
  assert.equal(r.notes.nInf, 6);
  near(r.lpi, -14.644613886824953);
  near(r.upi, 15.92095512595603);
  const rendered = get('result').innerHTML;
  assert.match(rendered, /6 draws/);
  assert.match(rendered, /beyond the search limit/);
  assert.doesNotMatch(rendered, /the limits are then infinite/);
  assert.match(rendered, /[Ii]nterval endpoints may still be finite/);
});
