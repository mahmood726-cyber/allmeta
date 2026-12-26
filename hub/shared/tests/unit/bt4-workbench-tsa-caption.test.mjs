// workbench, TSA tile and report: the boundary uses the information collected so far as the required
// information size, so it always ends at 1.96 and a significant fixed-effect Z always "crosses" it.
// Neither the tile nor the report said so, and the tile's caption read "final Z shown" with no Z.
// Final Z: R 4.5.1, metafor 4.8-0, rma(yi, sei = sei, method = "FE")$zval on the page's BCG rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

const BCG = [[-0.8893, 0.5706], [-1.5854, 0.4411], [-1.3481, 0.6445], [-1.4416, 0.1414], [-0.2175, 0.2263],
  [-0.7861, 0.0831], [-1.6209, 0.4722], [0.012, 0.0632], [-0.4694, 0.2375], [-1.3713, 0.2702],
  [-0.3394, 0.1114], [0.4459, 0.7297], [-0.0173, 0.2672]];
const R_Z = -10.6456226;

test('the tile gives the final Z and says that no required information size is set', () => {
  const p = loadPage('workbench/index.html', {
    shared: ['shared/ma-core.js', 'shared/heterogeneity-ci.js'],
    pick: s => s.includes('"workbench-v1"'),
    storage: { 'workbench-v1': JSON.stringify({ data: BCG.map((r, i) => `S${i + 1}, ${r[0]}, ${r[1]}`).join('\n'), title: 'BCG' }) },
  });
  const cap = p.el('tile-tsa-stat').textContent;
  const z = cap.match(/final Z (-?[\d.]+)/);
  assert.ok(z, cap);
  assert.ok(Math.abs(+z[1] - R_Z) <= 0.005 + 1e-9, `${z[1]} vs R ${R_Z}`);
  assert.match(cap, /No required information size is set here/);
});

test('with no studies left the captions go with the plots', () => {
  const p = loadPage('workbench/index.html', {
    shared: ['shared/ma-core.js', 'shared/heterogeneity-ci.js'],
    pick: s => s.includes('"workbench-v1"'),
    storage: { 'workbench-v1': JSON.stringify({ data: 'A, 0.31, 0.15\nB, -0.12, 0.2\nC, 0.44, 0.31\nD, 0.05, 0.09\nE, 0.27, 0.18', title: 't' }) },
  });
  assert.match(p.el('tile-tsa-stat').textContent, /final Z 1\.95 /);   // metafor rma(method = "FE")$zval = 1.95146
  p.el('f-data').value = '';
  p.fire('f-data', 'input');
  for (const id of ['forest', 'funnel', 'het', 'tsa']) assert.equal(p.el(`tile-${id}-stat`).textContent, '', id);
});
