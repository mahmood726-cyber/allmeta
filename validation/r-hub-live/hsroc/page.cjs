// Drives hsroc/index.html: fill the data box, let the page's render() run, read window.__almResults() (bivariate ML for k >= 4).
const { withPage } = require('../lib/pw.cjs');
const cases = require('./cases.json');
(async () => {
  const out = await withPage('hsroc/index.html', async (page) => {
    const res = {};
    for (const c of cases) {
      res[c.name] = await page.evaluate((c) => {
        const ta = document.getElementById('f-data');
        ta.value = c.rows.map(r => r.join(', ')).join('\n');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const r = window.__almResults();
        return { k: r.k, model: r.model, mu_se: r.mu_se, mu_fpr: r.mu_fpr, tau_se2: r.tau_se2, tau_fpr2: r.tau_fpr2, rho: r.rho, pool_se: r.pool_se, pool_sp: r.pool_sp };
      }, c);
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
