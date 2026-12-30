import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
const S = require('../../../../shared/proportion-beyond.js');
// Synthetic eight-study example from the robust meta-analysis page.
const y = [.10, .30, .50, -.20, .45, 1.90, .25, .35];
const se = [.20, .15, .25, .30, .20, .20, .18, .22];

test('default PL limits on small outcomes agree with independent R profiling', () => {
  const scale = .0001;
  const r = P.cima(y.map(v => v * scale), se.map(v => v * scale), { method: 'PL' });
  console.log('small-scale PL:', { mean: r.muhat, lower: r.lci, upper: r.uci });
  // Base-R likelihood profiling reported in review; compare in original units.
  assert.ok(Math.abs(r.lci / scale - .004747006) < 1e-6, `lower ${r.lci}`);
  assert.ok(Math.abs(r.uci / scale - .919666014) < 1e-6, `upper ${r.uci}`);
});

for (const method of ['PL', 'BC']) for (const tight of [false, true]) {
  test(`${method} confidence limits and fitted variance scale with outcome units (tight=${tight})`, () => {
    const base = P.cima(y, se, { method, tight });
    for (const scale of [1e-8, 1e-4, 100]) {
      const r = P.cima(y.map(v => v * scale), se.map(v => v * scale), { method, tight });
      assert.ok(r.lci < r.muhat && r.muhat < r.uci, 'nondegenerate interval');
      for (const key of ['muhat', 'lci', 'uci']) {
        assert.ok(Math.abs(r[key] / scale - base[key]) < 1e-6, `${key}, scale ${scale}: ${r[key] / scale} vs ${base[key]}`);
      }
      assert.ok(Math.abs(r.tau2h / scale ** 2 - base.tau2h) < 1e-6, 'variance');
      assert.deepEqual(r.y, y.map(v => v * scale), 'retain original input units in results');
      assert.deepEqual(r.se, se.map(v => v * scale));
    }
  });
}

// Execute the shipped page and download handlers with the same DOM adapter style
// as pima-export-1179.test.mjs; no browser or network dependency.
test('default small-scale PL limits stay distinct in the page and CSV export', () => {
  const elements = new Map(), downloads = [];
  function el(id) {
    if (!elements.has(id)) elements.set(id, { value: '', checked: false, innerHTML: '', listeners: {},
      addEventListener(event, fn) { this.listeners[event] = fn; } });
    return elements.get(id);
  }
  const scale = .0001;
  for (const [id, value] of Object.entries({
    'f-data': ['study,y,se', ...y.map((v, i) => `Synthetic ${i + 1},${v * scale},${se[i] * scale}`)].join('\n'),
    'f-method': 'PL', 'f-level': '0.95', 'f-B': '25000', 'f-seed': '3141592', 'f-sampling': 'table', 'f-tail': 'above'
  })) el(id).value = value;
  const context = vm.createContext({ document: { getElementById: el, addEventListener() {} }, setTimeout: fn => fn(), console });
  context.window = context; context.alm = { analysisLifecycle: fn => fn }; context.AlmPima = P; context.AlmProportionBeyond = S;
  const url = new URL('../../../../prediction-interval-ma/index.html', import.meta.url);
  vm.runInContext(readFileSync(new URL('page-kit.js', url), 'utf8'), context);
  for (const match of readFileSync(url, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/src=/.test(match[1]) && match[2].includes('var EXAMPLES')) vm.runInContext(match[2], context);
  }
  context.AlmPageKit.download = (name, text) => downloads.push({ name, text });
  el('btn-run').listeners.click();
  const r = context.__almPima.results.PL, K = context.AlmPageKit;
  assert.ok(r.lci < r.muhat && r.muhat < r.uci);
  assert.notEqual(K.fmt(r.lci, 4), K.fmt(r.uci, 4));
  assert.ok(el('result').innerHTML.includes(K.fmt(r.lci, 4)));
  assert.ok(el('result').innerHTML.includes(K.fmt(r.uci, 4)));
  el('btn-csv').listeners.click();
  const [headers, ...rows] = downloads.at(-1).text.trim().split(/\r?\n/).map(line => line.split(','));
  const row = rows.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i]]))).find(r => r.method === 'PL');
  assert.equal(Number(row.ci_lower), r.lci);
  assert.equal(Number(row.ci_upper), r.uci);
  assert.ok(Math.abs(Number(row.ci_lower) / scale - .004747006) < 1e-6);
  assert.ok(Math.abs(Number(row.ci_upper) / scale - .919666014) < 1e-6);
});
