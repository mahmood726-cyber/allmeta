// Drives mcid/index.html's own __almMcid() hook (the function the page's Run button uses) on a fixed input grid.
const { withPage } = require('../lib/pw.cjs');
const cases = require('./cases.json');
(async () => {
  const out = await withPage('mcid/index.html', async (page) => {
    await page.waitForFunction(() => typeof window.__almMcid === 'function', null, { timeout: 15000 });
    const res = {};
    for (const c of cases) {
      const { name, ...inp } = c;
      const r = await page.evaluate(i => window.__almMcid(i), inp);
      res[name] = { z975: r.z975, halfSD: r.halfSD, threeSD: r.threeSD, oneSEM: r.oneSEM, semBand95: r.semBand95, sdc: r.sdc, anchor: r.anchor, niMargin: r.niMargin };
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
