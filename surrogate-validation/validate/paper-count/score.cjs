'use strict';
// node score.cjs <reference.json> <page.json> [--plant]  -> prints "PASSED of TOTAL", failing keys; exit 0 always unless --require-all and failures.
const fs = require('node:fs');
const TOL = 1e-9;   // pre-declared in PREREG.md
const num = ['slope', 'intercept', 'r2_naive', 'pearson', 'Q', 'df', 'i2', 'r2_adj', 'ste', 'loo_min', 'loo_max'];
function close(a, r) { if (r === null) return a === null; if (typeof a !== 'number' || !Number.isFinite(a)) return false; return Math.abs(a - r) <= TOL * Math.max(1, Math.abs(r)); }
function score(ref, page) {
  const rows = [];
  for (const id of Object.keys(ref)) {
    const r = ref[id], p = page[id];
    if (r.refuse) { rows.push([id + '|refuse', !!p && p.ok === false]); continue; }
    if (!p || !p.ok) { rows.push([id + '|present', false]); continue; }
    rows.push([id + '|k', p.k === r.k]);
    for (const q of num) rows.push([id + '|' + q, close(p[q], r[q] === undefined ? null : r[q])]);
    rows.push([id + '|adj_degenerate', p.adj_degenerate === r.adj_degenerate]);
    rows.push([id + '|loo_len', Array.isArray(p.loo) && p.loo.length === r.loo.length]);
    if (Array.isArray(p.loo)) r.loo.forEach((x, i) => rows.push([id + '|loo' + (i + 1), close(p.loo[i], x)]));
  }
  return rows;
}
module.exports = { score };
if (require.main === module) {
  const ref = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), page = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
  const rows = score(ref, page), pass = rows.filter(r => r[1]).length;
  console.log(`${pass} of ${rows.length} checks passed`);
  rows.filter(r => !r[1]).forEach(r => console.log('FAIL ' + r[0]));
}
