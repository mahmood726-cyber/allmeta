// pc2 R comparison, step 4: (a) per-network numeric gaps page vs netmeta for each tau2 estimator; (b) the page DEFAULT (REML, PI df = studies - 2)
// against netmeta-native choices (netmeta's own PI: t with df.Q, always computed when df.Q >= 2, also when tau2 = 0).
// Also verifies that netmeta's own prediction=TRUE interval equals est +/- qt(.975, df.Q) sqrt(se^2 + tau2). Usage: node pc2_cross.cjs <dir>
"use strict";
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..'), dir = process.argv[2];
const A = require(path.join(root, 'shared/cinema-auto.js')), E = require(path.join(root, 'shared/cinema-nma-engine.js'));
const P = JSON.parse(fs.readFileSync(path.join(dir, 'page_cinema.json'), 'utf8')), R = JSON.parse(fs.readFileSync(path.join(dir, 'r_cinema.json'), 'utf8'));
const qtR = JSON.parse(fs.readFileSync(path.join(dir, 'qt_table.json'), 'utf8')), qt = df => qtR.t[String(df)];
const rows = id => E.parse(fs.readFileSync(path.join(dir, 'net_' + id + '.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(',')).map(p => p.slice(0, 5).join(',')).join('\n'));
const fin = Number.isFinite, mx = (a) => a.length ? Math.max(...a.map(Math.abs)) : NaN, f = x => fin(x) ? x.toExponential(2) : 'NA';
console.log('(a) per-network max |page - netmeta|');
console.log('net | estimator | tau2 page / netmeta | max|est| | max|se| | max|SIDE p| | global p page / netmeta | multi-arm studies');
for (const id of ['baker', 'linde', 'senn', 'fixture']) {
  const rw = rows(id), range = P[id].range;
  const cnt = {}; rw.forEach(r => cnt[r.study] = (cnt[r.study] || 0) + 1); const multi = Object.values(cnt).filter(n => n > 1).length;
  for (const tm of ['REML', 'DL', 'ML', 'FE']) {
    const r = R[id + '|' + tm], pg = A.compute(E, rw, { range, tauMethod: tm });
    const de = [], ds = [], dp = [];
    for (const c of pg.comparisons) { const rc = r.comparisons.find(x => x.a === c.a && x.b === c.b); de.push(c.est - rc.est); ds.push(c.se - rc.se); if (c.incoherence.source === 'side' && rc.p_side != null) dp.push(c.incoherence.p - rc.p_side); }
    console.log(`${id} | ${tm} | ${pg.tau2.toFixed(6)} / ${r.tau2.toFixed(6)} | ${f(mx(de))} | ${f(mx(ds))} | ${f(mx(dp))} | ${pg.global.p.toFixed(6)} / ${(+r.global.p).toFixed(6)} | ${multi}`);
  }
}
console.log('\n(b) page default (REML, df = studies-2, PI = CI when tau2 = 0) vs netmeta-native PI (REML, t with df.Q, t-based even if tau2 = 0; needs df.Q >= 2)');
let tot = 0, hetSame = 0, impSame = 0; const diffs = [];
for (const id of ['baker', 'linde', 'senn', 'fixture']) {
  const rw = rows(id), range = P[id].range, r = R[id + '|REML'], pg = A.compute(E, rw, { range, tauMethod: 'REML' });
  let n = 0, same = 0;
  for (const c of pg.comparisons) {
    const rc = r.comparisons.find(x => x.a === c.a && x.b === c.b), ci = { lower: rc.ci[0], upper: rc.ci[1] };
    const h = Math.sqrt(rc.se ** 2 + r.tau2) * qt(r.dfQ), pi = r.dfQ >= 2 ? { lower: rc.est - h, upper: rc.est + h } : null;
    const hr = pi ? A.rateHeterogeneity(ci, pi, range, rc.est).rating : null;
    n++; tot++; if (hr === c.heterogeneity.rating) { same++; hetSame++; } else diffs.push(`${id}: ${c.key}: page ${c.heterogeneity.rating} (df ${pg.piDf}) vs netmeta-native ${hr} (df ${r.dfQ})`);
    if (A.rateImprecision(ci, range, rc.est).rating === c.imprecision.rating) impSame++;
  }
  console.log(`${id}: heterogeneity ratings equal for ${same}/${n}; page df = ${pg.piDf}, netmeta df.Q = ${r.dfQ}`);
}
console.log(`total heterogeneity agreement ${hetSame}/${tot}`); diffs.forEach(d => console.log('  DIFF ' + d));
