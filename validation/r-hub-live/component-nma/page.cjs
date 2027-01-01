// Drives component-nma/index.html: the text box (`treat | treat | TE | SE`, components joined by +), the page's run(), then its own
// result object window._almLastCnma() (additive components model, random effects, generalised DL tau2).
const { withPage } = require('../lib/pw.cjs');
const nets = require('./cases.json');
(async () => {
  const out = await withPage('component-nma/index.html', async (page) => {
    const res = {};
    for (const n of nets) {
      res[n.name] = await page.evaluate((n) => {
        window.__almCnmaLoad(n.rows.map(r => r.join(' | ')).join('\n'));
        const sel = document.getElementById('inactive'); if (sel) { sel.value = 'control'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        const r = window._almLastCnma();
        if (!r) return { refused: true };
        const o = { Q: r.Q, df: r.df, tau2: r.tau2, I2: r.I2, Q_standard: r.Q_standard, df_Q_standard: r.df_Q_standard, Q_diff: r.Q_diff, df_Q_diff: r.df_Q_diff };
        for (const [k, v] of Object.entries(r.components)) { o['est_' + k] = v.est; o['se_' + k] = v.se; }
        return o;
      }, n);
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
