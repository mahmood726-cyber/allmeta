'use strict';
const fs = require('fs'), path = require('path');
globalThis.AlmMaCore = require(path.join(__dirname, '../../shared/ma-core.js'));
globalThis.AlmHetCI = require(path.join(__dirname, '../../shared/heterogeneity-ci.js'));
globalThis.AlmForestPooling = require(path.join(__dirname, '../../forest-plot/pooling-options.js'));
const V = require(path.join(__dirname, '../../forest-plot/viz-forests.js'));
const inp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = {};
for (const d of inp.datasets) for (const m of inp.methods) {
  const key = d.id + '|' + m;
  try {
    const st = d.yi.map((y, i) => ({ label: 'S' + (i + 1), est: y, se: Math.sqrt(d.vi[i]) }));
    const b = V.build(st, { type: 'thick', method: m });
    // density of the first study at its estimate + 1 se, and the pooled interval and the study weights
    const s0 = b.rows[0];
    out[key + '|w'] = { weight: b.rows.map(r => r.weight).reduce((a, x) => a + x * x, 0), lo: b.pooled.lo, hi: b.pooled.hi, est: b.pooled.est, dens: V.pdf(s0.est + s0.se, s0.est, s0.se) };
  } catch (e) { out[key + '|w'] = null; }
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
