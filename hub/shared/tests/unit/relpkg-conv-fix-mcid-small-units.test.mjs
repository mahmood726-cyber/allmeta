// mcid: the page printed every threshold with 2 decimals, exported it rounded to 4 decimals, and drew the bars on
// an axis that is never narrower than -1 to 1. All three are fixed numbers in units of the outcome, so a scale
// measured in small units lost its result:
//   SD 0.012, SEM 0.005 (the default inputs divided by 1,000):
//     0.5 SD = 0.006   shown as 0.01;  0.3 SD = 0.0036 shown as 0.00 and exported as 0.0036 (4 decimals happen to hold)
//   SD 0.00012 (divided by 100,000): 0.3 SD = 0.000036, shown as 0.00 and exported as 0 (0.5 SD: 0.0001 for 0.00006)
// The same input in other units must give the same thresholds, times the unit.
// (Class of row 225 of related_packages_register.csv: compute.es rounds returned values to 2 decimals.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function page(vals) {
  const p = loadPage('mcid/index.html', { pick: s => s.includes('function run()') });
  for (const [k, v] of Object.entries(vals)) p.el(k).value = String(v);
  p.fire('btn-run');
  return { out: () => text(p.el('tbody').innerHTML), last: () => p.ctx.__almLastMcid(), plot: () => p.el('plot').innerHTML };
}
const BASE = { 'd-sd': 12, 'd-sem': 5, 'a-somewhat': 6.5, 'a-none': 0.5, 'ni-hist': 8, 'ni-frac': 0.5 };
const scaled = k => Object.fromEntries(Object.entries(BASE).map(([id, v]) => [id, id === 'ni-frac' ? v : v * k]));
const Z = 1.959963984540054;
// the seven thresholds from the rules printed on the page
const want = k => [0.5 * 12, 0.3 * 12, 5, Z * 5, Z * Math.SQRT2 * 5, 6, 4].map(v => v * k);

// The export keeps its 4 decimals for values of 1 or more (mcid-audit6 pins that); below 1 it must keep 5
// significant digits, so the relative rounding error is at most 5e-5 in any unit.
test('mcid: the exported thresholds keep their digits in any unit (relative error at most 5e-5)', () => {
  for (const k of [1, 1e-3, 1e-5, 1e3]) {
    const got = page(scaled(k)).last().thresholds.map(t => t.value), w = want(k);
    assert.equal(got.length, 7);
    got.forEach((g, i) => assert.ok(Math.abs(g - w[i]) <= 5e-5 * Math.abs(w[i]), `x${k} threshold ${i + 1}: ${g} for ${w[i]}`));
  }
});

test('mcid: small units are printed with their digits, not as 0.00 or 0.01', () => {
  const t = page(scaled(1e-3)).out();
  assert.match(t, /0\.5·SD \(Norman\) 0\.006 /);
  assert.match(t, /0\.3·SD 0\.0036 /);
  assert.match(t, /1·SEM 0\.005 /);
  assert.match(t, /preserve 50% of active effect\) 0\.004 /);
  assert.doesNotMatch(t, / 0\.00 | 0\.01 /);
  const u = page(scaled(1e-5)).out();
  assert.match(u, /0\.5·SD \(Norman\) 0\.00006 /); assert.match(u, /0\.3·SD 0\.000036 /);
});

test('mcid: ordinary units print as before (2 decimals)', () => {
  const t = page(BASE).out();
  assert.match(t, /0\.5·SD \(Norman\) 6\.00 /); assert.match(t, /0\.3·SD 3\.60 /); assert.match(t, /1·SEM 5\.00 /);
  assert.match(t, /1\.96·SEM 9\.80 /); assert.match(t, /SDC = 1\.96·√2·SEM 13\.86 /);
  assert.match(t, /Anchor \(Juniper\) 6\.00 /); assert.match(t, /preserve 50% of active effect\) 4\.00 /);
  assert.match(page(scaled(1e3)).out(), /0\.5·SD \(Norman\) 6000\.00 /);
});

test('mcid: the bars have the same length in any unit', () => {
  const widths = k => [...page(scaled(k)).plot().matchAll(/<rect [^>]*width="([^"]+)"/g)].map(m => Number(m[1]));
  const base = widths(1);
  assert.equal(base.length, 7); assert.ok(Math.max(...base) > 100);
  for (const k of [1e-3, 1e-5, 1e3]) widths(k).forEach((w, i) => assert.ok(Math.abs(w - base[i]) < 1e-6, `x${k} bar ${i + 1}: ${w} for ${base[i]}`));
});
