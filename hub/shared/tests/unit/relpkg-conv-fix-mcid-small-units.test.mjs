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

// ---- second review (reviewer B): the value label of the longest bar ran past the edge of the plot (600 wide), so
// in Chrome the SDC read "0.00" for 0.000139 (inputs / 100,000) and "0.013" for 0.0139 (inputs / 1,000): the fault
// this change is meant to remove, still present in the plot.
// Text cannot be measured in Node, so a label's width is taken as the LARGER of
//   - 6.1 px per character: the digit advance of Arial / Helvetica at 11 px (0.556 em), about the narrowest of the common
//     sans-serif fonts, so a label that fails with this figure is cut off in any of them; and
//   - the page's own estimate, plotLabelWidth(), which the page must use to place the label (and must not be smaller).
// A label squeezed with the SVG attribute textLength has exactly that width.
const PLOT_W = 600, NAME_RIGHT = 230;     // row names are right-aligned at padL - 10 = 230
function labels(p) {
  const html = p.el('plot').innerHTML, out = [];
  // each bar is followed by its value label
  for (const m of html.matchAll(/<rect [^>]*\/><text x="([^"]+)" y="[^"]+" text-anchor="(start|end)"([^>]*)>([^<]*)<\/text>/g)) {
    const x = Number(m[1]), s = m[4], tl = /textLength="([^"]+)"/.exec(m[3]);
    const own = p.ctx.plotLabelWidth ? p.ctx.plotLabelWidth(s) : 0;
    const w = tl ? Number(tl[1]) : Math.max(6.1 * s.length, own);
    out.push({ s, left: m[2] === 'start' ? x : x - w, right: m[2] === 'start' ? x + w : x, own });
  }
  return out;
}
function plotPage(vals) {
  const p = loadPage('mcid/index.html', { pick: s => s.includes('function run()') });
  for (const [k, v] of Object.entries(vals)) p.el(k).value = String(v);
  p.fire('btn-run');
  return p;
}
for (const [k, sdc] of [[1, '13.86'], [1e-3, '0.0139'], [1e-5, '0.000139'], [1e3, '13859.04'], [1e-7, '0.00000139'], [1e6, '13859038.24']]) {
  test(`mcid plot, inputs x${k}: every value label lies inside the plot (the SDC reads ${sdc})`, () => {
    const p = plotPage(scaled(k)), L = labels(p);
    assert.equal(L.length, 7);
    assert.ok(L.some(l => l.s === sdc), L.map(l => l.s).join(' '));
    for (const l of L) {
      assert.ok(l.right <= PLOT_W, `"${l.s}" ends at x = ${l.right.toFixed(1)}, past the plot edge ${PLOT_W}`);
      assert.ok(l.left >= NAME_RIGHT + 4, `"${l.s}" starts at x = ${l.left.toFixed(1)}, over the row names (which end at ${NAME_RIGHT})`);
    }
    assert.equal(typeof p.ctx.plotLabelWidth, 'function', 'the page has a width estimate for its labels');
    for (const l of L) assert.ok(l.own >= 6.1 * l.s.length, `the page's estimate for "${l.s}" (${l.own}) is not below 6.1 px per character`);
  });
}
test('mcid plot: a negative threshold (anchor: worse than "no change") keeps its label inside the plot and off the row names', () => {
  // anchor -13.5 is the longest bar and points left
  const p = plotPage({ ...BASE, 'a-somewhat': -13, 'a-none': 0.5 }), L = labels(p);
  assert.ok(L.some(l => l.s === '-13.50'));
  for (const l of L) { assert.ok(l.right <= PLOT_W, l.s); assert.ok(l.left >= NAME_RIGHT + 4, `"${l.s}" starts at x = ${l.left.toFixed(1)}`); }
});
test('mcid: a value that rounds to 1 is printed like 1 ("1.00", not "1")', () => {
  const t = text(plotPage({ ...BASE, 'd-sd': 1.9992, 'd-sem': 1 }).el('tbody').innerHTML);     // 0.5 SD = 0.9996
  assert.match(t, /0\.5·SD \(Norman\) 1\.00 /); assert.match(t, /1·SEM 1\.00 /);
});
