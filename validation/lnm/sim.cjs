'use strict';
/* Simulation for PREREG.md. Usage: node sim.cjs [A|B|C|all] [scale]. Writes results/sim-<part>.json.
 * The bootstrap here uses a shared pool of draws per arm-size pair (random start for each study) so that many
 * thousands of studies are feasible; agreement with lnm.js is checked first, on every run. */
const fs = require('fs'), path = require('path');
const L = require('../../effect-size-converter/lnm.js');
const part = process.argv[2] || 'all', scale = Number(process.argv[3] || 1);
const POOL = 1 << 18, MASK = POOL - 1, VALID = 2000, TRY = 60000;
let rng;
const pools = new Map();
function pool(df1, df2) {
  const k = df1 + ':' + df2;
  if (!pools.has(k)) {
    const g = L.makeRng('pool' + k, 77), z = new Float64Array(POOL), a = new Float64Array(POOL), b = new Float64Array(POOL);
    for (let i = 0; i < POOL; i++) { z[i] = g.normal(); a[i] = g.chisq(df1); b[i] = g.chisq(df2); }
    pools.set(k, { z, a, b });
  }
  return pools.get(k);
}
const J = df => { let lg = x => { let s = 0; while (x < 12) { s -= Math.log(x); x++; } return s + (x - .5) * Math.log(x) - x + .5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3); }; return Math.exp(lg(df / 2) - lg((df - 1) / 2) - .5 * Math.log(df / 2)); };
const Jc = {}; const j = df => Jc[df] || (Jc[df] = J(df));
const phi = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
function Phi(x) { // Hart-type rational approximation is not needed: series/continued fraction
  if (x < 0) return 1 - Phi(-x);
  if (x > 8) return 1;
  let s = x, t = x; for (let i = 3; i < 400; i += 2) { t *= x * x / i; s += t; if (t < 1e-17 * s) break; }
  return .5 + s * phi(x);
}
// Summary data for one study: group 1 ~ N(0,1), group 2 ~ N(theta,1); rho for paired.
function study(design, n1, n2, theta, rho) {
  if (design === 'independent')
    return { design, m1: rng.normal() / Math.sqrt(n1), sd1: Math.sqrt(rng.chisq(n1 - 1) / (n1 - 1)), n1, m2: theta + rng.normal() / Math.sqrt(n2), sd2: Math.sqrt(rng.chisq(n2 - 1) / (n2 - 1)), n2 };
  let sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < n1; i++) { const x = rng.normal(), y = rho * x + Math.sqrt(1 - rho * rho) * rng.normal(); sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; }
  const vx = (xx - sx * sx / n1) / (n1 - 1), vy = (yy - sy * sy / n1) / (n1 - 1), c = (xy - sx * sy / n1) / (n1 - 1);
  return { design, m1: sx / n1, sd1: Math.sqrt(vx), n1, m2: theta + sy / n1, sd2: Math.sqrt(vy), r: c / Math.sqrt(vx * vy) };
}
function safe(p) {
  const [[w1, d1], [w2, d2]] = L.withinWeights(p), q = pool(d1, d2), se = Math.sqrt(p.varDiff), h = p.n0 / 2, l0 = Math.log(p.n0);
  let i = Math.floor(rng.uniform() * POOL), v = 0, t = 0, s = 0, ss = 0;
  while (v < VALID && t < TRY) {
    const D = p.d + se * q.z[i], R = h * D * D / (w1 * q.a[i] + w2 * q.b[i]); i = (i + 1) & MASK; t++;
    if (R > 1) { const y = .5 * (Math.log(R - 1) - l0); v++; s += y; ss += y * y; }
  }
  if (v < 200) return null;
  const mean = s / v, vi = (ss - v * mean * mean) / (v - 1);
  return { mean, vi, paper: p.defined ? 2 * p.lnM - mean : mean };
}
function gOf(p) { // |Hedges g|; paired: difference standardised by the pooled SD, variance with r
  const df = p.x.design === 'paired' ? p.x.n1 - 1 : p.x.n1 + p.x.n2 - 2, g = j(df) * p.d;
  const v = p.x.design === 'paired' ? 2 * (1 - p.x.r) / p.x.n1 + g * g / (2 * p.x.n1) : 1 / p.x.n1 + 1 / p.x.n2 + g * g / (2 * (p.x.n1 + p.x.n2));
  return { g, v };
}
// ---- t quantile and REML ----
function tcdf(t, df) { // numeric integration of the density
  const N = 2000, lg = Math.log(j(df + 1)) ; // Gamma((df+1)/2)/Gamma(df/2) = J(df+1) * sqrt((df+1)/2)
  const c = Math.exp(lg + .5 * Math.log((df + 1) / 2)) / Math.sqrt(df * Math.PI); let s = 0;
  for (let i = 0; i <= N; i++) { const x = t * i / N; s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * Math.pow(1 + x * x / df, -(df + 1) / 2); }
  return .5 + c * s * t / N / 3;
}
const tq = {}; function t975(df) { if (!tq[df]) { let a = 1.9, b = 13; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (tcdf(m, df) < .975) a = m; else b = m; } tq[df] = (a + b) / 2; } return tq[df]; }
function reml(y, v, x) { // intercept, or intercept + slope; Fisher scoring as in metafor
  const k = y.length, P = x ? 2 : 1; let tau = 0, fit;
  { let m = 0; for (const e of y) m += e / k; let s = 0, vb = 0; for (let i = 0; i < k; i++) { s += (y[i] - m) ** 2 / (k - 1); vb += v[i] / k; } tau = Math.max(0, s - vb); }
  const at = T => {
    let a = 0, b = 0, c = 0, d = 0, e = 0;
    for (let i = 0; i < k; i++) { const w = 1 / (v[i] + T), z = x ? x[i] : 0; a += w; b += w * z; c += w * z * z; d += w * y[i]; e += w * z * y[i]; }
    let b0, b1 = 0, V00, V01 = 0, V11 = 0;
    if (P === 1) { b0 = d / a; V00 = 1 / a; } else { const D = a * c - b * b; b0 = (c * d - b * e) / D; b1 = (a * e - b * d) / D; V00 = c / D; V01 = -b / D; V11 = a / D; }
    return { b0, b1, V00, V01, V11 };
  };
  for (let it = 0; it < 200; it++) {
    fit = at(tau);
    let trP = 0, PyPy = 0, trPP = 0, A = 0, B = 0, C = 0;
    for (let i = 0; i < k; i++) {
      const w = 1 / (v[i] + tau), z = x ? x[i] : 0, hq = fit.V00 + 2 * z * fit.V01 + z * z * fit.V11;
      trP += w - w * w * hq; PyPy += (w * (y[i] - fit.b0 - fit.b1 * z)) ** 2;
      trPP += w * w - 2 * w ** 3 * hq; A += w * w; B += w * w * z; C += w * w * z * z;
    }
    // tr of (V M)^2, M = X'W^2X
    const V = fit, m = [V.V00 * A + V.V01 * B, V.V00 * B + V.V01 * C, V.V01 * A + V.V11 * B, V.V01 * B + V.V11 * C];
    trPP += m[0] * m[0] + 2 * m[1] * m[2] + m[3] * m[3];
    let step = (PyPy - trP) / trPP; while (tau + step < 0) { step /= 2; if (Math.abs(step) < 1e-12) { step = -tau; break; } }
    tau += step; if (Math.abs(step) < 1e-7) break;
  }
  return Object.assign(at(tau), { tau2: tau, k, df: k - P });
}
const mc = a => { const n = a.length; let m = 0; for (const x of a) m += x / n; let s = 0; for (const x of a) s += (x - m) ** 2; return { mean: m, sd: Math.sqrt(s / (n - 1)), mcse: Math.sqrt(s / (n - 1) / n), n }; };
const save = (n, o) => { fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true }); fs.writeFileSync(path.join(__dirname, 'results', n), JSON.stringify(o, (k, v) => typeof v === 'number' ? (Number.isFinite(v) ? Number(v.toPrecision(5)) : null) : v, 1) + '\n'); };

function selfCheck() {
  rng = L.makeRng('check', 9);
  for (const x of [{ design: 'independent', m1: 0, sd1: 1, n1: 12, m2: .9, sd2: 1.3, n2: 28 }, { design: 'paired', m1: 0, sd1: 1, n1: 10, m2: .3, sd2: 1.2, r: .6 }]) {
    const s = L.safe(x, { draws: 200000 }), p = L.plugIn(x); let m = 0, v = 0; for (let i = 0; i < 400; i++) { const f = safe(p); m += f.mean / 400; v += f.vi / 400; }
    if (Math.abs(m - s.bootMean) > .01 || Math.abs(v / s.vi - 1) > .02) throw new Error('fast bootstrap disagrees with lnm.js: ' + [m, s.bootMean, v, s.vi]);
  }
}

function partA(K) {
  rng = L.makeRng('A', 1001); const out = [];
  const designs = [['independent', 5, 5], ['independent', 10, 10], ['independent', 20, 20], ['independent', 50, 50], ['independent', 3, 7], ['independent', 12, 28], ['paired', 10, 10], ['paired', 20, 20]];
  for (const [des, n1, n2] of designs) for (const th of [0, .2, .5, .8, 1, 1.4, 2, 3]) {
    const n0 = 2 * n1 * n2 / (n1 + n2), truth = th > 0 ? Math.log(th / Math.SQRT2) : -Infinity, f = th * th / 2 - 1 / n0, theirs = f > 0 ? .5 * Math.log(f) : null;
    const c = { pi: [], pv: [], pc: [], paper: [], mean: [], sv: [], paperD: [], g: [], gc: [], sc: [], mc: [], gv: [] }; let undef = 0, none = 0;
    for (let r = 0; r < K; r++) {
      const p = L.plugIn(study(des, n1, n2, th, .8)), s = safe(p), a = gOf(p);
      c.g.push(a.g - th); c.gv.push(a.v); c.gc.push(Math.abs(a.g - th) <= 1.959964 * Math.sqrt(a.v) ? 1 : 0);
      if (p.defined) { c.pi.push(p.lnM); c.pv.push(p.varDelta); c.pc.push(Math.abs(p.lnM - truth) <= 1.959964 * Math.sqrt(p.varDelta) ? 1 : 0); } else undef++;
      if (!s) { none++; continue; }
      c.paper.push(s.paper); c.mean.push(s.mean); c.sv.push(s.vi); if (p.defined) c.paperD.push(s.paper);
      const w = 1.959964 * Math.sqrt(s.vi); c.sc.push(Math.abs(s.paper - truth) <= w ? 1 : 0); c.mc.push(Math.abs(s.mean - truth) <= w ? 1 : 0);
    }
    const e = (a, t) => { const m = mc(a); return { est: m.mean, bias: Number.isFinite(t) ? m.mean - t : null, mcse: m.mcse, sd: m.sd, rmse: Number.isFinite(t) ? Math.sqrt((m.mean - t) ** 2 + m.sd ** 2) : null }; };
    const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
    const rel = (v, sd) => mc(v).mean / sd ** 2;
    const P = e(c.paper, truth), M = e(c.mean, truth), I = e(c.pi, truth);
    out.push({ design: des, n1, n2, theta: th, truth, theirTruth: theirs, undefinedPlugIn: undef / K, noSafe: none / K,
      plugIn: Object.assign(I, { cover: mc(c.pc).mean, varRatioMedian: med(c.pv) / I.sd ** 2 }),
      safePaper: Object.assign(P, { cover: mc(c.sc).mean, varRatio: rel(c.sv, P.sd), estWhenDefined: mc(c.paperD).mean, share_below_minus4: c.paper.filter(x => x < -4).length / c.paper.length }),
      safeMean: Object.assign(M, { cover: mc(c.mc).mean, varRatio: rel(c.sv, M.sd) }), meanVar: mc(c.sv).mean,
      absG: { bias: mc(c.g).mean, mcse: mc(c.g).mcse, cover: mc(c.gc).mean } });
  }
  save('sim-A.json', { seed: 1001, datasets: K, validDraws: VALID, cells: out });
}
function pooled(K, k, ns, draw) {
  const res = []; const R = {};
  const add = (n, o) => (R[n] = R[n] || []).push(o);
  for (let r = 0; r < K; r++) {
    const s = []; for (let i = 0; i < k; i++) { const n = ns[i % ns.length], th = draw(); const x = study('independent', n, n, th), p = L.plugIn(x), a = gOf(p), sf = safe(p); s.push({ p, a, sf, n, sign: x.m2 >= x.m1 ? 1 : -1, z: Math.sqrt(2 / p.n0) }); }
    res.push(s);
  }
  return res;
}
const dscale = y => Math.SQRT2 * Math.exp(y);
function partB(K) {
  rng = L.makeRng('B', 2002); const out = [], ns = [10, 20, 50];
  const N = (m, s) => () => m + s * rng.normal(), geo = (m, s) => { let S = 0, W = 0; for (let i = 0; i < 40000; i++) { const z = -8 + 16 * (i + .5) / 40000, w = phi(z); S += w * Math.log(Math.abs(m + s * z)); W += w; } return Math.exp(S / W); };
  const EA = (m, s) => s ? s * 2 * phi(m / s) + m * (2 * Phi(m / s) - 1) : Math.abs(m);
  for (const [name, k, m, s] of [['0', 20, 0, 0], ['0', 100, 0, 0], ['0.2', 20, .2, 0], ['0.5', 20, .5, 0], ['0.8', 20, .8, 0], ['1.4', 20, 1.4, 0], ['N(0,0.5^2)', 20, 0, .5], ['N(0.5,0.5^2)', 20, .5, .5]]) {
    const tA = EA(m, s), tG = s ? geo(m, s) : m, acc = {};
    const add = (n, est, lo, hi, t) => { const a = acc[n] = acc[n] || { e: [], c: [], lo: [], w: [], t }; a.e.push(est); if (lo !== null) { a.c.push(lo <= t && t <= hi ? 1 : 0); a.lo.push(lo); a.w.push(hi - lo); } };
    for (const st of pooled(K, k, ns, s ? N(m, s) : () => m)) {
      const q = (n, y, v, back, t) => { const f = reml(y, v), h = t975(f.df) * Math.sqrt(f.V00); add(n, back(f.b0), back(f.b0 - h), back(f.b0 + h), t); return f; }, id = x => x;
      q('|g|', st.map(a => a.a.g), st.map(a => a.a.v), id, tA);
      const fn = st.map(a => { const sd = Math.sqrt(a.a.v), e = EA(a.a.g, sd); return [e, a.a.g ** 2 + a.a.v - e * e]; }); q('folded |d|', fn.map(a => a[0]), fn.map(a => a[1]), id, tA);
      q('lnM SAFE paper rule', st.map(a => a.sf.paper), st.map(a => a.sf.vi), dscale, tG); q('lnM SAFE mean of draws', st.map(a => a.sf.mean), st.map(a => a.sf.vi), dscale, tG);
      const df = st.filter(a => a.p.defined); if (df.length > 2) q('lnM plug-in, undefined dropped', df.map(a => a.p.lnM), df.map(a => a.p.varDelta), dscale, tG);
      const f = reml(st.map(a => a.sign * a.a.g), st.map(a => a.a.v)); add('signed g, then magnitude', EA(f.b0, Math.sqrt(f.tau2)), null, null, tA);
      if (!s) { const h = t975(f.df) * Math.sqrt(f.V00), L0 = Math.max(0, f.b0 - h, -(f.b0 + h)), H0 = Math.max(Math.abs(f.b0 - h), Math.abs(f.b0 + h)); add('signed g, |pooled|', Math.abs(f.b0), L0, H0, tA); }
    }
    out.push({ theta: name, k, targetMean: tA, targetGeometric: tG, methods: Object.fromEntries(Object.entries(acc).map(([n, a]) => { const e = mc(a.e); return [n, { target: a.t, est: e.mean, bias: e.mean - a.t, mcse: e.mcse, cover: a.c.length ? mc(a.c).mean : null, medianLower: a.lo.length ? a.lo.slice().sort((x, y) => x - y)[a.lo.length >> 1] : null, lowerAbove0p1: a.lo.length ? a.lo.filter(x => x > .1).length / a.lo.length : null, width: a.w.length ? mc(a.w).mean : null }]; })) });
  }
  save('sim-B.json', { seed: 2002, metaAnalyses: K, validDraws: VALID, nPerArm: ns, settings: out });
}
function partC(K) {
  rng = L.makeRng('C', 3003); const out = [], ns = [5, 8, 10, 15, 20, 30, 50, 100];
  for (const [name, m, s] of [['0', 0, 0], ['0.2', .2, 0], ['0.5', .5, 0], ['0.8', .8, 0], ['1.4', 1.4, 0], ['2', 2, 0], ['N(0,0.5^2)', 0, .5]]) {
    const c = {}; const t = (n, y, v, x) => { const f = reml(y, v, x), T = f.b1 / Math.sqrt(f.V11); const a = c[n] = c[n] || { rej: 0, pos: 0, sl: [], K: 0 }; a.K++; a.sl.push(f.b1); if (Math.abs(T) > t975(f.df)) { a.rej++; if (T > 0) a.pos++; } };
    for (const st of pooled(K, 40, ns, () => m + (s ? s * rng.normal() : 0))) {
      const x = st.map(a => a.z);
      t('lnM SAFE paper rule', st.map(a => a.sf.paper), st.map(a => a.sf.vi), x); t('lnM SAFE mean of draws', st.map(a => a.sf.mean), st.map(a => a.sf.vi), x);
      t('|g|', st.map(a => a.a.g), st.map(a => a.a.v), x); t('signed g', st.map(a => a.sign * a.a.g), st.map(a => 2 / a.n), x);
    }
    out.push({ theta: name, tests: Object.fromEntries(Object.entries(c).map(([n, a]) => [n, { rejects: a.rej / a.K, positive: a.pos / a.K, meanSlope: mc(a.sl).mean, mcse: Math.sqrt(a.rej / a.K * (1 - a.rej / a.K) / a.K) }])) });
  }
  save('sim-C.json', { seed: 3003, metaAnalyses: K, studies: 40, nPerArm: ns, settings: out });
}
module.exports = { reml, t975, J };
if (require.main === module) {
  selfCheck();
  const run = (n, f, K) => { if (part === 'all' || part === n) { const t = Date.now(); f(Math.max(20, Math.round(K * scale))); console.log(n, ((Date.now() - t) / 1000).toFixed(1) + ' s'); } };
  run('A', partA, 10000); run('B', partB, 1000); run('C', partC, 1000);
}
