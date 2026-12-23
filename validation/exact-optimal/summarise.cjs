'use strict';
/* Applies the pre-registered rules of RESULTS.md to results/sim.jsonl and prints the tables.   node summarise.cjs */
const fs = require('node:fs'), path = require('node:path');
const R = fs.readFileSync(path.join(__dirname, 'results', 'sim.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const f = (x, d) => (x === null || x === undefined ? '-' : x.toFixed(d)), cov = (r, m) => r.cover[m] / r.n[m], lim = n => 0.95 - 3 * Math.sqrt(0.95 * 0.05 / n);
const RIVALS = { OR: ['exact1', 'strict', 'mh', 'peto'], RR: ['mh'] };
for (const measure of ['OR', 'RR']) {
  const s = R.filter(r => r.measure === measure && !r.stress), M = ['opt'].concat(RIVALS[measure]); if (!s.length) continue;
  console.log(`\n### ${measure}: ${s.length} scenarios, coverage (then median width ratio optimal / rival)\n| k | ratio | control risk | allocation | ` + M.join(' | ') + ' |\n|' + '---|'.repeat(M.length + 4));
  for (const r of s) console.log(`| ${r.k} | ${r.trueRatio} | ${r.risk.join('-')} | ${r.alloc}:1 | ` + M.map(m => (m === 'opt' ? f(cov(r, m), 3) : `${f(cov(r, m), 3)} (${f(r.ratio[m], 3)})`)).join(' | ') + ' |');
  const U = m => s.filter(r => cov(r, m) < lim(r.n[m])).length, u0 = U('opt');
  console.log(`\noptimal: undercovers in ${u0} of ${s.length}, coverage ${f(Math.min(...s.map(r => cov(r, 'opt'))), 3)} to ${f(Math.max(...s.map(r => cov(r, 'opt'))), 3)}`);
  for (const m of RIVALS[measure]) {
    const u = U(m), below = s.filter(r => r.ratio[m] < 1).length, near = s.filter(r => r.ratio[m] >= 0.98 && r.ratio[m] <= 1.02).length, need = s.length * 30 / 36;
    const w = s.map(r => r.ratio[m]).filter(Number.isFinite).sort((a, b) => a - b);
    const v = u0 <= u && (u0 < u || below >= need) ? 'beats' : near >= need && u0 <= u ? 'parity' : 'not better';
    console.log(`vs ${m}: ${v}${near >= need ? ' (width within 2%)' : ''}; ${m} undercovers in ${u}, coverage ${f(Math.min(...s.map(r => cov(r, m))), 3)} to ${f(Math.max(...s.map(r => cov(r, m))), 3)}, no interval in ${s.reduce((t, r) => t + r.none[m], 0)} of ${s.reduce((t, r) => t + r.n[m], 0)}; optimal narrower in ${below} scenarios, width ratio ${f(w[0], 3)} to ${f(w[w.length - 1], 3)}, middle ${f(w[Math.floor(w.length / 2)], 3)}`);
  }
}
const st = R.filter(r => r.stress); if (st.length) console.log('\n### Stress (tau² = 0.25, k = 8), coverage');
for (const r of st) console.log(r.risk.join('-') + ': ' + Object.keys(r.cover).map(m => `${m} ${f(cov(r, m), 3)}`).join(', '));
console.log(`\nredrawn data sets without any event: ${R.reduce((s, r) => s + r.redrawn, 0)}`);
