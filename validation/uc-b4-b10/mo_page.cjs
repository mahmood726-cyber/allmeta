// multi-outcome-nma page engine (shared/multi-outcome-nma.js) on the B10 Linde response/remission rows, reference Hypericum
const fs = require('fs'), path = require('path');
const M = require(path.resolve(__dirname, '../../shared/multi-outcome-nma.js'));
const rows = fs.readFileSync(path.join(__dirname, 'linde2015_resp_remi.csv'), 'utf8').trim().split('\n').map(l => l.split(',').map(s => s.trim()));
const num = s => (s === 'NA' ? null : Number(s));
const by = new Map();
for (const [st, a, b, y1, s1, y2, s2] of rows) {
  if (!by.has(st)) by.set(st, { id: st, contrasts: [] });
  by.get(st).contrasts.push({ trtA: a, trtB: b, outcomes: [num(y1) === null ? null : { yi: num(y1), sei: num(s1) }, num(y2) === null ? null : { yi: num(y2), sei: num(s2) }] });
}
const trts = [...new Set(rows.flatMap(r => [r[1], r[2]]))].filter(t => t !== 'Hypericum').sort();
const treatments = ['Hypericum', ...trts];
const f = M.fit([...by.values()], treatments, { K: 2 });
if (!f.ok) throw new Error(f.error);
fs.writeFileSync(path.join(__dirname, 'mo_page.json'), JSON.stringify({ treatments, taus: f.taus, Sigma: f.Sigma_RE_outcomes, beta: f.beta, se: f.cov.map((r, i) => Math.sqrt(r[i])) }, null, 1));
console.log(treatments.join(','), f.taus.map(t => t * t), f.beta.length);
