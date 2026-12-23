// node run.cjs [reps] [seed] [k list]   coverage, width and RMSE of network intervals; two-arm trials, 4 treatments.
// Defaults 5000 replicates, seed 21; RESULTS.md combines seeds 21 and 22. Nominal 95%, averaged over the 6 contrasts.
// The estimators are written out here so that this file does not depend on the page's engine; selfCheck() below then
// requires the page's engine (shared/multiplicative-nma.js) to give the same intervals and the same model choice.
const reps = +process.argv[2] || 5000, seed = +process.argv[3] || 21, KS = (process.argv[4] || '6,10,20').split(',').map(Number);
const M = require('../../shared/nma-multiarm-v1.js'), qtU = M._dist.qtUpper;
const tcache = new Map(), tq = (df) => { const key = Math.round(df * 1000); if (!tcache.has(key)) tcache.set(key, df > 1e5 ? 1.959963984540054 : qtU(0.025, key / 1000)); return tcache.get(key); };
let a = seed >>> 0;
const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const T = 4, p = 3, pairs = []; for (let i = 0; i < T; i++) for (let j = i + 1; j < T; j++) pairs.push([i, j]);
const L = pairs.map(([i, j]) => [1, 2, 3].map((q) => (q === j ? 1 : 0) - (q === i ? 1 : 0)));
const theta = [0, -0.2, -0.4, -0.5];
function inv3(m) {
  const [[a1, b, c], [, d, e], [, , f]] = m, A = d * f - e * e, B = c * e - b * f, C = b * e - c * d, D = a1 * A + b * B + c * C;
  if (!(Math.abs(D) > 1e-300)) return null;
  return [[A / D, B / D, C / D], [B / D, (a1 * f - c * c) / D, (b * c - a1 * e) / D], [C / D, (b * c - a1 * e) / D, (a1 * d - b * b) / D]];
}
const mm = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const tr = (A) => A[0][0] + A[1][1] + A[2][2], quad = (l, A) => { let s = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += l[i] * A[i][j] * l[j]; return s; };
const xwx = (X, w) => { const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; X.forEach((x, i) => { for (let r = 0; r < 3; r++) if (x[r]) for (let c = 0; c < 3; c++) S[r][c] += x[r] * w[i] * x[c]; }); return S; };
function wls(X, y, w) {
  const Phi = inv3(xwx(X, w)); if (!Phi) return null;
  const g = [0, 0, 0]; X.forEach((x, i) => { for (let r = 0; r < 3; r++) g[r] += x[r] * w[i] * y[i]; });
  const b = Phi.map((r) => r[0] * g[0] + r[1] * g[1] + r[2] * g[2]), res = X.map((x, i) => y[i] - x[0] * b[0] - x[1] * b[1] - x[2] * b[2]);
  return { Phi, b, res, Q: res.reduce((s, r, i) => s + w[i] * r * r, 0) };
}
function info(X, w, Phi) {
  const P1 = xwx(X, w.map((v) => v * v)), Q1 = xwx(X, w.map((v) => v * v * v)), FP = mm(Phi, P1);
  const I = 0.5 * (w.reduce((s, v) => s + v * v, 0) - 2 * tr(mm(Phi, Q1)) + tr(mm(FP, FP)));
  return { P1, Q1, I, trP: w.reduce((s, v) => s + v, 0) - tr(FP) };
}
function reml(X, y, v) {
  let t = 0;
  { const w = v.map((x) => 1 / x), f = wls(X, y, w), n = info(X, w, f.Phi); t = Math.max(0, (f.Q - (y.length - p)) / n.trP); }
  for (let it = 0; it < 300; it++) {
    const w = v.map((x) => 1 / (x + t)), f = wls(X, y, w), n = info(X, w, f.Phi);
    const score = 0.5 * (f.res.reduce((s, r, i) => s + (w[i] * r) ** 2, 0) - n.trP);
    let nt = Math.max(0, t + score / n.I);
    if (Math.abs(nt - t) < 1e-9 * (1 + t)) return nt;
    if (it > 50) nt = (nt + t) / 2;
    t = nt;
  }
  return t;
}
function dl(X, y, v) { const w = v.map((x) => 1 / x), f = wls(X, y, w), n = info(X, w, f.Phi); return Math.max(0, (f.Q - (y.length - p)) / n.trP); }
const METHODS = ['netmeta DL z (default)', 'netmeta REML z', 'netmeta DL t-dist', 'netmeta REML t-dist', 'NMA pkg KR (REML, df>=3)', 'multiplicative t(n-p), phi unfloored (page)', 'AIC choice, both models at their maximum (page after this change)', 'AIC choice, additive model at Paule-Mandel tau2 (page before)'];
function analyse(X, y, v) {
  const n = y.length, df = n - p, out = [], z = 1.959963984540054, tt = tq(df);
  const add = (b, V, crit) => out.push(L.map((l) => ({ e: l[0] * b[0] + l[1] * b[1] + l[2] * b[2], h: (typeof crit === 'function' ? crit(l) : crit) * Math.sqrt(quad(l, V)) })));
  const tD = dl(X, y, v), tR = reml(X, y, v), fD = wls(X, y, v.map((x) => 1 / (x + tD))), wR = v.map((x) => 1 / (x + tR)), fR = wls(X, y, wR), nR = info(X, wR, fR.Phi);
  add(fD.b, fD.Phi, z); add(fR.b, fR.Phi, z); add(fD.b, fD.Phi, tt); add(fR.b, fR.Phi, tt);
  const PFP = mm(mm(nR.P1, fR.Phi), nR.P1), G = [0, 1, 2].map((i) => [0, 1, 2].map((j) => nR.Q1[i][j] - PFP[i][j])), add2 = mm(mm(fR.Phi, G), fR.Phi);
  const PhiA = fR.Phi.map((r, i) => r.map((x, j) => x + 2 * add2[i][j] / nR.I)), D = mm(mm(fR.Phi, nR.P1), fR.Phi);
  add(fR.b, PhiA, (l) => tq(Math.min(1e6, Math.max(3, 2 * quad(l, fR.Phi) ** 2 * nR.I / quad(l, D) ** 2))));
  const sc = (V, s) => V.map((r) => r.map((x) => x * s));
  const fF = wls(X, y, v.map((x) => 1 / x)), phi = fF.Q / df;
  add(fF.b, sc(fF.Phi, phi), tt);
  // the rule: AIC of both models (same number of parameters), multiplicative when lower by 2, otherwise REML t-dist
  const ll = (w, f) => 0.5 * w.reduce((q0, x) => q0 + Math.log(x), 0) - 0.5 * f.Q;
  let best = -Infinity; const at = (t) => { const w = v.map((x) => 1 / (x + t)); return ll(w, wls(X, y, w)); };
  let lo = 0, hi = Math.max(1, 4 * tR), g = 0; for (let i = 0; i <= 40; i++) { const t = hi * (i / 40) ** 2, q0 = at(t); if (q0 > best) { best = q0; g = i; } }
  lo = hi * (Math.max(0, g - 1) / 40) ** 2; hi = hi * (Math.min(40, g + 1) / 40) ** 2; for (let i = 0; i < 40; i++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (at(m1) < at(m2)) lo = m1; else hi = m2; }
  best = Math.max(best, at((lo + hi) / 2));
  const pm = fF.Q / n, lm = -0.5 * v.reduce((q0, x) => q0 + Math.log(x * pm), 0) - n / 2, choose = 2 * (lm - best) >= 2;
  out.push(out[choose ? 5 : 3]);
  let tp = 0; { const Qt = (t) => wls(X, y, v.map((x) => 1 / (x + t))).Q; if (Qt(0) > df) { let a0 = 0, b0 = 1; while (Qt(b0) > df) b0 *= 2; for (let i = 0; i < 60; i++) { const m0 = (a0 + b0) / 2; if (Qt(m0) > df) a0 = m0; else b0 = m0; } tp = (a0 + b0) / 2; } }
  const llPM = at(tp), choosePM = 2 * (lm - llPM) >= 2; out.push(out[choosePM ? 5 : 3]);
  return { out, llPM, choosePM, choose, llAdd: best, llMult: lm, tD, tR, fD, fR, phi };
}
function design(k) {
  for (;;) {
    const e = Array.from({ length: k }, () => pairs[Math.floor(U() * 6)]), par = [0, 1, 2, 3], find = (x) => (par[x] === x ? x : find(par[x]));
    e.forEach(([i, j]) => { par[find(i)] = find(j); });
    if ([1, 2, 3].every((x) => find(x) === find(0))) return e;
  }
}
const vdraw = () => { for (;;) { const z = Z(), v = 0.25 * z * z; if (v > 0.009 && v < 0.6) return v; } };
const SC = { 'none': [0, 1, 0], 'additive 0.05': [0.05, 1, 0], 'additive 0.20': [0.2, 1, 0], 'multiplicative 1.5': [0, 1.5, 0], 'multiplicative 3': [0, 3, 0], 'additive 0.05 + small-study': [0.05, 1, 0.8] };
function selfCheck(reps0) {
  require('../../shared/ma-core.js'); const E = require('../../shared/multiplicative-nma.js'), T4 = 'ABCD', keep = a; let mx = 0, wrong = 0;
  for (let r = 0; r < reps0; r++) {
    const e = design([6, 10, 20][r % 3]), v = e.map(vdraw), X = e.map(([i, j]) => [1, 2, 3].map((q) => (q === j ? 1 : 0) - (q === i ? 1 : 0)));
    const y = e.map(([i, j], q) => theta[j] - theta[i] + Math.sqrt((r % 2 ? 3 : 1) * v[q] + (r % 2 ? 0 : 0.2)) * Z()), s = analyse(X, y, v);
    const f = E.fit(e.map(([i, j], q) => ({ trtA: T4[i], trtB: T4[j], yi: y[q], sei: Math.sqrt(v[q]) })), ['A', 'B', 'C', 'D']);
    if ((f.prefer === 'multiplicative') !== s.choose) wrong++;
    for (let q = 0; q < 3; q++) { const o = s.out[5][q], g = f.effects[T4[q + 1]]; mx = Math.max(mx, Math.abs(o.e - g.estimate), Math.abs(o.h - (g.ciHi - g.ciLo) / 2)); }
  }
  a = keep; return { networks: reps0, differentChoice: wrong, maxIntervalDifference: mx };
}
if (require.main === module) {
  const sc0 = selfCheck(600); console.log('page engine:', sc0); if (sc0.differentChoice || sc0.maxIntervalDifference > 1e-9) process.exit(1);
  const res = [];
  for (const k of KS) for (const [name, [tau2, phi, bias]] of Object.entries(SC)) {
    let nML = 0, nPM = 0; const S = METHODS.map(() => ({ cov: 0, cov2: 0, w: 0, se: 0 }));
    for (let r = 0; r < reps; r++) {
      const e = design(k), v = e.map(vdraw), X = e.map(([i, j]) => [1, 2, 3].map((q) => (q === j ? 1 : 0) - (q === i ? 1 : 0)));
      const y = e.map(([i, j], q) => theta[j] - theta[i] + Math.sqrt(phi * v[q] + tau2) * Z() - (i === 0 ? bias * Math.sqrt(v[q]) : 0));
      const A = analyse(X, y, v); nML += A.choose; nPM += A.choosePM;
      A.out.forEach((o, m) => { let c = 0; o.forEach((x, q) => { const tru = theta[pairs[q][1]] - theta[pairs[q][0]]; if (Math.abs(x.e - tru) <= x.h) c++; S[m].w += 2 * x.h / 6; S[m].se += (x.e - tru) ** 2 / 6; }); S[m].cov += c / 6; S[m].cov2 += (c / 6) ** 2; });
    }
    const row = { k, scenario: name, choseMultiplicative: { after: nML / reps, before: nPM / reps }, methods: Object.fromEntries(METHODS.map((m, i) => { const c = S[i].cov / reps; return [m, { coverage: c, mcse: Math.sqrt((S[i].cov2 / reps - c * c) / reps), width: S[i].w / reps, rmse: Math.sqrt(S[i].se / reps) }]; })) };
    res.push(row);
    console.log(String(k).padStart(2), name.padEnd(28), METHODS.map((m) => { const q = row.methods[m]; return `${(100 * q.coverage).toFixed(1)}/${q.width.toFixed(2)}/${q.rmse.toFixed(3)}`; }).join('  '));
  }
  require('fs').writeFileSync(__dirname + `/results-${seed}.json`, JSON.stringify({ reps, seed, pageEngineCheck: sc0, methods: METHODS, res }, (k, v) => (typeof v === 'number' ? +v.toPrecision(5) : v), 1));
}
module.exports = { analyse, design, vdraw, pairs, U, Z, METHODS, theta };
