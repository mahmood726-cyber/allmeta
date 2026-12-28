// DOM checks run in Node when browser workers are unavailable in the sandbox.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const { parseHTML } = require('linkedom');
const A = require('../../shared/analyse-my-data.js');
const M = require('../multiverse-view.js');
const EX = require('../examples.js');
const code = readFileSync(new URL('../multiverse-panel.js', import.meta.url), 'utf8');
function render(text) {
  const { document, window } = parseHTML('<html><body></body></html>');
  const context = vm.createContext({ document, window: { AlmAnalyse: A, AlmMultiverse: M } });
  vm.runInContext(code, context);
  const table = A.parseTable(text), det = A.detect(table), fx = A.toEffects(table, det, {});
  const before = JSON.stringify(fx);
  const panel = context.window.AlmMultiversePanel(fx, table, det);
  assert.equal(JSON.stringify(fx), before, 'rendering does not change the main analysis data');
  document.body.appendChild(panel);
  return { panel, document, window };
}
test('proportions render estimates without direction, significance, Janus or null line', () => {
  const { panel } = render('study,events,total\nA,3,100\nB,4,90\nC,8,110\nD,95,120\nE,100,110');
  assert.match(panel.textContent, /no 'no effect' value/);
  assert.doesNotMatch(panel.textContent, /Janus|point the same way|excludes no effect|Dashed line/);
  assert.equal(panel.querySelectorAll('line[stroke-dasharray]').length, 0);
  assert.ok(panel.querySelectorAll('circle').length > 0);
});
test('BCG renders all specifications, factor rows and separate measure comparisons', () => {
  const { panel } = render(EX['binary-bcg'].text);
  assert.match(panel.textContent, /analysed 207 ways/);
  assert.match(panel.textContent, /206 of 207/);
  assert.match(panel.textContent, /100% of the analyses point the same way/);
  assert.match(panel.textContent, /not independent/);
  assert.match(panel.textContent, /never pooled into one number/);
  assert.match(panel.textContent, /selection models are not included/);
  assert.equal(panel.querySelectorAll('svg line').length, 208);
  assert.equal(panel.querySelectorAll('svg circle').length, 207);
  assert.equal(panel.querySelectorAll('tbody tr').length, 18);
});
test('equal SEs omit regression rows and disclose why', () => {
  const { panel } = render('study,yi,sei\nA,.1,.3\nB,.3,.3\nC,.5,.3\nD,.2,.3\nE,.35,.3\nF,.9,.3');
  assert.doesNotMatch(panel.querySelector('tbody').textContent, /PET regression|PEESE regression|Trim-and-fill/);
  assert.match(panel.textContent, /intercept is not estimable/);
  assert.doesNotMatch(panel.textContent, /NaN|Infinity/);
});
test('risk labels, row alignment, threshold change and fresh-data reset', () => {
  const text = 'study,yi,sei,rob,n\nA,-.62,.20,low,400\nB,-.55,.18,some concerns,520\nC,-.48,.15,high,800\nD,-.70,.25,serious,150\nE,-.20,.12,critical,1500\nF,-.41,.14,low,900\nG,-.33,.10,,2400';
  const { panel, document, window } = render(text);
  assert.match(panel.querySelector('tbody').textContent, /high risk of bias removed/);
  assert.doesNotMatch(panel.textContent, /low risk of bias only/);
  const inp = panel.querySelector('#mvmin');
  inp.value = '500'; inp.dispatchEvent(new window.Event('change'));
  assert.match(document.body.textContent, /n at least 500/);
  assert.equal(render(text).panel.querySelector('#mvmin').value, '400');
});
test('page loads local scripts in order and gates the panel at 3 through 60 studies', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('src="multiverse-view.js"') < html.indexOf('src="multiverse-panel.js"'));
  assert.ok(html.indexOf('src="multiverse-panel.js"') < html.indexOf('src="page.js"'));
  const page = readFileSync(new URL('../page.js', import.meta.url), 'utf8');
  assert.match(page, /fx\.studies\.length >= 3 && fx\.studies\.length <= 60/);
});
