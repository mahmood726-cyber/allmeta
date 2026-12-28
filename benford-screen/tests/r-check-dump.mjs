// Synthetic inputs only. Run from the repository root, then run r-check.R.
import { writeFileSync } from 'node:fs';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const p = loadPage('benford-screen/index.html', {
  shared: ['shared/benford-v1.js', 'benford-screen/benford-extra.js'],
  pick: s => /AlmBenford\.analyze/.test(s),
});
const cases = [];
for (const button of ['btn-example', 'btn-example-anom']) {
  p.fire(button);
  cases.push({ name: button, values: p.el('f-data').value.split(', ').map(Number), result: p.ctx.__lastBenfordExtra });
}
const inputs = {
  exact: [123, 246, 371, 492, 653, 784, 815, 926000],
  mc: Array.from({ length: 100 }, (_, i) => Math.round(100 * 10 ** (4 * (i + 0.5) / 100))),
  decimals: Array.from({ length: 100 }, (_, i) => (100 + (i * 37) % 900) / 100),
  tiny: [123, 246, 371, 492, 653000],
};
for (const [name, values] of Object.entries(inputs)) {
  p.el('f-data').value = values.join('\n');
  p.fire('btn-run');
  cases.push({ name, values, result: p.ctx.__lastBenfordExtra });
}
// R literals avoid a dependency on jsonlite. This file contains only generated data.
function r(x) {
  if (x == null) return 'NULL';
  if (typeof x === 'boolean') return x ? 'TRUE' : 'FALSE';
  if (typeof x === 'number') return String(x);
  if (typeof x === 'string') return JSON.stringify(x);
  if (Array.isArray(x)) return `list(${x.map(r).join(',')})`;
  return `list(${Object.entries(x).map(([key, value]) => `${key}=${r(value)}`).join(',')})`;
}
writeFileSync(new URL('r-check-input.R', import.meta.url), 'cases <- ' + r(cases) + '\n');
console.log(`Exported ${cases.length} real-page synthetic cases for base R.`);
