// sequential-ma: rows the parser reads doubtfully are named, and edited rows never leave the old table up.
// Parser rule (9 Dec): keep main's reading of a suspect row and warn naming it; leave out only a row that
// cannot be read, and say so. Found 2026-12-11 (Chromium, also on PR #889's head):
//  - "-0.764204, 0.261630, 1,344" (thousands separator) was read as n = 1 with no word; with the magnesium
//    rows written that way the decision changed (reject-H0 -> continue on #889);
//  - decimal-comma rows ("0,186, -3,057") vanished silently ("No looks to analyse"), "0.5x" was read as 0.5;
//  - editing the rows left the previous table and decision on screen as if current.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

// f-ris: the required information size field of PR #889 (ignored on main), so the test also runs once combined.
function page() { const p = loadPage('sequential-ma/index.html', { shared: ['shared/sequential-ma.js'] }); p.el('f-ris').value = '4011'; p.el('f-alpha').value = '0.05'; return p; }
function runWith(p, src) { p.el('src').value = src; p.fire('btn-run'); return text(p.el('row-warn').textContent || p.el('row-warn').innerHTML); }

test('sequential-ma: a thousands separator in N is kept as read and the row is named', () => {
  const p = page();
  const w = runWith(p, '-1.080435, 0.353405, 746\n-0.764204, 0.261630, 1,344\n-0.893485, 0.197228, 2026');
  assert.match(w, /line 2/); assert.ok(w.includes('1,344'), w);
  assert.ok(p.el('qs:#looks tbody').innerHTML.includes('<tr>'), 'main reading kept: the table is still computed');
});

test('sequential-ma: decimal-comma rows are named, not dropped in silence', () => {
  const p = page();
  const w = runWith(p, '0,186, -3,057\n0,335, -2,921');
  assert.match(w, /line 1/); assert.match(w, /line 2/); assert.ok(w.includes('0,186, -3,057'), w);
});

test('sequential-ma: a number with trailing text ("0.5x") is named', () => {
  const p = page();
  const w = runWith(p, '0.2, 1.0\n0.5x, 1.5\n1.0, 2.5');
  assert.match(w, /line 2/); assert.ok(w.includes('0.5x'), w);
  assert.ok(!/line [13]\b/.test(w), 'clean rows are not named: ' + w);
});

test('sequential-ma: editing the rows withdraws the previous table and decision', () => {
  const p = page();
  runWith(p, '0.2, 1.0\n0.5, 1.5\n1.0, 2.5');
  assert.ok(p.el('qs:#looks tbody').innerHTML.includes('<tr>'));
  p.el('src').value = '0.2, 0.1\n0.5, 0.2\n1.0, 0.3';
  p.fire('src', 'input');
  assert.equal(p.el('qs:#looks tbody').innerHTML, '');
  assert.ok(!/reject-H0/.test(p.el('overall').innerHTML + p.el('overall').textContent), 'old decision still shown');
  assert.equal(p.ctx.__almLastSequentialMA(), null);
});
