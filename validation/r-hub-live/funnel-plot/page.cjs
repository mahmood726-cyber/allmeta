// Drives funnel-plot/index.html: __almLoad(rows) writes the page's data box and fires its render(); results come from the
// page's own accessors (FE pool, Egger regression, trim-and-fill (FE, L0), LFK index).
const { withPage } = require('../lib/pw.cjs');
const cases = require('./cases.json');
(async () => {
  const out = await withPage('funnel-plot/index.html', async (page) => {
    const res = {};
    for (const c of cases) {
      res[c.name] = await page.evaluate((c) => {
        window.__almLoad(c.yi.map((y, i) => ({ study: 'S' + (i + 1), yi: y, sei: c.sei[i] })));
        const r = window.__almResults(), tf = window._almLastTrimFill(), lfk = window._almLastLFK();
        const o = {};
        for (const k of ['fe_mu', 'fe_se', 'fe_ci_lb', 'fe_ci_ub', 'egger_intercept', 'egger_intercept_se', 'egger_t', 'egger_df', 'egger_p', 'egger_slope', 'egger_slope_se'])
          o[k] = r[k] === undefined ? null : r[k];
        if (tf) Object.assign(o, { tf_k0: tf.k0, tf_mu: tf.mu, tf_se: tf.se, tf_ci_lb: tf.ciLo, tf_ci_ub: tf.ciHi });
        else o.tf_none = true;
        o.lfk = lfk && lfk.lfk !== null ? lfk.lfk : null;
        o.regtest_p = r.egger_p;  // R side: metafor::regtest(model = 'lm')$pval
        return o;
      }, c);
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
