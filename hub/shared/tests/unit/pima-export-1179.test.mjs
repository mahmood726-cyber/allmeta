import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
const S = require('../../../../shared/proportion-beyond.js');
const htmlURL = new URL('../../../../prediction-interval-ma/index.html', import.meta.url);
const html = readFileSync(htmlURL, 'utf8');

function page(exp) {
  const elements = new Map(), downloads = [];
  function el(id) {
    if (!elements.has(id)) elements.set(id, { value: '', checked: false, innerHTML: '', listeners: {},
      addEventListener(event, fn) { this.listeners[event] = fn; } });
    return elements.get(id);
  }
  for (const [id, value] of Object.entries({ 'f-data': 'pending', 'f-method': 'boot', 'f-level': '0.95',
    'f-B': '25000', 'f-seed': '3141592', 'f-sampling': 'table', 'f-tail': 'above' })) el(id).value = value;
  el('f-exp').checked = exp;
  const context = vm.createContext({ document: { getElementById: el, addEventListener() {} }, setTimeout: fn => fn(), console });
  context.window = context; context.alm = { analysisLifecycle: fn => fn }; context.AlmPima = P; context.AlmProportionBeyond = S;
  vm.runInContext(readFileSync(new URL('page-kit.js', htmlURL), 'utf8'), context);
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/src=/.test(match[1]) && match[2].includes('var EXAMPLES')) vm.runInContext(match[2], context);
  }
  context.AlmPageKit.download = (name, text) => downloads.push({ name, text });
  el('f-example').value = 'log-odds-12'; el('f-example').listeners.change.call(el('f-example'));
  assert.ok(context.__almPima, el('result').innerHTML);
  el('btn-csv').listeners.click();
  const [headers, ...rows] = downloads.at(-1).text.trim().split(/\r?\n/).map(line => line.split(','));
  return { context, el, rows: rows.map(row => Object.fromEntries(headers.map((h, i) => [h, row[i]]))) };
}

for (const exp of [true, false]) test(`CSV exports displayed effects and labels scales (exp=${exp})`, () => {
  const p = page(exp), f = exp ? Math.exp : x => x;
  for (const row of p.rows) {
    const r = p.context.__almPima.results[row.method];
    for (const [csv, key] of [['average_effect', 'muhat'], ['ci_lower', 'lci'], ['ci_upper', 'uci'],
      ...(['PL', 'BC'].includes(row.method) ? [] : [['pi_lower', 'lpi'], ['pi_upper', 'upi']])]) {
      assert.ok(Math.abs(Number(row[csv]) - f(r[key])) < 1e-10, `${row.method} ${csv}: ${row[csv]} vs displayed ${f(r[key])}`);
    }
    assert.equal(row.effect_scale, exp ? 'exp(analysis)' : 'analysis');
    assert.equal(row.tau2_scale, 'analysis_squared');
    assert.equal(Number(row.tau2), r.tau2h);
  }
  assert.ok(p.el('result').innerHTML.includes(p.context.AlmPageKit.fmt(f(p.context.__almPima.results.boot.muhat), 4)));
});
