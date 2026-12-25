// dose-response-ma headline: "RR per unit = 1.0000 [1.0000, 1.0000]" whenever the dose is in a small unit
// (dosresmeta 2.2.0 fault register I165: default digits hide small slopes; milk_mort in grams prints 0.0000).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const page = dosePage();
const times = f => page.exampleRows.map(l => { const p = l.split(','); p[1] = ' ' + (+p[1] * f); return p.join(','); }).join('\n');
const rrPerUnit = h => { const m = h.match(/RR per unit = ([\d.]+) \[([\d.]+), ([\d.]+)\]/); assert.ok(m, h); return m.slice(1); };

test('ordinary slope: the headline is unchanged (4 decimals)', () => {
  const r = page.run({});
  assert.ok(r.headline.includes('Pooled slope -0.004365 log RR per unit of dose (SE 0.00589); RR per unit = 0.9956 [0.9842, 1.0072].'), r.headline);
});

for (const f of [1000, 1e6]) test(`dose in a unit ${f} times smaller: the RR per unit and its interval are not all printed as 1.0000`, () => {
  const r = page.run({ data: times(f), method: 'FE' }), b = r.last.beta[0], se = Math.sqrt(r.last.cov[0][0]);
  const [rr, lo, hi] = rrPerUnit(r.headline);
  assert.ok(new Set([rr, lo, hi]).size === 3, `three different values expected: ${rr} [${lo}, ${hi}]`);
  assert.notEqual(rr, '1.0000');
  // the printed values are exp(b) and exp(b -+ 1.96 SE), to at least 2 significant digits of their distance from 1
  for (const [txt, exact] of [[rr, Math.exp(b)], [lo, Math.exp(b - 1.959963984540054 * se)], [hi, Math.exp(b + 1.959963984540054 * se)]])
    assert.ok(Math.abs(+txt - exact) <= 0.05 * Math.abs(Math.expm1(b)), `${txt} against ${exact}`);
  assert.ok(+lo < +rr && +rr < +hi);
});

test('a slope of exactly 0 still prints 1.0000', () => {
  const flat = page.exampleRows.map(l => { const p = l.split(','); if (p[5].trim()) p[4] = ' 0'; return p.join(','); }).join('\n');
  assert.match(page.run({ data: flat, method: 'FE', cov: 'indep' }).headline, /RR per unit = 1\.0000 \[/);
});
