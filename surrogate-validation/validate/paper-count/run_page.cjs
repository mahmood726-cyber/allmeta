'use strict';
// node run_page.cjs <corpus.json> <out.json> [engine.js]   Reads only: feeds each configuration to analyze(), stores the result.
const fs = require('node:fs'), path = require('node:path');
const [corpus, out, engine] = process.argv.slice(2);
const S = require(path.resolve(engine || path.join(__dirname, '../../../shared/surrogate-v1.js')));
const cfgs = JSON.parse(fs.readFileSync(corpus, 'utf8')), res = {};
for (const c of cfgs) {
  const pairs = c.s.map((s, i) => ({ label: 'T' + (i + 1), s, f: c.f[i], seF: c.se[i] }));
  const r = S.analyze({ pairs });
  res[c.id] = r.ok ? { ok: true, k: r.k, slope: r.slope, intercept: r.intercept, r2_naive: r.r2_naive, pearson: r.pearson, Q: r.Q, df: r.df, i2: r.i2,
    r2_adj: r.r2_adj, adj_degenerate: r.adj_degenerate, ste: r.ste, loo: r.loo.map(l => l.r2), loo_min: r.loo_min, loo_max: r.loo_max } : { ok: false, error: r.error };
}
fs.writeFileSync(out, JSON.stringify(res));
console.log('page output for', Object.keys(res).length, 'configurations');
