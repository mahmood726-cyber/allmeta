// Drives bayesian-nma/index.html's window.__almBNMA(text, reference, direction): the contrast-level network fit (generalised DL tau2,
// effects against the reference, exact normal-approximation SUCRA = P-score).
const { withPage } = require('../lib/pw.cjs');
const C = require('./cases.json');
(async () => {
  const out = await withPage('bayesian-nma/index.html', async (page) => {
    const res = {};
    for (const n of C.nets) for (const ref of C.refs) {
      const text = n.rows.map(r => r.join(', ')).join('\n');
      const r = await page.evaluate(([t, ref, dir]) => window.__almBNMA(t, ref, dir), [text, ref, C.direction]);
      const o = { tau2: r.tau2, I2: r.I2 };
      for (const t of r.trts) { if (t === ref) continue; o['est_' + t] = r.estimates[t].est; o['se_' + t] = r.estimates[t].se; }
      for (const t of r.trts) o['pscore_' + t] = r.sucra[t];
      res[n.name + '|ref' + ref] = o;
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
