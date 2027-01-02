// mh-peto: Breslow-Day and Tarone statistics when the pooled Mantel-Haenszel odds ratio is within rounding of 1.
// The expected count was computed as (A - B) / (2 (psi - 1)), which cancels completely there: for these 15 tables the pooled OR is
// 0.9999999999999999 and the page showed both statistics as 0. metafor 4.8-0 rma.mh(..., correct = FALSE): BD = TA = 12.75145561.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../mh-peto/index.html', import.meta.url), 'utf8');
const a = html.indexOf('// ---- engine (unchanged from pre-retrofit) ----'), b = html.indexOf('// ---- axis state', a);
assert.ok(a >= 0 && b > a, 'engine section not found');
const ctx = vm.createContext({});
vm.runInContext(html.slice(a, b), ctx);
const rows = t => t.map(r => ({ e1: r[0], n1: r[1], e2: r[2], n2: r[3] }));

test('Breslow-Day and Tarone are right when the pooled odds ratio rounds to 1', () => {
  ctx.rows = rows([[6,60,5,60],[14,60,10,60],[6,60,3,60],[2,60,3,60],[5,60,7,60],[1,60,0,60],[0,60,2,60],[7,60,6,60],[0,60,2,60],[5,60,2,60],[3,60,2,60],[2,60,2,60],[2,60,4,60],[6,60,9,60],[0,60,2,60]]);
  const r = vm.runInContext('analyse(rows, "OR")', ctx);
  assert.ok(Math.abs(r.mh.est - 1) < 1e-12 , 'pooled OR ' + r.mh.est);
  assert.ok(Math.abs(r.het.assoc.BD - 12.75145561) < 1e-6, 'Breslow-Day ' + r.het.assoc.BD);
  assert.ok(Math.abs(r.het.assoc.TA - 12.75145561) < 1e-6, 'Tarone ' + r.het.assoc.TA);
  assert.equal(r.het.assoc.kpos, 15);
});
test('an ordinary set is unchanged (metafor: BD 3.0174354011, TA 3.0174235934)', () => {
  ctx.rows = rows([[5,100,6,100],[2,100,3,100],[2,100,6,100],[7,100,8,100],[5,100,5,100],[2,100,2,100],[6,100,9,100],[3,100,9,100]]);
  const r = vm.runInContext('analyse(rows, "OR")', ctx);
  assert.ok(Math.abs(r.het.assoc.BD - 3.0174354011) < 1e-8 && Math.abs(r.het.assoc.TA - 3.0174235934) < 1e-8, r.het.assoc.BD + ' ' + r.het.assoc.TA);
});
