// shared/copas-core.js (the engine copas/index.html calls) with the page's own metagen start values (AlmCopasOrbbound.pools),
// single L-BFGS-B start as metasens runs it (the page's optional second start is off).
const path = require('path');
const CC = require(path.resolve(__dirname, '../../../shared/copas-core.js'));
const OB = require(path.resolve(__dirname, '../../../copas/copas-orbbound.js'));
const out = {};
for (const c of require('./cases.json')) for (const mt of ['REML', 'DL']) {
  const sv = OB.pools(c.TE, c.seTE, mt);
  const fit = CC.copas({ TE: c.TE, seTE: c.seTE, TE_random: sv.TE_random, seTE_random: sv.seTE_random, tau: sv.tau, ngrid: 10, sign_rsb: 0.1, level_ma: 0.95 });
  const o = { TE_random: sv.TE_random, seTE_random: sv.seTE_random, tau: sv.tau };
  if (fit.refused) { o.refused = true; out[c.name + '|' + mt] = o; continue; }
  fit.gamma0.forEach((v, i) => { o['gamma0_' + i] = v; });
  fit.gamma1.forEach((v, i) => { o['gamma1_' + i] = v; });
  fit.TE_contour.forEach((v, i) => { o['contour_' + i] = v; });
  for (const v of ['pval_rsb', 'N_unpubl', 'publprob', 'TE_slope', 'seTE_slope', 'tau_slope', 'rho_slope'])
    (fit[v] || []).forEach((x, i) => { o[v + '_' + i] = Number.isFinite(x) ? x : null; });
  // metasens runs ONE L-BFGS-B start; the page also tries a second start and keeps the better likelihood. The page's emulation of
  // metasens' single start (fit.single_start) is what is compared with R; the page's own (better) p-values are printed for the record.
  if (fit.single_start && fit.single_start.available) fit.single_start.pval_rsb.forEach((x, i) => {
    if (Number.isFinite(x)) { if (Math.abs(x - fit.pval_rsb[i]) > 1e-9) console.error(c.name + '|' + mt + ' pval_rsb_' + i + ': page single-start ' + x + ' (= metasens emulation), page second-start-improved ' + fit.pval_rsb[i]); o['pval_rsb_' + i] = x; }
  });
  for (const k of ['TE_adjust', 'seTE_adjust', 'lower_adjust', 'upper_adjust', 'pval_adjust', 'tau_adjust', 'pval_rsb_adj', 'N_unpubl_adj'])
    o[k] = Number.isFinite(fit[k]) ? fit[k] : null;
  out[c.name + '|' + mt] = o;
}
process.stdout.write(JSON.stringify(out));
