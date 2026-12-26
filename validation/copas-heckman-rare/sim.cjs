'use strict';
// Simulation of PREREG.md. node sim.cjs [reps] > sim.json    (progress on stderr)
const C = require('../../rare-events-glmm/copas-heckman.js'), P = require('../../rare-events-glmm/profile-bartlett.js');
const S = globalThis.AlmStats, REPS = +(process.argv[2] || 500), CRIT = 3.841458820694124, Z = 1.959963984540054;
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function table(u, n1, n0, y, th) {                          // Fisher noncentral hypergeometric draw by inversion
  const lo = Math.max(0, y - n0), hi = Math.min(n1, y);
  const t = P.table({ a: lo, c: y - lo, n1, n2: n0 }); let w = [], m = -Infinity;
  for (let x = lo; x <= hi; x++) { const v = t.lc[x - lo] + x * th; w.push(v); m = Math.max(m, v); }
  w = w.map(v => Math.exp(v - m)); let tot = w.reduce((a, b) => a + b, 0) * u, i = 0; while (tot > w[i] && i < w.length - 1) { tot -= w[i]; i++; } return lo + i;
}
const yv = r => { let a = r.events_T, b = r.n_T - a, c = r.events_C, d = r.n_C - c; if (!a || !b || !c || !d) { a += .5; b += .5; c += .5; d += .5; } return [Math.log(a * d / (b * c)), 1 / a + 1 / b + 1 / c + 1 / d]; };
function draw(sc, R) {
  const N = () => S.qnorm(R() || 1e-16), pop = [];
  for (let i = 0; i < sc.S; i++) {
    const n = 50 + 150 * R(), n0 = Math.round(n / (1 + sc.ratio)), n1 = Math.round(n - n0), z = N(), tau = Math.sqrt(sc.tau2);
    const th = sc.theta + tau * z, del = sc.rho * z + Math.sqrt(1 - sc.rho * sc.rho) * N(), y = Math.round(5 + 10 * R()), a = table(R(), n1, n0, y, th);
    pop.push({ label: 'S' + i, events_T: a, n_T: n1, events_C: y - a, n_C: n0, del, u: R() });
  }
  if (sc.select === 'none') return pop;
  if (sc.select === 'p') return pop.filter(r => { const [y, v] = yv(r); return Math.abs(y / Math.sqrt(v)) > Z || r.u < 0.4; });
  const al = C.alphas(pop.map(r => r.n_T + r.n_C), 0.2, 0.99).a;
  return pop.filter((r, i) => al[i] + r.del > 0);
}
// Copas-Shi (2000) likelihood for normal-normal data: P(publish) = Phi(u), u linear in 1/SE; sigma^2 corrected for selection.
function copasShi(rows, pSeMax, pSeMin, start) {
  const d = rows.map(yv), inv = d.map(e => 1 / Math.sqrt(e[1])), lo = Math.min(...inv), hi = Math.max(...inv);
  if (hi - lo < 1e-9) return null;
  const g1 = (S.qnorm(pSeMin) - S.qnorm(pSeMax)) / (hi - lo), g0 = S.qnorm(pSeMax) - g1 * lo, u = inv.map(v => g0 + g1 * v);
  const lu = u.map(C.logPhi), lam = u.map((v, i) => Math.exp(-v * v / 2 - 0.9189385332046727 - lu[i]));
  const f = x => {
    const rho = Math.tanh(x[2]); let s = 0;
    for (let i = 0; i < d.length; i++) {
      const s2 = d[i][1] / (1 - rho * rho * lam[i] * (u[i] + lam[i])), V = s2 + x[1] * x[1], rt = rho * Math.sqrt(s2 / V), e = d[i][0] - x[0];
      s += 0.5 * Math.log(V) + e * e / (2 * V) - C.logPhi((u[i] + rt * e / Math.sqrt(V)) / Math.sqrt(1 - rt * rt)) + lu[i];
    }
    return s;
  };
  const m = C.maximise(f, [start, [start[0], start[1], 1], [start[0], start[1], -1], [start[0], 0.1, 0]], Math.atanh(0.99));
  return m.ok ? { est: m.x[0], se: C.waldSe(f, m), bound: m.bound } : null;
}
const base = { theta: -2, ratio: 1, rho: 0.8, select: 'copas', an: [0.2, 0.99] }, SC = [];
for (const s of [15, 50]) for (const t of [0.1, 0.3, 0.7]) SC.push({ ...base, S: s, tau2: t, name: `S=${s} tau2=${t} 1:1` });
for (const s of [15, 50]) SC.push({ ...base, S: s, tau2: 0.3, ratio: 2, name: `S=${s} tau2=0.3 2:1` });
for (const s of [15, 50]) SC.push({ ...base, S: s, tau2: 0.3, select: 'none', an: [0.5, 0.999], name: `S=${s} no selection, analysed as Pmin 0.5` });
SC.push({ ...base, S: 50, tau2: 0.3, an: [0.6, 0.999], name: 'S=50 true Pmin 0.2, analysed as 0.6' });
SC.push({ ...base, S: 30, theta: -0.7, tau2: 0.3, select: 'p', an: [0.5, 0.999], name: 'S=30 selection by p-value, analysed as Pmin 0.5' });
const mean = a => a.reduce((x, y) => x + y, 0) / a.length, mc = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1) / a.length); };
const rd = (x, d = 4) => Number.isFinite(x) ? +x.toFixed(d) : null;
const out = [];
module.exports = { copasShi };
if (require.main === module) SC.forEach((sc, k) => {
  const R = rng(20261226 + k + 1), rec = []; let redrawn = 0, t0 = Date.now(), Nm = 0;
  while (rec.length < REPS) {
    const rows = draw(sc, R); let D; try { D = C.setup(rows, 'HN'); } catch (e) { redrawn++; continue; }
    Nm += rows.length / REPS;
    const [pmin, pmax] = sc.an, al = C.alphas(D.n, pmin, pmax), f = C.objective(D, al.a), th = D.page.theta, t = Math.max(Math.sqrt(D.page.tau2), 0.3);
    let m = C.maximise(f, [[th, t, 0.1], [th, t, 1.2], [th, t, -1.2], [th + 0.3, t, -3], [th - 0.3, t, 3]], D.rmax);     // = C.fit
    const c = C.constrained(f, sc.theta, [m.x], m, true, D.rmax), se = m.ok ? C.waldSe(f, m) : NaN, start = [th, t, 0.5];
    const cs = copasShi(rows, pmin, pmax, start), cr = copasShi(rows, pmax, pmin, start), p0 = D.page;
    rec.push({ HN0: [p0.theta, Math.abs(p0.theta - sc.theta) <= Z * p0.se_theta], M: m.ok ? [m.x[0], Number.isFinite(se) ? Math.abs(m.x[0] - sc.theta) <= Z * se : null] : null,
      prof: m.ok ? 2 * (c.f - m.f) <= CRIT : null, neg: c.f < m.f - 1e-6, bound: m.bound,
      CS: cs && [cs.est, Number.isFinite(cs.se) ? Math.abs(cs.est - sc.theta) <= Z * cs.se : null], CSrev: cr && [cr.est, Number.isFinite(cr.se) ? Math.abs(cr.est - sc.theta) <= Z * cr.se : null] });
  }
  const o = { scenario: sc.name, theta: sc.theta, reps: REPS, redrawn, meanPublished: rd(Nm, 1), methods: {} };
  for (const q of ['HN0', 'M', 'CS', 'CSrev']) {
    const ok = rec.filter(r => r[q]), e = ok.map(r => r[q][0] - sc.theta), cv = ok.filter(r => r[q][1] !== null).map(r => +r[q][1]);
    o.methods[q] = { failed: REPS - ok.length, bias: rd(mean(e)), biasMCSE: rd(mc(e)), rmse: rd(Math.sqrt(mean(e.map(v => v * v)))), wald: rd(mean(cv), 3), waldMCSE: rd(mc(cv), 3), noWald: ok.length - cv.length };
  }
  const pr = rec.filter(r => r.prof !== null).map(r => +r.prof);
  Object.assign(o.methods.M, { profile: rd(mean(pr), 3), profileMCSE: rd(mc(pr), 3), rhoOnBound: rd(mean(rec.map(r => +r.bound)), 3), missedMaximum: rec.filter(r => r.neg).length });
  o.paired = {};
  for (const q of ['HN0', 'CS', 'CSrev']) {
    const ok = rec.filter(r => r.M && r[q]), a = ok.map(r => r.M[0] - sc.theta), b = ok.map(r => r[q][0] - sc.theta), sa = Math.sign(mean(a)), sb = Math.sign(mean(b));
    const da = a.map((v, i) => sa * v - sb * b[i]), ds = a.map((v, i) => v * v - b[i] * b[i]);
    o.paired[q] = { absBiasDiff: rd(mean(da)), mcse: rd(mc(da)), mseDiff: rd(mean(ds)), mseMcse: rd(mc(ds)) };
  }
  out.push(o); process.stderr.write(sc.name + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s\n');
});
if (require.main === module) console.log(JSON.stringify({ seed: 20261226, reps: REPS, scenarios: out }, null, 1));
