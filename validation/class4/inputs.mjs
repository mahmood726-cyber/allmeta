// Seeded synthetic inputs for the class-4 live R comparisons. No real or Cochrane data.
// usage: node inputs.mjs <panel> <out.json> [seed]
import { writeFileSync } from 'node:fs';
export function rng(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => { let x = 0, y = 0; while (x === 0) x = u(); y = u(); return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * y); };
  return { u, n, unif: (lo, hi) => lo + (hi - lo) * u(), pick: (a2) => a2[Math.floor(u() * a2.length)], int: (lo, hi) => lo + Math.floor(u() * (hi - lo + 1)) };
}
const R6 = (x) => x;

function pima(seed) {
  const r = rng(seed), ds = [];
  for (const k of [3, 4, 5, 8, 12, 20]) for (const tau of [0, 0.15, 0.5]) for (let rep = 0; rep < 2; rep++) {
    const se = Array.from({ length: k }, () => r.unif(0.05, 0.5)), th = 0.2 + 0.3 * r.n();
    ds.push({ id: `k${k}-t${tau}-${rep}`, y: se.map((s) => th + r.n() * Math.sqrt(tau * tau + s * s)), se });
  }
  // boundaries: equal se, equal y (tau2 = 0 and zero spread), k = 2, k = 3 very heterogeneous, tiny and large scales
  ds.push({ id: 'equal-se-6', y: [0.1, 0.5, -0.2, 0.3, 0.0, 0.4], se: Array(6).fill(0.2) });
  ds.push({ id: 'all-equal-y-5', y: Array(5).fill(0.25), se: [0.1, 0.2, 0.15, 0.3, 0.25] });
  ds.push({ id: 'k3-extreme', y: [-2, 0, 3], se: [0.1, 0.1, 0.1] });
  ds.push({ id: 'k3-homog', y: [0.10, 0.12, 0.09], se: [0.2, 0.25, 0.3] });
  ds.push({ id: 'k2', y: [0.3, 0.8], se: [0.2, 0.25] });
  ds.push({ id: 'k2-equal', y: [0.3, 0.3], se: [0.2, 0.25] });
  ds.push({ id: 'tiny-scale', y: [0.0011, 0.0035, 0.0002, 0.0028, 0.0019], se: [0.0005, 0.0008, 0.0004, 0.0009, 0.0006] });
  ds.push({ id: 'large-offset', y: [1e4 + 0.1, 1e4 + 0.5, 1e4 - 0.2, 1e4 + 0.3, 1e4 + 0.0], se: [0.2, 0.3, 0.25, 0.4, 0.3] });
  return { datasets: ds, alphas: [0.05, 0.1] };
}

function multilevel(seed) {
  const r = rng(seed), ds = [];
  const mk = (id, sizes, s2b, s2w, mu = 0.3) => {
    const rows = [];
    sizes.forEach((m, c) => { const u = Math.sqrt(s2b) * r.n(); for (let j = 0; j < m; j++) { const v = r.unif(0.01, 0.2); rows.push({ cluster: 'C' + (c + 1), y: mu + u + Math.sqrt(s2w) * r.n() + Math.sqrt(v) * r.n(), v }); } });
    ds.push({ id, rows });
  };
  let i = 0;
  for (const nC of [2, 3, 5, 10, 20]) for (const [s2b, s2w] of [[0, 0], [0.05, 0], [0, 0.1], [0.3, 0.05], [0.1, 0.2]]) {
    const sizes = Array.from({ length: nC }, () => r.int(1, 4));
    if (sizes.every((m) => m === 1)) sizes[0] = 2;
    mk(`nC${nC}-b${s2b}-w${s2w}-${i++}`, sizes, s2b, s2w);
  }
  mk('one-cluster', [4], 0.0, 0.1);
  mk('two-clusters-of-two', [2, 2], 0.2, 0.1);
  mk('all-singletons', [1, 1, 1, 1, 1, 1], 0.1, 0.1);   // variance split not identified
  mk('one-big-many-small', [8, 1, 1, 1, 1], 0.2, 0.2);
  return { datasets: ds, rhos: [0, 0.4, 0.8] };
}

function multiOutcome(seed) {
  const r = rng(seed), ds = [];
  const chol = (S) => { const K = S.length, L = Array.from({ length: K }, () => Array(K).fill(0)); for (let i = 0; i < K; i++) for (let j = 0; j <= i; j++) { let s = S[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 0)) : (L[j][j] > 0 ? s / L[j][j] : 0); } return L; };
  const mk = (id, K, k, taus, rb, rw, miss) => {
    const S = Array.from({ length: K }, (_, a) => Array.from({ length: K }, (_, b) => (a === b ? taus[a] * taus[a] : rb * taus[a] * taus[b])));
    const L = chol(S), rows = [];
    for (let s = 0; s < k; s++) {
      const z = Array.from({ length: K }, () => r.n()), u = L.map((row) => row.reduce((acc, v, j) => acc + v * z[j], 0));
      const se = Array.from({ length: K }, () => r.unif(0.08, 0.4));
      const e = Array.from({ length: K }, () => r.n());   // equicorrelated within-study errors
      const common = r.n(), err = se.map((sd, a) => sd * (Math.sqrt(rw) * common + Math.sqrt(1 - rw) * e[a]));
      const y = u.map((uu, a) => 0.1 * (a + 1) + uu + err[a]);
      rows.push({ y, se });
    }
    for (const [si, oi] of miss) { rows[si].y[oi] = null; rows[si].se[oi] = null; }
    ds.push({ id, K, rw, rows });
  };
  mk('K2-k6-rw0', 2, 6, [0.3, 0.2], 0.5, 0, []);
  mk('K2-k10-rw0.5', 2, 10, [0.25, 0.35], -0.4, 0.5, []);
  mk('K2-k4-rw0.3', 2, 4, [0.3, 0.3], 0.3, 0.3, []);
  mk('K2-k3-rw0', 2, 3, [0.2, 0.2], 0.2, 0, []);
  mk('K2-k8-missing', 2, 8, [0.3, 0.25], 0.5, 0.3, [[1, 0], [4, 1], [6, 1]]);
  mk('K2-k6-tau0', 2, 6, [0, 0], 0, 0.3, []);
  mk('K2-k7-tau1zero', 2, 7, [0, 0.3], 0, 0.3, []);
  mk('K3-k8-rw0', 3, 8, [0.3, 0.2, 0.25], 0.4, 0, []);
  mk('K3-k12-rw0.3-missing', 3, 12, [0.3, 0.25, 0.2], 0.3, 0.3, [[2, 2], [5, 0], [9, 1]]);
  mk('K3-k6-rw0.6', 3, 6, [0.2, 0.2, 0.2], 0.5, 0.6, []);
  mk('K4-k10-rw0.3', 4, 10, [0.25, 0.2, 0.3, 0.2], 0.3, 0.3, [[3, 3]]);
  mk('K3-k5-tau0', 3, 5, [0, 0, 0], 0, 0.3, []);
  return { datasets: ds };
}

function gosh(seed) {
  const r = rng(seed), ds = [];
  const mk = (id, k, tau, out) => {
    const se = Array.from({ length: k }, () => r.unif(0.08, 0.5)), y = se.map((s) => 0.3 + r.n() * Math.sqrt(tau * tau + s * s));
    if (out) y[0] += out;
    ds.push({ id, y, se });
  };
  mk('k3-tau0.3', 3, 0.3); mk('k4-tau0', 4, 0); mk('k5-tau0.4', 5, 0.4); mk('k6-tau0', 6, 0); mk('k7-tau0.2', 7, 0.2);
  mk('k8-outlier', 8, 0.1, 2.5); mk('k9-tau0.5', 9, 0.5); mk('k10-tau0.1', 10, 0.1);
  ds.push({ id: 'k5-all-equal-y', y: Array(5).fill(0.3), se: [0.1, 0.2, 0.3, 0.15, 0.25] });
  ds.push({ id: 'k4-equal-se', y: [0.1, 0.4, 0.2, 0.6], se: Array(4).fill(0.2) });
  ds.push({ id: 'k6-dominant', y: [0.2, 0.3, 0.25, 0.28, 0.9, 0.1], se: [0.001, 0.4, 0.5, 0.3, 0.6, 0.45] });
  return { datasets: ds, methods: ['REML', 'ML', 'PM', 'EB', 'HE', 'SJ', 'HS', 'HSk'] };
}

function rareEvents(seed) {
  const r = rng(seed), ds = [];
  const mk = (id, k, pC, lor, tau, nmin, nmax) => {
    const rows = [];
    for (let i = 0; i < k; i++) {
      const nT = r.int(nmin, nmax), nC = r.int(nmin, nmax), lc = Math.log(pC / (1 - pC)) + 0.4 * r.n(), lt = lc + lor + tau * r.n();
      const bin = (n, p) => { let x = 0; for (let j = 0; j < n; j++) if (r.u() < p) x++; return x; };
      rows.push({ eT: bin(nT, 1 / (1 + Math.exp(-lt))), nT, eC: bin(nC, 1 / (1 + Math.exp(-lc))), nC });
    }
    ds.push({ id, rows });
  };
  mk('k6-common', 6, 0.1, -0.5, 0.3, 80, 200); mk('k8-rare', 8, 0.02, -0.7, 0.2, 150, 400); mk('k10-rare-tau0', 10, 0.03, -0.4, 0.0, 100, 300);
  mk('k5-moderate', 5, 0.15, 0.3, 0.5, 60, 150); mk('k12-rare', 12, 0.015, -0.5, 0.3, 200, 500); mk('k7-het', 7, 0.08, -0.3, 0.8, 80, 200);
  // boundary designs (explicit)
  const fix = (id, t) => ds.push({ id, rows: t.map(([eT, nT, eC, nC]) => ({ eT, nT, eC, nC })) });
  fix('zero-cells', [[0, 250, 1, 248], [2, 500, 5, 510], [0, 180, 3, 182], [1, 320, 4, 325], [3, 600, 7, 605], [0, 95, 2, 98], [2, 450, 6, 445], [1, 210, 3, 215]]);
  fix('double-zero-study', [[0, 100, 0, 100], [2, 200, 6, 205], [1, 150, 4, 148], [3, 300, 8, 310], [0, 90, 2, 95]]);
  fix('k2', [[2, 100, 6, 102], [4, 150, 9, 149]]);
  fix('k3-zero-treatment-arms', [[0, 120, 4, 118], [0, 200, 6, 204], [1, 150, 5, 151]]);
  fix('heterogeneous', [[30, 100, 40, 100], [25, 100, 45, 100], [50, 100, 30, 100], [10, 100, 40, 100]]);
  fix('dsb', [[3, 120, 7, 118], [8, 200, 5, 205], [1, 90, 4, 92], [12, 300, 6, 295], [0, 60, 3, 62], [5, 150, 11, 148], [2, 110, 1, 108], [9, 250, 4, 255]]);
  return { datasets: ds, models: ['UM.FS', 'CM.AL', 'CM.EL', 'UM.RS'] };
}

function nma(seed) {
  // arm-level continuous data on random connected designs incl. multi-arm; R builds contrasts via netmeta::pairwise
  const r = rng(seed), ds = [];
  const mk = (id, trts, designs, truth, tau) => {
    const rows = [];
    designs.forEach((arms, s) => {
      const u = tau * r.n();
      arms.forEach((t) => { const n = r.int(30, 150), sd = r.unif(0.8, 1.6); rows.push({ study: `S${s + 1}`, treat: t, n, sd, mean: truth[t] + u + sd / Math.sqrt(n) * r.n() }); });
    });
    ds.push({ id, rows });
  };
  const truth = { A: 0, B: -0.4, C: -0.7, D: -0.2, E: 0.3 };
  mk('loop-3trt-2arm', ['A', 'B', 'C'], [['A', 'B'], ['A', 'B'], ['B', 'C'], ['A', 'C'], ['A', 'C'], ['B', 'C']], truth, 0.2);
  mk('loop-3trt-tau0', ['A', 'B', 'C'], [['A', 'B'], ['B', 'C'], ['A', 'C'], ['A', 'B'], ['B', 'C']], truth, 0);
  mk('4trt-mixed-multiarm', ['A', 'B', 'C', 'D'], [['A', 'B', 'C'], ['A', 'B'], ['B', 'C'], ['A', 'C'], ['C', 'D'], ['B', 'D'], ['A', 'D'], ['A', 'B', 'D'], ['B', 'C'], ['A', 'C']], truth, 0.25);
  mk('5trt-5loops', ['A', 'B', 'C', 'D', 'E'], [['A', 'B'], ['B', 'C'], ['A', 'C'], ['C', 'D'], ['D', 'E'], ['C', 'E'], ['A', 'E'], ['A', 'B', 'C'], ['B', 'D'], ['A', 'D'], ['A', 'B'], ['C', 'E']], truth, 0.3);
  mk('star-no-loop', ['A', 'B', 'C', 'D'], [['A', 'B'], ['A', 'B'], ['A', 'C'], ['A', 'D'], ['A', 'C']], truth, 0.1);
  mk('2trt-only', ['A', 'B'], [['A', 'B'], ['A', 'B'], ['A', 'B'], ['A', 'B']], truth, 0.2);
  mk('3arm-only-one-study', ['A', 'B', 'C'], [['A', 'B', 'C'], ['A', 'B'], ['B', 'C']], truth, 0.1);
  mk('large-tau', ['A', 'B', 'C', 'D'], [['A', 'B'], ['A', 'B'], ['B', 'C'], ['C', 'D'], ['A', 'D'], ['A', 'C'], ['B', 'D'], ['A', 'C']], truth, 0.9);
  return { datasets: ds };
}

function doseResponse(seed) {
  const r = rng(seed), ds = [];
  const bin = (n, p) => { let x = 0; for (let j = 0; j < n; j++) if (r.u() < p) x++; return x; };
  // studies with nLev dose levels (first is reference); type cc (case-control) or ir (person-years) or ci
  const mk = (id, type, nStudies, slope, tau, opts = {}) => {
    const rows = [];
    for (let s = 0; s < nStudies; s++) {
      const nLev = opts.nLev || r.int(3, 5), step = r.unif(0.5, 2), b = slope + tau * r.n(), ref = opts.refDose ?? 0;
      const levels = [];
      for (let l = 0; l < nLev; l++) {
        const dose = ref + l * step * (1 + 0.2 * r.u());
        const n = type === 'ir' ? r.int(5000, 20000) : r.int(300, 2000), p = Math.min(0.5, 0.05 * Math.exp(b * (dose - ref)));
        const cases = opts.zero && l === 2 && s === 0 ? 0 : Math.max(opts.zero ? 0 : 1, type === 'ir' ? bin(n, p / 10) : bin(n, p));
        levels.push({ dose, cases, n });
      }
      const L0 = levels[0];
      levels.forEach((lv, l) => {
        let logrr = 0, se = null;
        if (l > 0) {
          const a = lv.cases, b0 = L0.cases;
          if (type === 'ir') { const x = Math.max(a, 0.5), y0 = Math.max(b0, 0.5); logrr = Math.log((x / lv.n) / (y0 / L0.n)); se = Math.sqrt(1 / x + 1 / y0); }
          else { const x = Math.max(a, 0.5), y0 = Math.max(b0, 0.5); logrr = Math.log((x / (lv.n - x)) / (y0 / (L0.n - y0))); se = Math.sqrt(1 / x + 1 / (lv.n - x) + 1 / y0 + 1 / (L0.n - y0)); }
        }
        rows.push({ id: `${id}-s${s + 1}`, type, dose: lv.dose, cases: lv.cases, n: lv.n, logrr, se });
      });
    }
    ds.push({ id, rows });
  };
  mk('cc-k5-slope', 'cc', 5, 0.15, 0.05); mk('cc-k8-tau0', 'cc', 8, 0.2, 0); mk('cc-k3', 'cc', 3, 0.1, 0.1);
  mk('cc-k2', 'cc', 2, 0.15, 0.05); mk('ir-k6', 'ir', 6, 0.12, 0.08); mk('ir-k4-tau0', 'ir', 4, 0.2, 0);
  mk('cc-k6-4lev', 'cc', 6, 0.1, 0.1, { nLev: 4 }); mk('cc-k10-5lev', 'cc', 10, 0.08, 0.1, { nLev: 5 });
  mk('cc-k4-refdose2', 'cc', 4, 0.1, 0.05, { refDose: 2 }); mk('cc-k5-zerocell', 'cc', 5, 0.15, 0.05, { zero: true });
  mk('cc-k1', 'cc', 1, 0.15, 0);
  return { datasets: ds };
}

function hta(seed) {
  const r = rng(seed), ds = [];
  for (const k of [2, 3, 4, 5, 8, 12, 20]) for (const tau of [0, 0.2, 0.6]) {
    const se = Array.from({ length: k }, () => r.unif(0.05, 0.5)), th = 0.3 * r.n();
    ds.push({ id: `k${k}-t${tau}`, y: se.map((s) => th + r.n() * Math.sqrt(tau * tau + s * s)), se });
  }
  ds.push({ id: 'k2-identical', y: [0.3, 0.3], se: [0.1, 0.2] });
  ds.push({ id: 'k3-identical', y: [0.3, 0.3, 0.3], se: [0.1, 0.2, 0.15] });
  ds.push({ id: 'k2-apart', y: [-0.5, 0.7], se: [0.1, 0.15] });
  ds.push({ id: 'k4-dominant', y: [0.2, 0.9, 0.5, 0.1], se: [0.001, 0.3, 0.4, 0.5] });
  ds.push({ id: 'k5-large-scale', y: [1e6, 1.2e6, 0.9e6, 1.1e6, 1.0e6], se: [1e5, 2e5, 1.5e5, 2e5, 1e5] });
  return { datasets: ds };
}

const G = { pima, multilevel, 'multi-outcome': multiOutcome, gosh, 'rare-events': rareEvents, nma, 'dose-response': doseResponse, hta };
if (process.argv[1] && process.argv[1].endsWith('inputs.mjs')) {
  const [, , panel, out, seed] = process.argv;
  if (!G[panel]) { console.error('panels:', Object.keys(G).join(', ')); process.exit(2); }
  writeFileSync(out, JSON.stringify({ panel, seed: Number(seed || 20270101), ...G[panel](Number(seed || 20270101)) }));
}
