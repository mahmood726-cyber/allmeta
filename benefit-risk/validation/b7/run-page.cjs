// Drives AlmBenefitRisk.analyze over the pre-declared configurations. Usage: node run-page.cjs <out.json>
const fs = require('node:fs'), path = require('node:path');
const P = JSON.parse(fs.readFileSync(path.join(__dirname, 'prereg.json'), 'utf8'));
const BR = require('../../../shared/benefit-risk-v1.js');
const mb = BR._mulberry32;
const r = mb(P.seed), cfgs = [];
for (let i = 1; i <= P.configurations; i++) {
  const K = 2 + Math.floor(r() * 4), C = 2 + Math.floor(r() * 4);
  const criteria = [], treatments = [];
  for (let c = 0; c < C; c++) {
    const cr = { id: 'c' + (c + 1), type: r() < 0.5 ? 'benefit' : 'harm', weight: Math.round(r() * 1000) / 1000 };
    cr._scale = 1 + 20 * r(); cr._loc = 10 * r();
    criteria.push(cr);
  }
  for (let k = 0; k < K; k++) { const t = { id: 't' + (k + 1), name: 'T' + (k + 1), perf: {} };
    criteria.forEach(cr => { const mean = Math.round((cr._loc + cr._scale * (r() - 0.5)) * 1000) / 1000;
      t.perf[cr.id] = r() < 0.75 ? { mean, se: Math.round(cr._scale * (0.02 + 0.3 * r()) * 1000) / 1000 } : { mean }; });
    treatments.push(t); }
  const out = criteria.map(cr => { const o = { id: cr.id, type: cr.type, weight: cr.weight };
    if (r() < 0.3) { const vals = treatments.map(t => t.perf[cr.id].mean), lo = Math.min(...vals) - cr._scale, hi = Math.max(...vals) + cr._scale;
      o.worst = cr.type === 'harm' ? hi : lo; o.best = cr.type === 'harm' ? lo : hi; } return o; });
  const input = { criteria: out, treatments, iterations: P.iterations, seed: i };
  const c = { id: 'br-' + i, input };
  try { const a = BR.analyze(JSON.parse(JSON.stringify(input))); if (!a.ok) c.error = a.error; else c.page = a; } catch (e) { c.error = String(e.message); }
  cfgs.push(c);
}
fs.writeFileSync(process.argv[2], JSON.stringify({ configs: cfgs }));
console.log('configs', cfgs.length, 'page errors', cfgs.filter(c => c.error).length);
