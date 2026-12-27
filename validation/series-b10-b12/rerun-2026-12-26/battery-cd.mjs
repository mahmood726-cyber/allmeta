function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
function rows(seed, kr, ko, het = 0.05) { const r = rng(seed), out = []; for (let i = 0; i < kr; i++) out.push({ yi: -0.3 + (r() - 0.5) * 2 * het ** 0.5 * 2, vi: 0.01 + r() * 0.05, design: 'rct' }); for (let i = 0; i < ko; i++) out.push({ yi: -0.1 + (r() - 0.5) * 0.5, vi: 0.005 + r() * 0.03, design: 'obs' }); return out; }
export function run(E) {
  const o = [];
  for (let seed = 1; seed <= 120; seed++) { const rs = rows(seed, seed % 6, seed % 9, seed % 3 ? 0.05 : 0.0001); for (const a of [undefined, 0, 0.3, 0.5, 1, 1.5, NaN]) o.push(E.fitAll(rs, { alpha: a, biasPrior: { mean: 0.05, sd: seed % 4 ? 0.2 : 0 } })); o.push(E.fit_designBiasPrior(rs, { mean: 0, sd: 0.1, sigma2: 0.02 })); }
  for (const sc of [1e-8, 1, 1e8, 1e14]) { const rs = rows(5, 4, 4).map(r => ({ ...r, yi: r.yi * Math.sqrt(sc), vi: r.vi * sc })); o.push(E.fitAll(rs, { alpha: 0.4 })); }
  o.push(E.fitAll([], {})); o.push(E.fitAll(rows(1, 1, 0), {})); o.push(E.fitAll(rows(1, 0, 3), { alpha: 0 })); o.push(E._tau2_DL([1, 2], [1, 1e-30])); o.push(E.fit_designBias(rows(2, 3, 1)));
  o.push(E.fit_designBiasPrior(rows(2, 3, 2).map(r => r.design === 'obs' ? { ...r, vi: 0 } : r), { mean: 0, sd: 0 }));
  return o;
}
