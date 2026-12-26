// mixmeta 1.2.2 register rows 2-3 (a missing outcome treated as an observed 0), tested on hsroc.
// A study with no diseased participants (TP + FN = 0) has no sensitivity. The page adds 0.5 to the
// cells and uses logit(Se) = 0 (sensitivity 50%) as an observed value; the same for a study with no
// non-diseased participants. R package mada does exactly this, and the page copies mada.
//
// Decision (Mahmood, 24 Dec 2026): KEEP mada's behaviour, so the page's numbers stay equal to
// mada::reitsma, and show a visible note that names such rows. On main there was no message.
// This file pins (a) the numbers equal mada on such input and (b) the note.
//
// Reference: R 4.5.1 (webR), mada 0.5.12, reitsma(method = "ml"), default correction (0.5, "all"),
// run 24 Dec 2026. Five complete studies A-E below, then the extra rows (TP, FP, FN, TN):
//   none                      sens 0.80000000  spec 0.85604254  rho  0.000000
//   0, 12, 0, 88              sens 0.79513598  spec 0.85541486  rho  0.997369
//   45, 0, 5, 0               sens 0.80495245  spec 0.84172007  rho  0.999989
//   0,12,0,88 and 45,0,5,0    sens 0.80398693  spec 0.84817043  rho  0.999981
//   0, 0, 0, 0   and   0, 12, 0, 0:   mada stops, "Some study with three or more zeroes in 2x2 table!"
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const FIVE = 'A, 40, 10, 10, 90\nB, 80, 5, 20, 95\nC, 20, 30, 5, 70\nD, 60, 12, 15, 188\nE, 100, 40, 25, 60';
function run(data) {
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: s => s.includes('"hsroc-v1"') });
  // the helper's classList is a stub; record the classes the page sets on the banner
  const banner = p.el('warn-banner'), cls = new Set();
  banner.classList = { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle() {} };
  p.ctx.__almRestore({ data, title: 't' });
  return { r: p.ctx.__almResults(), summary: text(p.el('summary-wrap').innerHTML), table: text(p.el('per-study-wrap').innerHTML), warn: banner.textContent, banner };
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} vs ${b}`);
const KEPT = /As in the R package mada, 0\.5 is added to every cell \(continuity correction\) and the missing rate is then treated as an observed 50%\. This carries no information about that rate, but it does change the pooled results\. You may remove (this row|these rows)\./;

test('hsroc: five complete studies equal mada::reitsma(method = "ml"), and there is no note', () => {
  const { r, warn } = run(FIVE);
  near(r.pool_se, 0.80000000, 2e-6, 'sensitivity'); near(r.pool_sp, 0.85604254, 2e-6, 'specificity');
  assert.equal(warn, '');
});

for (const [name, extra, se, sp, rho, named] of [
  ['no diseased participants', 'F, 0, 12, 0, 88', 0.79513598, 0.85541486, 0.997369,
    [/A row with an empty group is used in the model: line 6 \(F\): no diseased participants \(TP \+ FN = 0\), so sensitivity enters as 50%\./]],
  ['no non-diseased participants', 'F, 45, 0, 5, 0', 0.80495245, 0.84172007, 0.999989,
    [/A row with an empty group is used in the model: line 6 \(F\): no non-diseased participants \(FP \+ TN = 0\), so specificity enters as 50%\./]],
  ['one row of each kind', 'F, 0, 12, 0, 88\nG, 45, 0, 5, 0', 0.80398693, 0.84817043, 0.999981,
    [/Rows with an empty group are used in the model: line 6 \(F\): no diseased participants/, /; line 7 \(G\): no non-diseased participants \(FP \+ TN = 0\), so specificity enters as 50%\./]],
]) {
  test(`hsroc: ${name}: the row is kept, the numbers equal mada, and a visible note names the row`, () => {
    const { r, warn, banner, table } = run(FIVE + '\n' + extra);
    // (a) numbers equal mada::reitsma(method = "ml") on the same rows
    assert.equal(r.rows.length, 5 + extra.split('\n').length, 'studies used');
    near(r.pool_se, se, 2e-6, 'sensitivity'); near(r.pool_sp, sp, 2e-6, 'specificity'); near(r.rho, rho, 2e-4, 'correlation');
    assert.match(table, /F\*? /, 'the row is listed in the per-study table');
    // (b) the note is shown and names the row (fails on main: no message at all)
    for (const re of named) assert.match(warn, re, 'banner: ' + warn);
    assert.match(warn, KEPT);
    assert.ok(banner.classList.contains('is-visible'), 'banner is visible');
    assert.doesNotMatch(warn, /cannot be checked against mada/);
  });
}

for (const [name, row, what] of [
  ['four zeros', 'F, 0, 0, 0, 0', /line 6 \(F\): no participants at all, so sensitivity and specificity both enter as 50%\./],
  ['an empty group and one more zero cell', 'F, 0, 12, 0, 0', /line 6 \(F\): no diseased participants \(TP \+ FN = 0\), so sensitivity enters as 50%\./],
]) {
  test(`hsroc: ${name} (mada stops on three or more zero cells): the page keeps its previous result and says it cannot be checked against mada`, () => {
    const { r, warn, banner } = run(FIVE + '\n' + row);
    assert.equal(r.rows.length, 6);
    assert.match(warn, what); assert.match(warn, KEPT);
    assert.match(warn, /mada::reitsma itself stops with an error when a row has three or more zero cells \(line 6\), so with that row the results below cannot be checked against mada\./);
    assert.ok(banner.classList.contains('is-visible'));
  });
}

test('hsroc: the note goes away when the row is removed, and a zero cell in a study with both groups gives no note', () => {
  assert.equal(run(FIVE + '\nF, 0, 12, 3, 88').warn, '');
  const k3 = run('A, 40, 10, 10, 90\nB, 80, 5, 20, 95\nF, 0, 12, 0, 88');
  assert.match(k3.warn, /line 3 \(F\): no diseased participants/);
  assert.match(k3.warn, /k=3/);
});
