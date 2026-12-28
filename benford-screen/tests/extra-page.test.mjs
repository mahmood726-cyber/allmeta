import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';
import X from '../benford-extra.js';

const page = () => loadPage('benford-screen/index.html', {
  shared: ['shared/benford-v1.js', 'benford-screen/benford-extra.js'],
  pick: s => /AlmBenford\.analyze/.test(s),
});
const pFormat = p => p < 1e-4 ? p.toExponential(1) : p.toFixed(4);

test('real page renders both examples and preserves the reference results', () => {
  const p = page();
  for (const button of ['btn-example', 'btn-example-anom']) {
    p.fire(button);
    const r = p.ctx.__lastBenfordExtra;
    assert.equal(r.ok, true);
    assert.equal(r.gate.n, p.ctx.__lastBenford.n);
    const table = text(p.el('extra-tests').innerHTML);
    for (const t of r.tests.filter(t => t.evaluable)) {
      assert.ok(table.includes(pFormat(t.p)));
      assert.ok(table.includes(pFormat(t.pAsymptotic)));
      if (t.interpretable) assert.ok(table.includes(pFormat(t.pHolm)));
    }
    if (button === 'btn-example') {
      assert.equal(r.gate.pass, true);
      assert.match(p.el('extra-calib').textContent, /asymptotic.*80% power/);
    } else {
      assert.equal(r.gate.rangeOk, false);
      assert.match(table, /not interpretable \(gate\)/);
      assert.match(p.el('extra-calib').textContent, /not applicable/);
    }
  }
});

test('invalid, empty and all-zero inputs clear every extra result and test hook', () => {
  const p = page();
  for (const input of ['120,340', '', '0 0 NaN']) {
    p.fire('btn-example');
    p.el('f-data').value = input;
    p.fire('f-data', 'input');
    assert.equal(p.ctx.__lastBenford, null);
    assert.equal(p.ctx.__lastBenfordExtra, null);
    for (const id of ['extra-gate', 'extra-tests']) assert.equal(p.el(id).innerHTML, '');
    assert.equal(p.el('extra-calib').textContent, '');
  }
});

test('small wide samples use exact/MC tests with warnings and remain reproducible', () => {
  const p = page();
  for (const n of [8, 30]) {
    p.el('f-data').value = Array.from({ length: n }, (_, i) => Math.round(100 * 10 ** (4 * i / (n - 1)))).join('\n');
    p.fire('btn-run');
    const r = p.ctx.__lastBenfordExtra;
    assert.equal(r.gate.level, 'warn');
    assert.equal(r.tests[0].method, n === 8 ? 'exact' : 'mc');
    assert.equal(r.familySize, 3);
    p.fire('btn-run');
    assert.equal(p.ctx.__lastBenfordExtra.tests[0].p, r.tests[0].p);
    assert.match(text(p.el('extra-gate').innerHTML), /usable with caution/);
  }
});

test('gate handles exact three-decade boundaries and extreme finite values', () => {
  assert.equal(X.applicability([1, 1000]).rangeOk, true);
  assert.equal(X.applicability([0.001, 1]).rangeOk, true);
  assert.equal(X.applicability([1, 999.999]).rangeOk, false);
  const g = X.applicability([Number.MIN_VALUE, Number.MAX_VALUE]);
  assert.ok(Number.isFinite(g.orders));
  assert.equal(g.rangeOk, true);
});

test('last digit retains safe integer units and excludes unrecoverable units', () => {
  assert.equal(X.lastDigit(1234567890123450), 0);
  assert.equal(X.lastDigit(Number.MAX_SAFE_INTEGER), 1);
  assert.equal(X.lastDigit(1e20), null);
});
