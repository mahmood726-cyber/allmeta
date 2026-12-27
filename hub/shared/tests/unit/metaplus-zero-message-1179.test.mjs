import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');

test('normal page reports zero heterogeneity only for a fitted zero, in any measurement units', () => {
  const elements = new Map();
  function el(id) {
    if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', textContent: '', listeners: {},
      addEventListener(event, fn) { this.listeners[event] = fn; } });
    return elements.get(id);
  }
  el('f-data').value = 'not yet entered';
  el('f-random').value = 'normal'; el('f-level').value = '.95';
  const context = vm.createContext({ document: { getElementById: el, addEventListener() {} }, setTimeout, clearTimeout, console });
  context.window = context; context.alm = { analysisLifecycle: fn => fn }; context.AlmMetaplus = M;
  const url = new URL('../../../../metaplus-ma/index.html', import.meta.url);
  vm.runInContext(readFileSync(new URL('page-kit.js', url), 'utf8'), context);
  for (const match of readFileSync(url, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/src=/.test(match[1]) && match[2].includes('var EXAMPLES')) vm.runInContext(match[2], context);
  }
  el('f-example').value = 'outlier'; el('f-example').listeners.change.call(el('f-example'));
  const original = el('f-data').value.trim().split(/\r?\n/), variance = context.__almMetaplus.res.model.tau2;
  assert.ok(variance > 0);
  for (const scale of [.001, 1, 1000]) {
    el('f-data').value = original.map((line, i) => i === 0 ? line : line.split(',')
      .map((v, j) => j === 0 ? v : Number(v) * scale).join(',')).join('\n');
    assert.equal(el('btn-run').listeners.click(), true);
    const tau2 = context.__almMetaplus.res.model.tau2;
    assert.ok(Math.abs(tau2 / scale ** 2 - variance) < 1e-6);
    assert.doesNotMatch(el('result').innerHTML, /between-study variance is estimated at zero/i);
    // A genuinely homogeneous synthetic input must still display the boundary message.
    el('f-data').value = 'study,yi,sei\n' + Array.from({ length: 8 }, (_, i) => `Synthetic ${i},${scale},${scale}`).join('\n');
    assert.equal(el('btn-run').listeners.click(), true);
    assert.equal(context.__almMetaplus.res.model.tau2, 0);
    assert.match(el('result').innerHTML, /between-study variance is estimated at zero/i);
  }
});
