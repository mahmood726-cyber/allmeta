'use strict';
/* Page engine against results/r-fits.csv, leave-one-out on published data.   node compare.cjs */
const fs = require('node:fs'), path = require('node:path'), P = require('../../rare-events-glmm/leave-one-out.js');
const csv = f => fs.readFileSync(path.join(__dirname, 'results', f), 'utf8').trim().split(/\r?\n/).filter(l => !l.startsWith('#')).slice(1).map(l => l.split(','));
const sets = {}; for (const [n, i, a, n1, c, n2] of csv('data.csv')) (sets[n] = sets[n] || []).push({ label: i, events_T: +a, n_T: +n1, events_C: +c, n_C: +n2 });
const R = {}; for (const [n, m, i, b, se, t2, sec, msg] of csv('r-fits.csv')) (R[n + ' ' + m] = R[n + ' ' + m] || {})[i] = { b: b === 'NA' ? null : +b, se: +se, t2: +t2, sec: +sec, msg: (msg || '').trim() };
console.log(fs.readFileSync(path.join(__dirname, 'results', 'r-fits.csv'), 'utf8').split('\n')[0]);
console.log('| data | studies | model | both fit | largest difference: log OR | SE | tau² | above 1e-3 | no fit in R | no fit here | R warnings | time in R, s | time here, s | studies whose removal changes the conclusion: here | in R |\n|' + '---|'.repeat(15));
const list = [];
for (const key of Object.keys(R)) {
  const [n, m] = key.split(' '), rows = sets[n], r = R[key], t0 = process.hrtime.bigint(), x = P.run(m, rows), t = Number(process.hrtime.bigint() - t0) / 1e9;
  const page = [{ ok: true, theta: x.full.theta, se: x.full.se_theta, tau2: x.full.tau2 }].concat(x.rows), z = 1.959963984540054, sig = (b, s) => (b - z * s > 0 ? 1 : b + z * s < 0 ? -1 : 0);
  let both = 0, bad = 0, nr = 0, np = 0, w = 0, sec = 0; const mx = [0, 0, 0], fl = [];
  page.forEach((p, i) => { const q = r[i]; if (!q) return; sec += q.sec; if (q.msg) w++; if (q.b === null) nr++; if (!p.ok) np++; if (q.b === null || !p.ok) { list.push(`${key} without ${i}: R ${q.b === null ? q.msg : 'fits'}; page ${p.ok ? 'fits' : p.error}`); return; }
    both++; const d = [Math.abs(p.theta - q.b), Math.abs(p.se - q.se), Math.abs(p.tau2 - q.t2)]; d.forEach((v, j) => { mx[j] = Math.max(mx[j], v); });
    if (d[0] > 1e-3 || d[1] > 1e-3) { bad++; list.push(`${key} without ${i}: page ${p.theta.toFixed(5)} (${p.se.toFixed(5)}) tau² ${p.tau2.toFixed(5)}; R ${q.b.toFixed(5)} (${q.se.toFixed(5)}) tau² ${q.t2.toFixed(5)}`); }
    if (i && r[0].b !== null && sig(q.b, q.se) !== sig(r[0].b, r[0].se)) fl.push(i); });
  console.log(`| ${n} | ${rows.length} | ${m} | ${both} / ${Object.keys(r).length} | ${mx[0].toExponential(1)} | ${mx[1].toExponential(1)} | ${mx[2].toExponential(1)} | ${bad} | ${nr} | ${np} | ${w} | ${sec.toFixed(0)} | ${t.toFixed(1)} | ${x.rows.filter(q => q.flips).map(q => q.label).join(' ') || 'none'} | ${fl.join(' ') || 'none'} |`);
}
console.log('\n' + (list.length ? list.join('\n') : 'No difference above 1e-3 and no failed fit.'));
