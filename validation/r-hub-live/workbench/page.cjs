// Drives workbench/index.html's window.__almWorkbench(studies) (the page's poolAll: PM tau2, IV pool, Q, I2 forms, Q-profile CIs, PI).
const { withPage } = require('../lib/pw.cjs');
const C = require('./cases.json');
(async () => {
  const out = await withPage('workbench/index.html', async (page) => {
    const res = {};
    for (const d of C) {
      const r = await page.evaluate((d) => window.__almWorkbench(d.est.map((e, i) => ({ est: e, se: d.se[i] }))), d);
      const o = {}; for (const k of ['mu', 'se', 'lo', 'hi', 'tau2', 'Q', 'I2', 'I2tau', 'I2Lo', 'I2Hi', 'tau2Lo', 'tau2Hi', 'piLo', 'piHi']) o[k] = r[k] === undefined ? null : r[k];
      res[d.name] = o;
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
