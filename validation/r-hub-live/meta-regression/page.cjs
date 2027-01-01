// Drives meta-regression/index.html: __almLoad(rows) (label, estimate, SE, moderator) -> the page's render(); __almResults() is its export.
const { withPage } = require('../lib/pw.cjs');
const cases = require('./cases.json');
(async () => {
  const out = await withPage('meta-regression/index.html', async (page) => {
    const res = {};
    for (const c of cases) {
      res[c.name] = await page.evaluate((c) => {
        window.__almLoad(c.yi.map((y, i) => ({ study: 'S' + (i + 1), yi: y, vi: c.vi[i], x: c.x[i] })));
        const r = window.__almResults();
        const keys = ['k', 'intercept', 'intercept_se', 'intercept_ci_lb', 'intercept_ci_ub', 'slope', 'slope_se', 'slope_ci_lb', 'slope_ci_ub',
          'slope_t', 'slope_p', 'pred', 'pi_lb', 'pi_ub', 'tau2_pm', 'R2_tau2', 'QE', 'QE_df', 'QE_p'];
        const o = {}; for (const k of keys) o[k] = r[k] === undefined || (typeof r[k] === 'number' && !isFinite(r[k])) ? null : r[k];
        return o;
      }, c);
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
