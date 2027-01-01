// RIS: the page's own window.__almPowerMA (pure compute hook used by its Run button), through Chromium.
// mpower: powerma/metapower.js loaded in Node (the file the page script-tags).
const path = require('path');
const { withPage } = require('../lib/pw.cjs');
const C = require('./cases.json');
const MP = require(path.resolve(__dirname, '../../../powerma/metapower.js'));
(async () => {
  const out = {};
  const ris = await withPage('powerma/index.html', async (page) => {
    const res = {};
    for (const c of C.ris) {
      const { name, outcome, ...inp } = c;
      const r = await page.evaluate(([o, i]) => window.__almPowerMA(o, i), [outcome, inp]);
      res['ris|' + name] = { za: r.za, zb: r.zb, nPerArmRaw: r.nPerArmRaw, totalNRaw: r.totalNRaw, nPerArm: r.nPerArm, totalN: r.totalN, eventsTarget: r.eventsTarget };
    }
    return res;
  });
  Object.assign(out, ris);
  for (const c of C.mpower) {
    const o = { esType: c.es_type, studySize: c.study_size, k: c.k, i2: c.i2, p: c.p, testType: c.test_type };
    if (c.es_type === 'or') o.conTable = c.con_table; else o.effectSize = c.effect_size;
    try { const r = MP.mpower(o); out['mp|' + c.name] = { fixed: r.r.fixed, random: r.r.random, variance: r.r.variance, effect: r.r.effect }; }
    catch (e) { out['mp|' + c.name] = { refused: true }; }
  }
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(2); });
