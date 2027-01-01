import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const reference = JSON.parse(fs.readFileSync(new URL('./symmetry-anytime-r-validation.json', import.meta.url)))[0];
function page() {
  const p = loadPage('living-rob-pool/index.html', {
    shared: ['shared/ma-core.js', 'shared/living-rob-pool.js', 'living-rob-pool/symmetry-anytime.js'],
  });
  p.el('src').value = p.html.match(/<textarea[^>]*id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  p.el('f-sym-scale').value = '0.4';
  p.fire('btn-run');
  return p;
}

test('default page renders the R-checked e-values, limits and first alert', () => {
  const p = page(), table = p.el('qs:#sym tbody').innerHTML;
  assert.equal((table.match(/<tr>/g) || []).length, 8);
  reference.e.forEach(e => assert.ok(table.includes('<td>' + e.toPrecision(3) + '</td>')));
  assert.ok(table.includes(reference.lo[0].toFixed(3) + ', ' + reference.hi[0].toFixed(3)));
  assert.match(table, /needs 6 studies/);
  assert.match(p.el('sym-note').textContent, /first rejected at study 7/);
  assert.match(p.el('sym-r').textContent, /plogis/);
});

test('date order is stable, independent of snapshots and RoB re-ratings', () => {
  const p = page(), original = p.el('qs:#sym tbody').innerHTML;
  const lines = p.el('src').value.trim().split('\n');
  p.el('src').value = [lines[0], ...lines.slice(1).reverse().map(s => s.replace(/\|low/g, '|high'))].join('\n');
  p.el('f-snaps').value = '2022-01-01';
  p.fire('btn-run');
  assert.equal(p.el('qs:#sym tbody').innerHTML, original);
});

test('invalid tuning clears earlier symmetry results and export; edits mark results stale', () => {
  const p = page();
  for (const value of ['0', '', '-1', 'Infinity']) {
    p.el('f-sym-scale').value = value;
    p.fire('f-sym-scale', 'input');
    assert.equal(p.el('analysis-stale').hidden, false);
    p.fire('btn-run');
    assert.equal(p.el('analysis-stale').hidden, true);
    assert.equal(p.el('qs:#sym tbody').innerHTML, '');
    assert.equal(p.el('sym-r').textContent, '');
    assert.match(p.el('sym-note').textContent, /expected effect size/);
  }
});

test('refused study data clears symmetry output together with older page results', () => {
  const p = page();
  p.el('src').value += '\n0.3,0.02,2024-02-30,2024-02-01|low';
  p.fire('btn-run');
  assert.match(p.el('qs:#series tbody').innerHTML, /Not pooled/);
  assert.equal(p.el('qs:#sym tbody').innerHTML, '');
  assert.equal(p.el('sym-r').textContent, '');
  assert.equal(p.el('sym-note').textContent, '');
});
