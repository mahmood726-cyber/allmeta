'use strict';
const fs = require('fs'), path = require('path');
const core = require(path.join(__dirname, '../../shared/ma-core.js'));
const inp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = {};
for (const d of inp.datasets) for (const m of inp.methods) for (const knha of [false, true]) {
  const key = d.id + '|' + m + '|' + (knha ? 'knha' : 'z');
  try { const r = core.pool(d.yi, d.vi, { method: m, knha }); out[key] = { tau2: r.tau2, mu: r.mu, se: r.se, ciLo: r.ciLo, ciHi: r.ciHi, Q: r.Q }; }
  catch (e) { out[key] = null; }
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
