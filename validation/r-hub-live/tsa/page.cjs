// Drives tsa/index.html's own window.__almTsaCompute (the function the page's render uses for cumulative Z, RIS and boundaries).
const { withPage } = require('../lib/pw.cjs');
const C = require('./cases.json');
(async () => {
  const out = await withPage('tsa/index.html', async (page) => {
    const res = {};
    const run = (o) => page.evaluate((o) => window.__almTsaCompute(o), o);
    for (const model of ['FE', 'DL']) {
      const r = await run({ studies: C.studies, alpha: C.alpha, power: C.power, delta: C.delta, model, D: 1, tGrid: [] });
      const o = { za: r.za, zb: r.zb, ris: r.ris };
      if (r.D2 !== null && r.D2 !== undefined) o.D2 = r.D2;
      r.cumulative.forEach((c, i) => { o['info_' + i] = c.cumInfo; o['mu_' + i] = c.cumMu; o['se_' + i] = c.cumSE; o['z_' + i] = c.z;
        if (model === 'DL') { o['tau2_' + i] = c.tau2; o['D2_' + i] = c.D2; } });
      res['cum|' + model] = o;
    }
    { const r = await run({ studies: C.studies, alpha: C.alpha, power: C.power, delta: C.delta, model: 'FE', D: 1.43, tGrid: [] }); res['ris|FE_D1.43'] = { ris: r.ris }; }
    for (const [g, t] of Object.entries(C.grids)) for (const conv of ['total', 'per-side']) {
      let ob;
      try { ob = (await run({ studies: C.studies, alpha: C.alpha, power: C.power, delta: C.delta, model: 'FE', D: 1, tGrid: t, spendingConvention: conv })).ob; }
      catch (e) { res['bound|' + conv + '|' + g] = { refused: true }; continue; }
      const o = {}; ob.forEach((b, i) => { o['b_' + i] = b; });
      if (g === 'g6_over1') { console.error('NO R COUNTERPART (gsBound/ldBounds refuse t>1): page ' + conv + ' ' + g + ' = ' + JSON.stringify(o)); continue; }
      res['bound|' + conv + '|' + g] = o;
      res['bound|' + conv + '_ldbounds|' + g] = o;   // same page numbers, judged against ldbounds (t > 1 is refused by ldBounds)
    }
    return res;
  });
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
