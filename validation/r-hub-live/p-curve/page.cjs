// Drives p-curve/index.html: p-values into #src, family into #test/#df, press Analyze, read the page's own results object.
const { withPage } = require('../lib/pw.cjs');
const cases = require('./cases.json');
(async () => {
  const out = await withPage('p-curve/index.html', async (page) => {
    const res = {};
    for (const c of cases) {
      res[c.name] = await page.evaluate((c) => {
        document.getElementById('src').value = c.p.join('\n');
        document.getElementById('test').value = c.test;
        if (c.df !== '') document.getElementById('df').value = c.df;
        document.getElementById('btn-run').click();
        const r = window.__almResults();
        const o = {}; for (const k of ['k', 'k_half', 'fisher_chisq', 'fisher_p', 'skew_full_z', 'skew_full_p', 'skew_half_z', 'skew_half_p', 'ncp33',
          'flat_full_z', 'flat_full_p', 'flat_half_z', 'flat_half_p', 'pu_est', 'pu_ci_lb', 'pu_ci_ub', 'pu_L0', 'pu_pval0'])
          o[k] = typeof r[k] === 'number' && isFinite(r[k]) ? r[k] : null;
        return o;
      }, c);
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
