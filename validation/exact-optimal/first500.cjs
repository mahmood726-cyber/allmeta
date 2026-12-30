/* Coverage of the optimal interval on the same first 500 data sets that exact1 was run on (amendment 1 in RESULTS.md),
 * and why Mantel-Haenszel misses: node first500.cjs > results/first500.txt */
'use strict';
const { SCEN, dataset, mh } = require('./sim.cjs'), E = require('../../shared/exact-optimal.js');
const sims = require('node:fs').readFileSync(require('node:path').join(__dirname, 'results', 'sim.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
let under = 0, lo = 1, hi = 0;
SCEN.forEach((s, si) => {
  if (s.measure !== 'OR' || s.stress) return;
  let c = 0; const th = Math.log(s.ratio);
  for (let r = 0; r < 500; r++) { const ci = E.fit(dataset(si, r).d, { measure: 'OR' }).ci; if (ci[0] <= th && th <= ci[1]) c++; }
  const g = sims.find(x => x.id === s.id), p = c / 500; if (p < 0.9208) under++; lo = Math.min(lo, p); hi = Math.max(hi, p);
  console.log(s.id.padEnd(24), 'optimal', p.toFixed(3), 'exact1', (g.cover.exact1 / g.n.exact1).toFixed(3));
});
console.log('optimal on the first 500: undercovers (< 0.9208) in', under, 'of 36, coverage', lo.toFixed(3), 'to', hi.toFixed(3));
for (const g of sims.filter(x => !x.stress && x.none.mh)) console.log('MH without an interval', g.id, g.none.mh, 'of', g.n.mh, '; coverage where it has one', (g.cover.mh / (g.n.mh - g.none.mh)).toFixed(3));
