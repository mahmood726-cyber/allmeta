'use strict';
// Synthetic, seeded dose-response networks (no study data). Used by run_page.cjs.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
const shapes = {
  emax: (d, p) => p.emax * d / (p.ed50 + d),
  hill: (d, p) => d === 0 ? 0 : p.emax * Math.pow(d, p.hill) / (Math.pow(p.ed50, p.hill) + Math.pow(d, p.hill)),
  loglin: (d, p) => p.slope * Math.log1p(d / (p.shift || 1)),
  quad: (d, p) => p.b1 * d + p.b2 * d * d
};
// spec: {seed, shape, agents:{A:{params}}, studies:[{agents:[names], doses:{A:[..]}}], se, sdStudy, covariate}
function build(spec) {
  const r = rng(spec.seed); const rows = [['study', 'treatment', 'dose', 'effect', 'se'].concat(spec.covariate ? ['covariate'] : [])];
  let k = 0;
  for (const st of spec.studies) {
    k += 1; const id = 'S' + String(k).padStart(2, '0'); const mu = (spec.sdStudy || 0.3) * normal(r); const seStudy = spec.se * (0.8 + 0.4 * r());
    const arms = [['Placebo', 0]];
    for (const a of st.agents) for (const d of st.doses[a]) arms.push([a, d]);
    for (const [a, d] of arms) {
      const se = spec.seConst ? seStudy : spec.se * (0.8 + 0.4 * r());
      const f = a === 'Placebo' ? 0 : shapes[spec.shape](d, spec.agents[a]);
      const cov = spec.covariate ? 0.5 * normal(r) : null;
      const y = mu + f + (spec.covariate ? spec.covariate * cov : 0) + se * normal(r);
      rows.push([id, a, d, y.toFixed(5), se.toFixed(5)].concat(spec.covariate ? [cov.toFixed(4)] : []));
    }
  }
  return rows.map(x => x.join(',')).join('\n');
}
// A, B, C networks: each agent in 4 two-arm studies (dose sets differ) plus three placebo-controlled multi-arm studies
function network(seed, shape, agents, se, extra = {}) {
  const ds = { A: [[1, 3, 10], [2, 6, 20], [1, 5, 15], [3, 10, 30]], B: [[2, 8, 30], [1, 4, 16], [2, 6, 24], [4, 12, 40]], C: [[5, 20, 60], [10, 40], [5, 15, 45], [8, 24, 80]] };
  const studies = [];
  for (const a of Object.keys(agents)) for (const d of ds[a]) studies.push({ agents: [a], doses: { [a]: d } });
  const names = Object.keys(agents);
  if (names.length >= 2) {
    studies.push({ agents: [names[0], names[1]], doses: { [names[0]]: [5], [names[1]]: [10] } });
    studies.push({ agents: [names[0], names[1]], doses: { [names[0]]: [10], [names[1]]: [20] } });
  }
  if (names.length >= 3) studies.push({ agents: [names[1], names[2]], doses: { [names[1]]: [8], [names[2]]: [20] } });
  return build({ seed, shape, agents, studies, se, ...extra });
}
module.exports = { rng, normal, build, network };
