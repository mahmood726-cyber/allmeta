// Drives the real bucher/index.html: imports each case through __almBucherLoad (the CSV/network import path, which runs
// AlmBucherCore.compute and then the page's run()), then reads the page's own last results.
const { withPage } = require('../lib/pw.cjs');
const cases = require('./cases.json');
(async () => {
  const out = await withPage('bucher/index.html', async (page) => {
    const res = {};
    for (const c of cases) {
      const rows = c.rows.map((r, i) => ({ study: 's' + (i + 1), treat1: r[2], treat2: r[3], TE: r[0], seTE: r[1] }));
      res[c.name] = await page.evaluate(({ rows, c }) => {
        document.getElementById('treatA').value = c.A; document.getElementById('treatB').value = c.B; document.getElementById('treatC').value = c.C;
        document.getElementById('scale').value = 'raw';
        const ok = window.__almBucherLoad(rows, { scale: 'raw' });
        const r = window._almLastBucher();
        if (!ok || !r) return { refused: true };
        return { dAC: r.dAC, seAC: r.seAC, dBC: r.dBC, seBC: r.seBC, mu: r.d_indirect_AB, se: r.se_indirect_AB,
                 lo: r.lo_AB, hi: r.hi_AB, p: r.p_AB };
      }, { rows, c });
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(2); });
