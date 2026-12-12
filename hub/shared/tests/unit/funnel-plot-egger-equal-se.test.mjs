// funnel-plot: Egger's regression needs spread in precision (1/SE). When every study has
// the same SE, R (lm(I(yi/sei) ~ I(1/sei))) has no slope/intercept to separate and gives no
// test. The page's "no spread" guard compared the sum of squares with exactly 0, so rounding
// let it through: with four studies at SE 0.3 it showed an intercept with SE ~1e15 and p = 1.
// The page must say the test is unavailable instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function load(data) {
  return loadPage('funnel-plot/index.html', {
    shared: ['shared/ma-core.js', 'shared/trimfill.js', 'shared/doi-lfk.js'],
    pick: s => s.includes('"funnel-plot-v1"') && s.includes('function render()'),
    storage: { 'funnel-plot-v1': JSON.stringify({ data, center: 'fe', nullVal: '0', title: 't', effect: 'Effect' }) },
  });
}

for (const se of ['0.3', '0.2', '0.07', '0.15']) {
  test(`all SEs equal (${se}): no Egger test, and the page says why`, () => {
    const p = load(['A,0.3', 'B,-0.1', 'C,0.5', 'D,0.1', 'E,0.25'].map(r => r + ',' + se).join('\n'));
    assert.equal(p.ctx._almLastEgg(), null);
    const stats = text(p.el('stats-wrap').innerHTML), svg = text(p.el('svg-host').innerHTML);
    assert.doesNotMatch(stats + ' ' + svg, /Egger intercept|Egger: intercept|p-value/, stats);
    assert.match(text(p.el('warn-banner').innerHTML).replace(/&apos;/g, "'"), /Egger's test unavailable/i);
  });
}

test('SEs that differ still get the Egger test', () => {
  const p = load('A,0.3,0.30\nB,-0.1,0.2\nC,0.5,0.35\nD,0.1,0.15\nE,0.25,0.25');
  assert.ok(p.ctx._almLastEgg());
  assert.doesNotMatch(text(p.el('warn-banner').innerHTML), /unavailable/);
});
