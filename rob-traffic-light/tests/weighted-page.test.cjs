// In-process DOM checks for the actual inline page script; no browser required.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const root = path.join(__dirname, '..');

function page(saved) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const { document } = parseHTML(html);
  // linkedom has no layout/canvas and its select value is read-only.
  const create = document.createElement.bind(document);
  document.createElement = tag => {
    const el = create(tag);
    if (tag === 'canvas') el.getContext = () => null;
    return el;
  };
  for (const el of document.querySelectorAll('select')) {
    let value = el.querySelector('option')?.value || '';
    Object.defineProperty(el, 'value', { get: () => value, set: v => { value = v; } });
  }
  const store = new Map(saved ? [['rob-traffic-light-v1', JSON.stringify(saved)]] : []);
  const ctx = vm.createContext({ document, console, confirm: () => true,
    localStorage: { getItem: k => store.get(k) || null, setItem: (k, v) => store.set(k, v) },
    addEventListener() {}, navigator: {}, Toast: { show() {} } });
  ctx.window = ctx;
  for (const file of ['../shared/ma-core.js', 'rob-weighted.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), ctx);
  }
  const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
  vm.runInContext(script.replace('    attach();',
    '    window.pageTest = { render, currentSvg, onReset, onExample, onToolChange, readState, writeState, resetChoices };\n    attach();'), ctx);
  const set = (id, value) => { document.getElementById(id).value = value; };
  const output = () => document.getElementById('rw-host').textContent;
  return { ctx, document, set, output, api: ctx.pageTest, store };
}

test('default count plot, weighted example, preview/export, ratio and reference switch', () => {
  const p = page();
  assert.match(p.api.currentSvg().svg, /SUMMARY \(SHARE OF STUDIES, UNWEIGHTED\)/);
  p.api.onExample();
  assert.match(p.output(), /Share of random-effects weight/);
  assert.match(p.output(), /not a rating/);
  assert.match(p.output(), /Knapp-Hartung/);
  // Rounded display values independently verified by check-r.R / metafor.
  assert.match(p.output(), /-0\.449 \[/);
  assert.match(p.output(), /37\.6%/);
  assert.match(p.output(), /-0\.507 \[-0\.893, -0\.120\]/);
  assert.match(p.output(), /0\.020/);
  assert.match(p.api.currentSvg().svg, /WEIGHTED SUMMARY/);
  assert.equal(p.document.getElementById('svg-host').innerHTML.replace(/<\?xml[^>]*>/, '').replace(/ \/>/g, '/>'),
    p.api.currentSvg().svg.replace(/<\?xml[^>]*>/, ''));
  p.set('f-scale', 'ratio'); p.set('f-t-ref', 'low'); p.set('f-method', 'REML');
  p.api.render();
  assert.match(p.output(), /Ratio of effects/);
  assert.match(p.output(), /High-risk vs Low-risk/);
  assert.match(p.output(), /REML/);
  assert.doesNotMatch(p.output(), /NaN|undefined/);
});

test('unmatched effects, invalid input, and selected assessment tool never silently weight the wrong rows', () => {
  const p = page();
  p.set('f-domains', 'Overall'); p.set('f-data', 'a, low\nb, high\nc, some');
  p.set('f-effects', 'a, 0.1, 0.2\nb, 0.8, 0.1\nextra, 2, 0.1'); p.api.render();
  assert.match(p.output(), /No effect\/SE row for RoB study "c"/);
  assert.match(p.output(), /k = 2/);
  assert.match(p.api.currentSvg().svg, />c<\/text>/);
  p.set('f-effects', 'a, 0.1, 0'); p.api.render();
  assert.match(p.output(), /Need at least 2 studies/);
  assert.doesNotMatch(p.api.currentSvg().svg, /WEIGHTED SUMMARY/);
  p.api.onExample(); p.set('f-tool', 'robins-i'); p.api.onToolChange();
  assert.match(p.output(), /supports RoB 2 ratings only/);
  assert.doesNotMatch(p.api.currentSvg().svg, /WEIGHTED SUMMARY/);
});

test('state roundtrip, legacy import defaults and reset keep effects and thresholds consistent', () => {
  const p = page(); p.api.onExample();
  p.set('f-t-diff', '0.5'); p.set('f-t-alpha', '0.1'); p.api.render();
  const restored = page(JSON.parse(p.store.get('rob-traffic-light-v1')));
  assert.equal(restored.api.readState().tDiff, '0.5');
  assert.equal(restored.output(), p.output());
  p.api.resetChoices(); p.api.writeState({ domains: 'Overall', data: 'a, low' }); p.api.render();
  assert.equal(p.api.readState().effects, '');
  assert.equal(p.api.readState().tDiff, '0.2');
  p.api.onExample(); p.api.onReset();
  assert.equal(p.api.readState().effects, '');
  assert.equal(p.api.readState().method, 'DL');
  assert.doesNotMatch(p.output(), /Share of random-effects weight/);
});

test('labels are escaped in weighted tables and prototype-like labels match safely', () => {
  const p = page();
  p.set('f-domains', '<img src=x onerror=alert(1)>, Overall');
  p.set('f-data', '__proto__, low, low\nconstructor, high, high\nc, some, some');
  p.set('f-effects', '__proto__, 0.1, 0.2\nconstructor, 0.8, 0.1\nc, 0.2, 0.1');
  p.api.render();
  assert.match(p.output(), /k = 3/);
  assert.equal(p.document.querySelector('#rw-host img'), null);
  assert.doesNotMatch(p.output(), /duplicate|NaN/);
});
