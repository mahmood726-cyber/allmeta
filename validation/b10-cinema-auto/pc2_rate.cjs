// pc2 R comparison, step 3: compare the page (shared/cinema-auto.js on the nma-inconsistency engine) with the netmeta numbers
// written by pc2_netmeta.R: numbers, then the three domain ratings (the page's own rating rules applied to netmeta's numbers).
// Usage: node pc2_rate.cjs <dir>
"use strict";
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..'), dir = process.argv[2];
const A = require(path.join(root, 'shared/cinema-auto.js')), E = require(path.join(root, 'shared/cinema-nma-engine.js'));
const P = JSON.parse(fs.readFileSync(path.join(dir, 'page_cinema.json'), 'utf8')), R = JSON.parse(fs.readFileSync(path.join(dir, 'r_cinema.json'), 'utf8'));
const qtR = JSON.parse(fs.readFileSync(path.join(dir, 'qt_table.json'), 'utf8'));   // R's qt(0.975, df), df = 1..200 and Inf
const qt = df => df >= 1e8 ? qtR.inf : qtR.t[String(Math.round(df))];
const fin = Number.isFinite, nz = x => x == null ? NaN : x;
const rows = id => E.parse(fs.readFileSync(path.join(dir, 'net_' + id + '.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map(l => { const p = l.split(','); return [p[0], p[1], p[2], p[3], p[4]].join(','); }).join('\n'));
const out = [], lines = [];
const agg = {};   // config -> {imp, het, inc, n, mism:[]}
const num = {};   // max abs numeric diffs
const bump = (o, k, v) => { if (fin(v) && !(Math.abs(v) <= (o[k] || 0))) o[k] = Math.abs(v); };
for (const id of ['baker', 'linde', 'senn', 'fixture']) {
  const rw = rows(id), range = P[id].range;
  for (const tm of ['REML', 'DL', 'PM', 'ML', 'FE']) {
    const r = R[id + '|' + tm]; if (!r) continue;
    const dfq = r.dfQ, k = r.nStudies;
    for (const [dfName, piDf, rdf] of [['studies-2 (page default)', k - 2, k - 2], ['netmeta df.Q', dfq, dfq], ['z (df=Inf)', 1e9, Infinity]]) {
      const pg = A.compute(E, rw, { range, tauMethod: tm, piDf });
      const cfg = tm + ' | PI df = ' + dfName; agg[cfg] = agg[cfg] || { imp: 0, het: 0, inc: 0, n: 0, mism: [], hetNA: 0 };
      const nm = num[cfg] = num[cfg] || {};
      bump(nm, 'tau2', pg.tau2 - r.tau2); bump(nm, 'globalP', nz(pg.global.p) - nz(r.global.p));
      const tq = qt(rdf);
      for (const c of pg.comparisons) {
        const rc = r.comparisons.find(x => x.a === c.a && x.b === c.b); if (!rc) { agg[cfg].mism.push('missing in R: ' + c.key); continue; }
        bump(nm, 'est', c.est - rc.est); bump(nm, 'se', c.se - rc.se); bump(nm, 'ciLo', c.ci.lower - rc.ci[0]); bump(nm, 'ciHi', c.ci.upper - rc.ci[1]);
        // R-side PI with the same convention as the page (tau2 = 0 -> PI = CI; df < 1 or no tau2 -> null)
        let pi = null;
        if (r.tau2 > 0) { if (rdf >= 1) { const h = tq * Math.sqrt(rc.se ** 2 + r.tau2); pi = { lower: rc.est - h, upper: rc.est + h }; } } else pi = { lower: rc.ci[0], upper: rc.ci[1] };
        if (c.pi && pi) { bump(nm, 'piLo', c.pi.lower - pi.lower); bump(nm, 'piHi', c.pi.upper - pi.upper); }
        else if (!!c.pi !== !!pi) agg[cfg].mism.push('PI availability ' + c.key);
        const ci = { lower: rc.ci[0], upper: rc.ci[1] };
        const imp = A.rateImprecision(ci, range, rc.est).rating;
        const het = pi ? A.rateHeterogeneity(ci, pi, range, rc.est).rating : null;
        let inc;
        if (rc.direct && rc.indirect && fin(rc.p_side)) inc = A.rateIncoherence(rc.p_side, 'side', null, { direct: { lower: rc.direct.lower, upper: rc.direct.upper }, indirect: { lower: rc.indirect.lower, upper: rc.indirect.upper }, range }).rating;
        else inc = A.rateIncoherence(nz(r.global.p), 'global', null).rating;
        if (c.incoherence.source === 'side' && rc.direct) { bump(nm, 'sideP', c.incoherence.p - rc.p_side); }
        const a = agg[cfg]; a.n++;
        if (imp === c.imprecision.rating) a.imp++; else a.mism.push(`imp ${c.key}: page ${c.imprecision.rating} vs R ${imp}`);
        if (het === c.heterogeneity.rating) a.het++; else a.mism.push(`het ${c.key}: page ${c.heterogeneity.rating} vs R ${het}`);
        if (inc === c.incoherence.rating) a.inc++; else a.mism.push(`inc ${c.key}: page ${c.incoherence.rating} (${c.incoherence.source}) vs R ${inc} (p ${rc.p_side != null ? (+rc.p_side).toFixed(4) : 'glob'})`);
      }
    }
  }
}
const res = { agreement: {}, numeric: num };
for (const [cfg, a] of Object.entries(agg)) res.agreement[cfg] = { comparisons: a.n, imprecision: a.imp, heterogeneity: a.het, incoherence: a.inc, disagreements: a.mism };
fs.writeFileSync(path.join(dir, 'cinema_compare.json'), JSON.stringify(res, null, 1));
for (const [cfg, a] of Object.entries(res.agreement)) console.log(cfg.padEnd(48), 'n=' + a.comparisons, 'imp ' + a.imprecision, 'het ' + a.heterogeneity, 'inc ' + a.incoherence, 'disagreements ' + a.disagreements.length);
