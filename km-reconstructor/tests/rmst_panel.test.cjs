'use strict';
// Exercise the actual page scripts and button listeners without a browser dependency.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const K = require('../rmst-diff.js');
const P = require('../rmst-panel.js');

function load() {
  const page = path.join(__dirname, '..', 'index.html');
  const html = fs.readFileSync(page, 'utf8'), els = new Map(), downloads = [];
  let blob;
  function element(id) {
    const listeners = {};
    return { id, value: '', textContent: '', style: {}, dataset: {}, disabled: false,
      classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, getAttribute() { return null; },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      fire(type) { for (const fn of listeners[type] || []) fn({ target: this }); },
      click() { if (this.disabled) return; this.fire('click'); if (this.download) downloads.push(blob); },
      appendChild() {}, remove() {}, closest() { return null; }, querySelectorAll() { return []; },
      set innerHTML(value) {
        this.html = value;
        for (const m of value.matchAll(/\bid="([^"]+)"/g)) els.set(m[1], element(m[1]));
      },
      get innerHTML() { return this.html || ''; },
      parentNode: { insertBefore(sec) { els.set(sec.id, sec); } }, nextSibling: null
    };
  }
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) els.set(m[1], element(m[1]));
  for (const m of html.matchAll(/<textarea[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g)) els.get(m[1]).value = m[2];
  const document = { readyState: 'complete', body: element('body'),
    getElementById: id => els.get(id) || null, createElement: element, addEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; } };
  const ctx = vm.createContext({ document, console, Blob, setTimeout() {}, navigator: {},
    URL: { createObjectURL(b) { blob = b; return 'blob:test'; }, revokeObjectURL() {} },
    localStorage: { getItem() { return null; }, setItem() {} } });
  ctx.window = ctx;
  for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const src = (m[1].match(/\bsrc="([^"]+)"/) || [])[1];
    if (src && (src.startsWith('../hub/') || /(?:r-verify|webr-runner)\.js$/.test(src))) continue;
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(page), src), 'utf8') : m[2], ctx);
  }
  return { ctx, get: id => els.get(id), downloads };
}

test('RMST follows actual stored-arm buttons, validates horizons, downloads current inputs and clears stale results', async () => {
  const { ctx, get, downloads } = load();
  const out = () => get('rmst-out').textContent;
  assert.match(out(), /Store both arms first/);
  assert.equal(get('rmst-r').disabled, true);
  get('cmp-set1').click();
  assert.match(out(), /Store both arms first/);
  get('curve').value = get('curve').value.replace(/, (\d*\.?\d+)/g, (_, s) => ', ' + Number(s) ** 0.6);
  get('btn-run').click();
  get('cmp-set2').click();
  const arms = ctx.__almKmArms(), tau = Number(get('rmst-tau').value);
  assert.equal(out(), P.text(K.difference(arms[0], arms[1], tau)));
  assert.match(out(), /small-sample 95% CI/);
  const original = out();
  get('btn-run').click();
  assert.equal(out(), original, 'reconstruction alone must not replace stored arms');
  for (const value of ['', '0', 'abc', '1,5', 'Infinity', String(tau * 2)]) {
    get('rmst-tau').value = value; get('rmst-tau').fire('input');
    assert.equal(get('rmst-r').disabled, true);
    assert.doesNotMatch(out(), /95% CI/);
  }
  get('rmst-tau').value = String(tau / 2); get('rmst-tau').fire('input');
  get('rmst-r').click();
  assert.equal(await downloads[0].text(), P.rScript(arms, K.difference(arms[0], arms[1], tau / 2)));
  get('cmp-set2').click();
  assert.equal(Number(get('rmst-tau').value), tau);
  get('cmp-clear').click();
  assert.match(out(), /Store both arms first/);
  assert.equal(get('rmst-tau').value, '');
  assert.equal(get('rmst-r').disabled, true);
});
