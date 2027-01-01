// Node DOM harness for the panel's calculation, displayed values and stale-result lifecycle.
// Layout, keyboard and download interactions remain covered by vcalc.spec.mjs in a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const reference = JSON.parse(read('../validate/vcalc-reference.json'));
function harness() {
  const ids = new Map();
  class Element {
    constructor(tag) {
      this.tag = tag; this.children = []; this.attrs = {}; this.dataset = {}; this.style = {};
      this.events = {}; this.value = ''; this.checked = false; this.hidden = false; this.disabled = false;
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') ids.set(v, this);
      if (k === 'value') this.value = v;
      if (k === 'disabled' || k === 'hidden') this[k] = true;
    }
    append(...nodes) {
      this.children.push(...nodes);
      if (this.tag === 'select' && !this.value) this.value = this.children[0].value;
    }
    replaceChildren(...nodes) { this.children = nodes; }
    addEventListener(k, fn) { this.events[k] = fn; }
  }
  const document = { readyState: 'complete', getElementById: id => ids.get(id), createElement: tag => new Element(tag) };
  const host = new Element('section'); host.setAttribute('id', 'alm-vcalc');
  const ctx = vm.createContext({ document, setTimeout: fn => fn() }); ctx.window = ctx;
  for (const f of ['che-engine.js', 'vcalc.js', 'vcalc-panel.js']) vm.runInContext(read('../' + f), ctx, { filename: f });
  const cell = key => {
    const find = el => el.attrs['data-key'] === key ? el : el.children.map(find).find(Boolean);
    return find(host);
  };
  return { ids, cell, panel: ctx.AlmVcalc.panel };
}
test('default displayed matrix and fit match the R reference; confidence selection reaches the R model', () => {
  const h = harness(); h.panel.calculate();
  const f = reference.fits.find(f => f.id === 'multi-arm: shared control only' && f.model === 'CHE' && f.method === 'REML').exact;
  for (const [key, value] of [['cr2.mu', f.mu], ['cr2.se', f.club.se], ['cr2.df', f.club.df], ['cr2.lower', f.club.lower], ['model.se', f.se], ['omega2', f.omega2]]) {
    assert.ok(Math.abs(Number(h.cell(key).attrs['data-value']) - value) < 1e-10, key);
  }
  assert.equal(h.ids.get('vc-status').textContent, 'Calculated: 9 estimates in 5 studies; every correlation matrix is valid; model fitted.');
  h.ids.get('vc-level').value = '0.9'; h.panel.calculate();
  assert.match(h.ids.get('vc-rcode').textContent, /method = "REML", level = 90\)/);
  assert.match(h.ids.get('vc-rcode').textContent, /conf_int.*level = 0.9\)/);
});
test('changing input clears the result and disables downloads; a singular matrix never fits', () => {
  const h = harness(); h.panel.calculate();
  h.ids.get('vc-phi').value = '0.5'; h.ids.get('vc-phi').events.input();
  assert.equal(h.panel.last(), null);
  assert.equal(h.ids.get('vc-out').hidden, true);
  for (const id of ['vc-csv', 'vc-csv-v', 'vc-csv-r']) assert.equal(h.ids.get(id).disabled, true);
  h.ids.get('vc-src').value = 'study, yi, vi, obs\na, 0.2, 0.1, 1\na, 0.3, 0.1, 2\nb, 0.4, 0.1, 1';
  h.ids.get('vc-rho-w').value = '1'; h.panel.calculate();
  assert.equal(h.panel.last().fit, null);
  assert.match(h.ids.get('vc-status').textContent, /model not fitted/);
});
test('negative standard errors, infinite numbers and inherited column names are refused', () => {
  const { panel } = harness();
  for (const [text, message] of [
    ['study, yi, sei\na, 0.2, -0.1\nb, 0.3, 0.2', /standard error must be positive/],
    ['study, yi, vi\na, 1e999, 0.1\nb, 0.3, 0.2', /must be finite/],
    ['study, yi, vi, constructor\na, 0.2, 0.1, x\nb, 0.3, 0.2, x', /not known/]
  ]) assert.throws(() => panel.parseData(text), message);
});
test('an underflowing model p-value is displayed as a bound while zero variances remain zero', () => {
  const h = harness();
  h.ids.get('vc-src').value = 'study, yi, vi, obs\n' +
    [['a', 3], ['a', 3.1], ['b', 2.9], ['b', 3], ['c', 3.05], ['c', 2.95], ['d', 3], ['d', 3.02]]
      .map(([s, y], i) => `${s}, ${y}, 0.01, ${i}`).join('\n');
  h.ids.get('vc-rho-w').value = '0.6'; h.panel.calculate();
  assert.equal(h.cell('model.p').textContent, '< 1e-300');
  assert.equal(h.cell('model.p').attrs['data-value'], '0');
  assert.equal(h.cell('tau2').textContent, '0');
});
