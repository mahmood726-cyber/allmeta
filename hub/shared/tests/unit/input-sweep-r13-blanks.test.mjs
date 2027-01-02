// benford-screen: "1e", "2e+", "3e-" are not numbers (parseFloat read them as 1, 2, 3 and screened them).
// reporting-bias: an empty "studies identified" box is unknown, not 0; the page said 73.7% linkage without saying the denominator changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function screen(v) {
  const p = loadPage('benford-screen/index.html', { shared: ['shared/benford-v1.js'], pick: s => /AlmBenford\.analyze/.test(s) });
  p.el('f-data').value = v; p.fire('btn-run');
  return { r: p.ctx.__lastBenford, out: text(p.el('result').innerHTML) };
}
const GOOD = Array.from({ length: 40 }, (_, i) => String(Math.round(100 * Math.pow(10, (i % 20) / 7 + 1)))).join('\n');
test('benford-screen: incomplete scientific notation is not counted as a number and is named', () => {
  const s = screen(GOOD + '\n1e\n2e+\n3e-');
  assert.equal(s.r.n, 40, 'only the 40 real numbers are screened');
  for (const tok of ['1e', '2e+', '3e-']) assert.ok(s.out.includes(tok), tok + ' named in: ' + s.out.slice(0, 300));
});
test('benford-screen: complete scientific notation and plain numbers are still counted', () => {
  const s = screen(GOOD + '\n1.5e3\n2E+2\n-4e-1');
  assert.equal(s.r.n, 43);
});

function rb(ident, incl, miss) {
  const p = loadPage('reporting-bias/index.html', { shared: ['shared/ma-core.js', 'shared/egger.js'], doc: { getElementsByName: () => [] } });
  p.el('n-ident').value = ident; p.el('n-incl').value = incl; p.el('n-miss').value = miss; p.fire('n-ident', 'input');
  return { out: text(p.el('denom-out').innerHTML), d: p.ctx.__denom };
}
test('reporting-bias: a blank identified count says the denominator is included + unavailable', () => {
  const r = rb('', '14', '5');
  assert.match(r.out, /left blank/); assert.match(r.out, /included \+ unavailable \(19\)/);
  assert.match(r.d.denominatorBasis, /left blank/);
});
test('reporting-bias: an identified count below included + unavailable is disclosed', () => {
  const r = rb('10', '14', '5');
  assert.match(r.out, /below included \+ unavailable \(19\)/);
});
test('reporting-bias: a consistent identified count gets no extra note and the same rate as before', () => {
  const r = rb('22', '14', '5');
  assert.doesNotMatch(r.out, /data-denominator-basis/); assert.match(r.out, /63\.6% linkage rate \(included ÷ denominator 22\)/);
});
