// mixmeta 1.2.2 register rows 2-3 (a missing outcome treated as an observed 0), tested on hsroc.
// A study with no diseased participants (TP + FN = 0) has no sensitivity. On main the page added
// 0.5 to its cells and used logit(Se) = 0 (sensitivity 50%, variance 4) as an observed value, with
// no message; the same for a study with no non-diseased participants, and for a row of four zeros.
// Reference (R 4.5.1, mada 0.5.12, reitsma(method = "ml")) for the five complete studies:
//   sensitivity 0.800000, false-positive rate 0.143957 (specificity 0.856043).
// mada itself uses the 50% for a one-group row (sens 0.795136, spec 0.855415 with row "0, 12, 0, 88")
// and stops on four zeros; dta-sroc already refuses these rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const FIVE = 'A, 40, 10, 10, 90\nB, 80, 5, 20, 95\nC, 20, 30, 5, 70\nD, 60, 12, 15, 188\nE, 100, 40, 25, 60';
function run(data) {
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: s => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data, title: 't' });
  return { r: p.ctx.__almResults(), summary: text(p.el('summary-wrap').innerHTML), table: text(p.el('per-study-wrap').innerHTML), warn: p.el('warn-banner').textContent };
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} vs ${b}`);

test('hsroc: five complete studies equal mada::reitsma(method = "ml")', () => {
  const { r, warn } = run(FIVE);
  near(r.pool_se, 0.800000, 2e-6, 'sensitivity'); near(r.pool_sp, 0.856043, 2e-6, 'specificity');
  assert.equal(warn, '');
});

for (const [name, row, what] of [
  ['no diseased participants', 'F, 0, 12, 0, 88', /Line 6 \(F\): no diseased participants \(TP \+ FN = 0\)/],
  ['no non-diseased participants', 'F, 45, 0, 5, 0', /Line 6 \(F\): no non-diseased participants \(FP \+ TN = 0\)/],
  ['four zeros', 'F, 0, 0, 0, 0', /Line 6 \(F\): no diseased participants \(TP \+ FN = 0\) and no non-diseased participants \(FP \+ TN = 0\)/],
]) {
  test(`hsroc: a row with ${name} is left out and named, not used as 50%`, () => {
    const { r, warn, table } = run(FIVE + '\n' + row);
    assert.match(warn, what, 'banner: ' + warn);
    assert.match(warn, /left out/);
    assert.equal(r.rows.length, 5, 'studies used');
    near(r.pool_se, 0.800000, 2e-6, 'sensitivity'); near(r.pool_sp, 0.856043, 2e-6, 'specificity');
    assert.doesNotMatch(table, /F\*? /);
  });
}

test('hsroc: with the one-group row left out, three complete studies are still needed', () => {
  const { summary, table, warn } = run('A, 40, 10, 10, 90\nB, 80, 5, 20, 95\nF, 0, 12, 0, 88');
  assert.equal(summary, '');
  assert.match(table, /Need at least 3 studies/);
  assert.match(warn, /Line 3 \(F\)/);
});
