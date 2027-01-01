// Drives pet-peese/index.html: __almLoad(rows) fills the page's own input and runs it; __almResults() is the page's export.
const { withPage } = require('../lib/pw.cjs');
const cases = require('./cases.json');
(async () => {
  const out = await withPage('pet-peese/index.html', async (page) => {
    const res = {};
    for (const c of cases) for (const est of ['L0', 'R0', 'Q0']) {
      res[c.name + '|' + est] = await page.evaluate(({ c, est }) => {
        document.getElementById('tf-est').value = est; document.getElementById('alpha').value = '0.10';
        window.__almLoad(c.yi.map((y, i) => ({ yi: y, sei: c.sei[i] })));
        const r = window.__almResults();
        const keys = ['fe_mu', 'fe_se', 'fe_ci_lb', 'fe_ci_ub', 'fe_p', 'pet_b0', 'pet_se_b0', 'pet_b1', 'pet_p', 'peese_b0', 'peese_se_b0', 'peese_b1', 'peese_p',
          'pet_ci_lb', 'pet_ci_ub', 'peese_ci_lb', 'peese_ci_ub', 'pet_onesided_p', 'conditional_estimator', 'trimfill_k0', 'trimfill_mu', 'trimfill_se', 'trimfill_ci_lb', 'trimfill_ci_ub', 'trimfill_p'];
        const o = {}; for (const k of keys) o[k] = r[k] === undefined ? null : r[k];
        if (r.trimfill_not_computed) o.trimfill_refused = true;
        return o;
      }, { c, est });
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
