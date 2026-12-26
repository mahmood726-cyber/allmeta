'use strict';
/* Applies the pre-registered rules of RESULTS.md to results/sim.jsonl and prints the tables.   node summarise.cjs */
const fs = require('node:fs'), path = require('node:path');
const R = fs.readFileSync(path.join(__dirname, 'results', 'sim.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const ORDER = require('./sim.cjs').SCEN.map(s => s.id); R.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
const M = ['plsbc_published', 'plsbc_corrected', 'pl', 'reml_hksj', 'umfs_t', 'umfs_z', 'cmel_t', 'cmel_z'], LIMIT = 0.95 - 3 * Math.sqrt(0.95 * 0.05 / 1000);
const cov = (r, m) => r.cover[m] / r.common, f = (x, d) => (x === null || !Number.isFinite(x) ? 'inf' : x.toFixed(d));
console.log(`${R.length} of ${ORDER.length} scenarios; undercoverage limit ${LIMIT.toFixed(3)}; left out: ${R.reduce((s, r) => s + r.few, 0)} data sets with < 2 informative studies, ${R.reduce((s, r) => s + r.separated, 0)} completely separated, ${R.reduce((s, r) => s + r.reps - r.few - r.separated - r.common, 0)} where a Wald method gave no interval; statistic/interval disagreements ${R.reduce((s, r) => s + r.disagree, 0)}\n`);
console.log('| k | tau² | control risk | ' + M.join(' | ') + ' |\n|' + '---|'.repeat(M.length + 3));
for (const r of R) console.log(`| ${r.k} | ${r.tau2} | ${r.risk.join('-')} | ` + M.map(m => `${f(cov(r, m), 3)} / ${f(r.medianWidth[m], 2)}`).join(' | ') + ' |');
const S = {};
console.log('\n| method | scenarios undercovering | lowest coverage (MCSE) | mean abs(coverage - 0.95) |\n|---|---|---|---|');
for (const m of M) {
  const c = R.map(r => cov(r, m)), lo = Math.min(...c), n = R[c.indexOf(lo)].common;
  S[m] = { under: c.filter(x => x < LIMIT).length, lo, se: Math.sqrt(lo * (1 - lo) / n), dev: c.reduce((s, x) => s + Math.abs(x - 0.95), 0) / c.length };
  console.log(`| ${m} | ${S[m].under} / ${R.length} | ${f(lo, 3)} (${f(S[m].se, 3)}) | ${f(S[m].dev, 3)} |`);
}
console.log('');
for (const a of ['plsbc_published', 'plsbc_corrected']) for (const b of M) if (!b.startsWith('plsbc')) {
  const gap = (S[a].lo - S[b].lo) / Math.hypot(S[a].se, S[b].se), narrower = R.filter(r => (r.medianWidth[a] ?? Infinity) < (r.medianWidth[b] ?? Infinity)).length;
  const beats = S[a].under < S[b].under && gap > 2 ? 'beats (coverage)' : S[a].under === 0 && S[b].under === 0 && narrower > R.length / 2 ? 'beats (width)' : 'not better';
  console.log(`${a} vs ${b}: ${beats}; undercovers in ${S[a].under} vs ${S[b].under}, lowest coverage differs by ${f(gap, 1)} MCSE, narrower in ${narrower} of ${R.length}`);
}
