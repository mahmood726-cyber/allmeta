// Drives gosh-metareg/index.html: __almMetareg(rows) (the page's single moderated fit) and the real Compute button (all subsets),
// read back through __almLastMetaregGosh().
const { withPage } = require('../lib/pw.cjs');
const C = require('./cases.json');
(async () => {
  const out = await withPage('gosh-metareg/index.html', async (page) => {
    const res = {};
    for (const d of C.data) {
      const rows = d.te.map((t, i) => ({ te: t, se: d.se[i], mod: d.mod[i], label: 'S' + (i + 1) }));
      const f = await page.evaluate((r) => window.__almMetareg(r), rows);
      res['fit|' + d.name] = f ? { b0: f.b0, b1: f.b1, seB1: f.seB1, tau2: f.tau2, I2: f.I2 } : { refused: true };
      for (const mk of C.minK) {
        const r = await page.evaluate(async ({ rows, mk }) => {
          document.getElementById('src').value = rows.map(r => [r.te, r.se, r.mod, r.label].join(', ')).join('\n');
          document.getElementById('min-k').value = String(mk);
          document.getElementById('btn-run').click();
          for (let i = 0; i < 600; i++) { await new Promise(r => setTimeout(r, 100)); const o = window.__almLastMetaregGosh(); if (o && !document.getElementById('btn-run').disabled) return o; }
          return null;
        }, { rows, mk });
        res['gosh|' + d.name + '|minK' + mk] = r ? { n: r.n_subsets_fitted, median: r.slope_median, mean: r.slope_mean, sd: r.slope_sd, pos: r.prop_positive } : { refused: true };
      }
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
