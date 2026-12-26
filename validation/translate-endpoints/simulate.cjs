// node simulate.cjs <seed offset> <reps> <out.json>   Settings and rules: PREREG.md
const fs = require('fs'), path = require('path'), W = path.join(__dirname, '../../');
require(W + 'shared/multivariate-ma.js'); require(W + 'shared/stats-qt.js');
const MV = globalThis.AlmMultivariate, ST = globalThis.AlmStats, T = require(W + 'multivariate-ma/translate.js');
const [, , off = '0', repsArg = '1000', out = 'sim.json'] = process.argv, REPS = +repsArg, NW = Math.min(REPS, 300);

function rng(seed) { let a = seed >>> 0; const u = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) }; }
const Phi = z => { const t = 1 / (1 + 0.5 * Math.abs(z) / Math.SQRT2), x = Math.abs(z) / Math.SQRT2; if (!isFinite(z)) return z > 0 ? 1 : 0;
  const e = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return z > 0 ? 1 - e / 2 : e / 2; };

// N: random-effects meta-regression of y2 on observed y1 (REML tau2, Knapp-Hartung factor not below 1, t with k-2 df)
function metareg(R) {
  const g = t2 => { let a = 0, b = 0, c = 0, d = 0, e = 0, ld = 0; for (const r of R) { const w = 1 / (r.v[1] + t2); ld -= Math.log(w); a += w; b += w * r.y[0]; c += w * r.y[0] ** 2; d += w * r.y[1]; e += w * r.y[0] * r.y[1]; }
    const D = a * c - b * b, s = (a * e - b * d) / D, i = (c * d - b * e) / D; let q = 0; for (const r of R) q += (r.y[1] - i - s * r.y[0]) ** 2 / (r.v[1] + t2); return { f: ld + Math.log(D) + q, a, b, c, D, s, i, q }; };
  let lo = 0, hi = 30, best = 0, fb = Infinity; for (let j = 0; j <= 60; j++) { const t = 30 * (j / 60) ** 3, f = g(t).f; if (f < fb) { fb = f; best = j; } }
  lo = 30 * (Math.max(0, best - 1) / 60) ** 3; hi = 30 * (Math.min(60, best + 1) / 60) ** 3;
  for (let j = 0; j < 45; j++) { const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618; if (g(m1).f < g(m2).f) hi = m2; else lo = m1; }
  const t2 = (lo + hi) / 2, r = g(t2), h = Math.max(1, r.q / (R.length - 2));
  return x => ({ m: r.i + r.s * x, s: r.s, v: h * (r.c - 2 * x * r.b + x * x * r.a) / r.D, t2 });
}
// D: Daniels-Hughes 1997 with flat priors on the true effects of outcome 1: y2 - b y1 ~ N(a, v2 + tau2 - 2 b cov + b^2 v1)
function dh(R, b0) {
  const f = (b, t) => { let A = 0, B = 0, C = 0, l = 0; for (const r of R) { const v = r.v[1] + t * t - 2 * b * r.cov + b * b * r.v[0], z = r.y[1] - b * r.y[0]; if (!(v > 0)) return Infinity; A += 1 / v; B += z / v; C += z * z / v; l += Math.log(v); } return l + C - B * B / A; };
  let best = Infinity, p = [b0, 0.5]; for (const s of [[b0, 0.5], [0, 1], [1, 0.3]]) { let c = s, fc = f(...c), h = 0.4; while (h > 1e-5) { let moved = false; for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const q = [c[0] + h * d[0], c[1] + h * d[1]], fq = f(...q); if (fq < fc) { c = q; fc = fq; moved = true; break; } } if (!moved) h /= 2; } if (fc < best) { best = fc; p = c; } } return p[0];
}

const cells = [];
for (const k of [5, 10, 20, 40]) for (const rho of [0, 0.6, 0.95]) for (const R of [0.4, 0.8]) cells.push({ set: 'main', k, rho, R });
for (const R of [0.4, 0.8]) cells.push({ set: 'k7', k: 7, rho: 0.6, R });
for (const k of [10, 20]) cells.push({ set: 'tau11 small', k, rho: 0.6, t11: 0.05, vbar: 1 });
for (const k of [10, 40]) for (const [rwT, rwA] of [[0.7, 0], [0, 0.7]]) cells.push({ set: 'wrong rw', k, rho: 0.6, R: 0.4, rwT, rwA });
for (const k of [20, 40]) cells.push({ set: 'curved', k, rho: 0.6, R: 0.8, curve: 0.4 });

const mean = a => a.reduce((s, x) => s + x, 0) / a.length, sdv = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); }, med = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; };
const r3 = x => x === null || !isFinite(x) ? String(x) : +x.toPrecision(4);
const res = [];
cells.forEach((c, ci) => {
  const g = rng(20261226 + ci + +off), t11 = c.t11 || 1, s1 = Math.sqrt(t11), vbar = c.vbar || (1 - c.R) / c.R, rwT = c.rwT ?? 0.5, rwA = c.rwA ?? 0.5, etaT = c.rho / s1, sg = Math.sqrt(1 - c.rho ** 2), tq = ST.qt(0.975, c.k - 2), cut = T.profileCut(c.k, tq);
  const u2 = z => c.curve ? 0.6 * z + c.curve * (z * z - 1) : c.rho * z, s = c.curve ? 0.69 : sg;
  const A = { eta: [], nS: [], dS: [], etaCov: [], refused: 0, failed: 0 }, at = [1, 2].map(() => ({ err: [], errN: [], covC: [], covE: [], covP: [], covN: [], piC: [], piP: [], wC: [], wP: [], wN: [], wE: [], piE: [], unb: 0, nE: 0 }));
  for (let i = 0; i < REPS; i++) {
    const rows = [];
    for (let j = 0; j < c.k; j++) { const z = g.n(), a = s1 * z, b = u2(z) + s * g.n(), v1 = vbar * (0.4 + 1.2 * g.u()), v2 = vbar * (0.4 + 1.2 * g.u()), e = g.n(), e2 = rwT * e + Math.sqrt(1 - rwT * rwT) * g.n();
      rows.push({ y: [a + Math.sqrt(v1) * e, b + Math.sqrt(v2) * e2], v: [v1, v2], cov: rwA * Math.sqrt(v1 * v2) }); }
    let f; try { f = MV.fit(rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] }))); } catch (e) { A.failed++; continue; }
    const N = metareg(rows); let first = true;
    for (const h of [0, 1]) {
      const x = (h + 1) * s1, truth = u2(h + 1), q = T.compute(rows, f, { x, profile: h === 0 && i < NW }), B = at[h];
      if (q.status !== 'ok') { if (h === 0) A.refused++; continue; }
      if (first) { first = false; A.eta.push(q.eta); A.nS.push(N(0).s); A.dS.push(dh(rows, N(0).s)); A.etaCov.push(+(q.delta.etaCI[0] <= etaT && etaT <= q.delta.etaCI[1])); }
      const n = N(x), inn = (I, t) => +(I[0] <= t && t <= I[1]), pc = I => Phi((I[1] - truth) / s) - Phi((I[0] - truth) / s), hw = tq * Math.sqrt(n.v);
      B.err.push(q.mean - truth); B.errN.push(n.m - truth); B.covC.push(inn(q.delta.ci, truth)); B.covP.push(inn(q.paper, truth)); B.covN.push(+(Math.abs(n.m - truth) <= hw)); B.piC.push(pc(q.delta.pi)); B.piP.push(pc(q.paper));
      B.covE.push(+(T.profiler(rows, f, x).lr(truth) <= cut)); B.wC.push(q.delta.ci[1] - q.delta.ci[0]); B.wP.push(q.paper[1] - q.paper[0]); B.wN.push(2 * hw);
      if (h === 0 && i < NW) { B.nE++; if (q.profile) { const w = q.profile.ci[1] - q.profile.ci[0]; B.wE.push(w); if (!isFinite(w)) B.unb++; B.piE.push(pc(q.profile.pi)); } else B.noE = (B.noE || 0) + 1; }
    }
  }
  const o = { cell: ci, ...c, used: A.eta.length, refused: A.refused, failed: A.failed, etaTrue: c.curve ? null : etaT, etaMean: r3(mean(A.eta)), etaMcse: r3(sdv(A.eta) / Math.sqrt(A.eta.length)), etaMedian: r3(med(A.eta)), metaregSlopeMean: r3(mean(A.nS)), metaregSlopeMedian: r3(med(A.nS)), dhSlopeMedian: r3(med(A.dS)), etaCiCov: r3(mean(A.etaCov)) };
  at.forEach((B, h) => { const d = B.err.map((e, i) => e * e - B.errN[i] ** 2), n = d.length;
    o['x' + (h + 1)] = { bias: r3(mean(B.err)), biasMcse: r3(sdv(B.err) / Math.sqrt(n)), medianErr: r3(med(B.err)), biasN: r3(mean(B.errN)), rmse: r3(Math.sqrt(mean(B.err.map(e => e * e)))), rmseN: r3(Math.sqrt(mean(B.errN.map(e => e * e)))), medAbs: r3(med(B.err.map(Math.abs))), medAbsN: r3(med(B.errN.map(Math.abs))), zSqErr: r3(mean(d) / (sdv(d) / Math.sqrt(n))),
      ciC: r3(mean(B.covC)), ciE: r3(mean(B.covE)), ciP: r3(mean(B.covP)), ciN: r3(mean(B.covN)), piC: r3(mean(B.piC)), piP: r3(mean(B.piP)), widthC: r3(med(B.wC)), widthP: r3(med(B.wP)), widthN: r3(med(B.wN)),
      ...(h === 0 ? { widthE: r3(med(B.wE)), unboundedE: r3(B.unb / B.nE), noE: B.noE || 0, piE: r3(mean(B.piE)), piEmcse: r3(sdv(B.piE) / Math.sqrt(B.piE.length)) } : {}) }; });
  res.push(o); fs.writeFileSync(out, JSON.stringify({ seedOffset: +off, reps: REPS, repsProfileWidth: NW, cells: res }, null, 1) + '\n'); console.log(JSON.stringify(o));
});
