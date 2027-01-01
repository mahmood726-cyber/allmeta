// Drives nma-global-inconsistency/index.html: the text box ("t1, t2, TE, SE, design"), its run(), then window._almLastNgi():
// consistency Q, full design-by-treatment Q, their difference and p, and the effects against the first treatment.
const { withPage } = require('../lib/pw.cjs');
const nets = require('./cases.json');
(async () => {
  const out = await withPage('nma-global-inconsistency/index.html', async (page) => {
    const res = {};
    for (const n of nets) {
      res[n.name] = await page.evaluate((n) => {
        window.__almNgiLoad(n.rows.map(r => r.join(', ')).join('\n'));
        const r = window._almLastNgi();
        if (!r) return { refused: true };
        const o = { Q_cons: r.cons.Q, df_cons: r.cons.df, Q_full: r.full.Q, df_full: r.full.df, dQ: r.dQ, dDf: r.dDf, p: r.p };
        for (const [k, v] of Object.entries(r.estimates)) if (k !== r.trts[0]) o['est_' + k] = v;
        return o;
      }, n);
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
