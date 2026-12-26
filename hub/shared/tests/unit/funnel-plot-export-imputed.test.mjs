// The funnel plot draws the studies imputed by trim-and-fill as hollow points. The SVG and
// PNG downloads must show the same picture; they used to redraw the plot without them. On the page's own example metafor::trimfill(rma(method="FE")) imputes 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

function load(data) {
  const p = loadPage('funnel-plot/index.html', {
    shared: ['shared/ma-core.js', 'shared/trimfill.js', 'shared/doi-lfk.js'],
    pick: s => s.includes('"funnel-plot-v1"') && s.includes('function render()'),
    storage: data ? { 'funnel-plot-v1': JSON.stringify({ data, center: 'fe', nullVal: '0', title: 't', effect: 'Effect' }) } : {},
  });
  p.saved = [];
  p.ctx.Blob = function (parts) { p.saved.push(String(parts[0])); };
  p.ctx.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  return p;
}
const hollow = svg => [...svg.matchAll(/<circle cx="([^"]+)"[^>]*fill="none"/g)].map(m => +m[1]);

test('the downloaded SVG shows the imputed studies that the page shows', async () => {
  const p = load();
  const shown = p.el('svg-host').innerHTML;
  assert.equal(hollow(shown).length, 5);
  p.fire('btn-svg');
  await new Promise(r => setImmediate(r));
  assert.equal(p.saved.length, 1);
  assert.equal(hollow(p.saved[0]).length, 5, 'imputed points in the download');
  assert.ok(p.saved[0] === shown, 'the download differs from the plot on screen');
});

