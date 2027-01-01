'use strict';
// The hub pages' engines on the same datasets: shared/copas-core.js (copas/ page, default start = DL random effects) and
// shared/selmodel.js (pubbias-tests selection-model panel, one step at one-sided p = 0.025). Usage: hub_engine.cjs in.json out.json
const fs = require('fs'), path = require('path');
const shared = path.resolve(__dirname, '..', '..', 'shared');
globalThis.AlmMaCore = require(path.join(shared, 'ma-core.js'));
const copasCore = require(path.join(shared, 'copas-core.js'));
require(path.join(shared, 'selmodel.js'));
const sel = globalThis.AlmSelModel;
const inp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = {};
for (const d of inp.datasets) {
  const o = {};
  try { const r = copasCore.copas({ TE: d.yi, seTE: d.vi.map(Math.sqrt) }); o.copas = r.refused ? { error: r.refused } : { TE_adjust: r.TE_adjust, seTE_adjust: r.seTE_adjust, TE_random: r.TE_random }; } catch (e) { o.copas = { error: String(e.message || e) }; }
  try { const r = sel.fit(d.yi, d.vi, { steps: [0.025] }); o.selmodel = { mu: r.mu, tau2: r.tau2, delta2: r.delta[1], se: r.se }; } catch (e) { o.selmodel = { error: String(e.message || e) }; }
  out[d.id] = o;
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
