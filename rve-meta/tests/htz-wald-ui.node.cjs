// Real page handlers in a DOM; rendered-browser checks are in htz-wald.spec.mjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const pageDir = path.resolve(__dirname, '..');

async function app() {
  const { document, window } = parseHTML(fs.readFileSync(path.join(pageDir, 'index.html'), 'utf8'));
  // linkedom does not implement the live checked property.
  Object.defineProperty(window.HTMLInputElement.prototype, 'checked', {
    configurable: true,
    get() { return this.hasAttribute('checked'); },
    set(value) { this.toggleAttribute('checked', !!value); },
  });
  const c = { document, console, atob, setTimeout: () => 0 };
  c.window = c;
  vm.createContext(c);
  for (const src of ['../shared/stats-qt.js', '../shared/rve-eigen.js', '../shared/rve.js',
    '../shared/rve-extras.js', '../shared/upper-tail.js', 'wald.js', '../shared/build-info.js']) {
    assert.ok(document.querySelector(`script[src="${src}"]`), `page loads ${src}`);
    vm.runInContext(fs.readFileSync(path.resolve(pageDir, src), 'utf8'), c);
  }
  await c.AlmRVEEigen.ready;
  const el = id => document.getElementById(id);
  Object.defineProperty(el('f-model'), 'value', { writable: true, value: 'CORR' });
  const main = [...document.querySelectorAll('script:not([src])')].find(s => s.textContent.includes('function run()'));
  vm.runInContext(main.textContent, c);
  function fit() { el('fit-form').dispatchEvent(new window.Event('submit', { cancelable: true })); }
  return { c, document, window, el, fit };
}

test('joint panel displays R values, invalidates hypotheses, refuses stale inputs and clears failed fits', async () => {
  const h = await app();
  h.el('btn-example-small').click();
  assert.equal(h.el('wald-panel').hidden, false);
  assert.equal(h.document.querySelectorAll('.wald-coef:checked').length, 2);
  h.el('btn-wald').click();
  const cells = [...h.document.querySelectorAll('[data-test="HTZ"] td')].map(e => e.textContent);
  assert.deepEqual(cells, ['5.128', '2', '1.05', '0.287']);
  assert.ok(h.el('wald-panel').__almWald);
  const box = h.document.querySelectorAll('.wald-coef')[1];
  box.checked = false;
  box.dispatchEvent(new h.window.Event('change'));
  assert.equal(h.el('wald-result').textContent, '');
  assert.equal(h.el('wald-panel').__almWald, undefined);
  h.el('src').dispatchEvent(new h.window.Event('input'));
  h.el('btn-wald').click();
  assert.match(h.el('wald-result').textContent, /Inputs changed/);
  h.fit();
  h.el('btn-wald').click();
  assert.ok(h.el('wald-table'));
  h.el('src').value = 'bad input';
  h.fit();
  assert.equal(h.el('wald-panel').hidden, true);
  assert.equal(h.el('wald-panel').__almWald, undefined);
});

test('HIER fits hide the CORR-only panel; switching back rebuilds it', async () => {
  const h = await app();
  h.el('btn-example-small').click();
  h.el('btn-wald').click();
  h.el('f-model').value = 'HIER';
  h.fit();
  assert.equal(h.c.__almLastRVE().model.working_model, 'HIER');
  assert.equal(h.el('wald-panel').hidden, true);
  assert.equal(h.el('wald-panel').__almWald, undefined);
  h.el('f-model').value = 'CORR';
  h.fit();
  assert.equal(h.el('wald-panel').hidden, false);
  assert.equal(h.el('wald-result').textContent, '');
});
