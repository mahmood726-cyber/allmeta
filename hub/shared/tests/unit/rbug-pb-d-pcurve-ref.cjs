'use strict';
// Lane D (p-curve / p-uniform), independent reference used by rbug-pb-d-pcurve-*.test.mjs and by
// rbug-pb-d-pcurve-reference-build.cjs. Shares no code with the pages: own normal tail (Taylor series of erf below 2,
// continued fraction in log space above), own p-uniform* log-likelihood, brute-force nested maximisation (dense scan
// plus golden section), bisection for profile limits and for the p-uniform equations.
const LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
function erfSeries(x) { // erf(x) = 2/sqrt(pi) * sum (-1)^n x^(2n+1) / (n! (2n+1))
  let sum = 0, term = x; for (let n = 0; n < 200; n++) { sum += term / (2 * n + 1); term *= -x * x / (n + 1); if (Math.abs(term) < 1e-20 * Math.abs(sum)) break; }
  return 2 / Math.sqrt(Math.PI) * sum;
}
// log P(Z > u)
function logQ(u) {
  if (u < -2) return Math.log1p(-Math.exp(logQ(-u)));
  if (u <= 2) return Math.log(0.5 * (1 - erfSeries(u / Math.SQRT2)));
  let f = 0; for (let n = 400; n >= 1; n--) f = n / (u + f);
  return -0.5 * u * u - LOG_SQRT_2PI - Math.log(u + f);
}
const logP = (u) => logQ(-u);
const Q = (u) => Math.exp(logQ(u));
function qnormUpper(p) { // bisection on logQ
  let lo = -40, hi = 40; const t = Math.log(p);
  for (let i = 0; i < 200; i++) { const m = 0.5 * (lo + hi); if (logQ(m) > t) lo = m; else hi = m; }
  return 0.5 * (lo + hi);
}
// p-uniform* log-likelihood; conv[i] false = no truncation (hybrid replication)
function llStar(yi, vi, ycv, d, tau2, conv) {
  let f = 0;
  for (let i = 0; i < yi.length; i++) {
    const v = vi[i] + tau2, s = Math.sqrt(v), r = yi[i] - d, u = (ycv[i] - d) / s;
    f += -LOG_SQRT_2PI - 0.5 * Math.log(v) - 0.5 * r * r / v;
    if (!conv || conv[i]) f -= yi[i] > ycv[i] ? logQ(u) : logP(u);
  }
  return f;
}
function golden(fn, a, b, tol) {
  const g = (Math.sqrt(5) - 1) / 2; let c = b - g * (b - a), d = a + g * (b - a), fc = fn(c), fd = fn(d);
  for (let i = 0; i < 300 && Math.abs(b - a) > tol * (Math.abs(a) + Math.abs(b)) + 1e-300; i++) {
    if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = fn(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = fn(d); }
  }
  const x = 0.5 * (a + b); return { x, f: fn(x) };
}
// maximise fn on [a,b] by dense scan + golden refinement around every grid maximum
function scanMax(fn, a, b, n, tol) {
  const xs = [], fs = []; for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; xs.push(x); fs.push(fn(x)); }
  let best = null;
  for (let i = 0; i <= n; i++) {
    const l = i ? fs[i - 1] : -Infinity, r = i < n ? fs[i + 1] : -Infinity;
    if (!(fs[i] >= l && fs[i] >= r)) continue;
    const g = golden(fn, xs[Math.max(0, i - 1)], xs[Math.min(n, i + 1)], tol || 1e-13);
    const cand = g.f >= fs[i] ? g : { x: xs[i], f: fs[i] };
    if (!best || cand.f > best.f) best = cand;
  }
  return best;
}
function starFit(yiIn, viIn, o) {
  o = o || {}; const side = o.side || 'right', alpha = o.alpha === undefined ? 0.05 : o.alpha, level = o.level === undefined ? 0.95 : o.level, conv = o.conventional;
  const flip = side === 'left' ? -1 : 1, yi = yiIn.map((y) => flip * y), vi = viIn, zcv = qnormUpper(alpha / 2), ycv = vi.map((v) => zcv * Math.sqrt(v));
  const k = yi.length, mean = yi.reduce((a, b) => a + b, 0) / k, sdy = Math.sqrt(yi.reduce((a, y) => a + (y - mean) ** 2, 0) / Math.max(1, k - 1));
  const U = Math.max(sdy, Math.sqrt(Math.max(...vi))), lo = Math.min(...yi) - 12 * U, hi = Math.max(...yi) + 12 * U;
  const wide = o.wide || 1;
  const profT = (lt) => { const t = lt === -Infinity ? 0 : Math.exp(lt); return scanMax((d) => llStar(yi, vi, ycv, d, t, conv), lo - wide * 20 * Math.sqrt(t), hi + wide * 20 * Math.sqrt(t), 400); };
  const tmin = Math.log(1e-10 * Math.min(...vi)), tmax = Math.log(1e4 * U * U);
  let best = scanMax((lt) => profT(lt).f, tmin, tmax, 160, 1e-12);
  const at0 = profT(-Infinity);
  let tau2 = Math.exp(best.x), d = profT(best.x).x, ll = best.f;
  if (at0.f >= ll - 1e-11) { tau2 = 0; d = at0.x; ll = at0.f; }
  const crit = qnormUpper((1 - level) / 2) ** 2;
  const profD = (dd) => { const g = scanMax((lt) => llStar(yi, vi, ycv, dd, Math.exp(lt), conv), tmin - 10, tmax + 5, 300, 1e-12); const z = llStar(yi, vi, ycv, dd, 0, conv); return Math.max(g.f, z); };
  const profTau = (t) => scanMax((dd) => llStar(yi, vi, ycv, dd, t, conv), lo - wide * 20 * Math.sqrt(t), hi + wide * 20 * Math.sqrt(t), 400).f;
  const root = (fn, a, b) => { let fa = fn(a); for (let i = 0; i < 200; i++) { const m = 0.5 * (a + b), fm = fn(m); if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m; if (Math.abs(b - a) < 1e-13 * (Math.abs(a) + Math.abs(b))) break; } return 0.5 * (a + b); };
  const walk = (prof, est, dir, step, floor) => { const dev = (x) => 2 * (ll - prof(x)) - crit; let a = est; for (let i = 0; i < 60; i++, step *= 2) { let b = est + dir * step; if (floor !== undefined && b < floor) b = floor; if (dev(b) > 0) return root(dev, a, b); if (floor !== undefined && b === floor) return floor; a = b; } return dir * Infinity; };
  const out = { est: flip * d, tau2, ll, k };
  if (o.ci !== false) {
    const dl = walk(profD, d, -1, 0.25 * U), du = walk(profD, d, 1, 0.25 * U);
    out.lower = flip > 0 ? dl : -du; out.upper = flip > 0 ? du : -dl;
    out.tau2Lower = tau2 === 0 ? 0 : walk(profTau, tau2, -1, tau2 / 2, 0); out.tau2Upper = walk(profTau, tau2, 1, Math.max(tau2, U * U) * 0.25);
    out.L0 = Math.max(0, 2 * (ll - profD(0))); out.Lhet = Math.max(0, 2 * (ll - profTau(0)));
    out.p0 = 2 * Q(Math.sqrt(out.L0)); out.pHet = Q(Math.sqrt(out.Lhet));
  }
  return out;
}
// p-uniform (fixed effect, significant studies only): q_i(mu) = Q((y-mu)/se) / Q((cv-mu)/se)
function puniQ(yi, sei, zcv, mu) { return yi.map((y, i) => Math.exp(logQ((y - mu) / sei[i]) - logQ(zcv - mu / sei[i]))); }
function bis(fn, a, b) { let fa = fn(a); for (let i = 0; i < 300; i++) { const m = 0.5 * (a + b), fm = fn(m); if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m; } return 0.5 * (a + b); }
function puniP(yi, sei, zcv, target) { // sum q = target, sum q increasing in mu
  const U = Math.max(...sei), fn = (m) => puniQ(yi, sei, zcv, m).reduce((a, b) => a + b, 0) - target;
  let lo = Math.min(...yi) - U, hi = Math.max(...yi) + U; while (fn(lo) > 0) lo -= 4 * (hi - lo); while (fn(hi) < 0) hi += 4 * (hi - lo);
  return bis(fn, lo, hi);
}
function puniLNP(yi, sei, zcv, target) { // sum -log q = target (decreasing in mu)
  const U = Math.max(...sei), fn = (m) => puniQ(yi, sei, zcv, m).reduce((a, q) => a - Math.log(q), 0) - target;
  let lo = Math.min(...yi) - U, hi = Math.max(...yi) + U; while (fn(lo) < 0) lo -= 4 * (hi - lo); while (fn(hi) > 0) hi += 4 * (hi - lo);
  return bis(fn, lo, hi);
}
module.exports = { logQ, logP, Q, qnormUpper, llStar, starFit, puniQ, puniP, puniLNP, scanMax, golden, bis };
// ---- cancellation-free "sum of q minus target" (added after the plateau finding) ----
// 1 - q for a conventional study: P(ycv < Y <= y) / P(Y > ycv) = -expm1(logQ(u) - logQ(ucv)); for a replication: Phi(u).
function qParts(y, se, zcv, mu, conv) {
  const u = (y - mu) / se;
  if (conv === false || conv === 0) return { q: Math.exp(logQ(u)), c: Math.exp(logP(u)) };
  const l = logQ(u) - logQ(zcv - mu / se);
  return { q: Math.exp(l), c: -Math.expm1(l) };
}
// sum q - target, with every q above 1/2 entered as 1 - (its complement): the whole numbers are summed apart
function sumQStable(yi, sei, zcv, mu, target, conv) {
  let small = 0, big = 0, nBig = 0;
  for (let i = 0; i < yi.length; i++) { const p = qParts(yi[i], sei[i], zcv, mu, conv ? conv[i] : true); if (p.q <= 0.5) small += p.q; else { big += p.c; nBig++; } }
  return (nBig - target) + small - big;
}
function rootStable(yi, sei, zcv, target, conv) {
  const U = Math.max(...sei), fn = (m) => sumQStable(yi, sei, zcv, m, target, conv);
  let lo = Math.min(...yi) - U, hi = Math.max(...yi) + U; while (fn(lo) > 0) lo -= 4 * (hi - lo); while (fn(hi) < 0) hi += 4 * (hi - lo);
  return bis(fn, lo, hi);
}
Object.assign(module.exports, { qParts, sumQStable, rootStable });
