/* Influence analyses of "designs" for inconsistency in network meta-analysis (binary outcomes, log odds ratio).
 * Method: Sasaki K, Noma H. Influence analyses of "designs" for evaluating inconsistency in network meta-analysis.
 *   Stat Med 2026, doi:10.1002/sim.70614 (arXiv 2406.16485, CC BY-NC-ND: nothing is copied from it into this repository).
 * Implemented from the paper's description only (no authors' code was found or read). Leave-one-design-out analysis with four
 *   influence measures: averaged studentized residual (psi), MDFFITS, phi = tau2(-Td)/tau2, xi = I2(-Td)/I2; the Wald test of
 *   design Td against the rest (W); and parametric-bootstrap O-values (Algorithms 1-4).
 * Model: multivariate random-effects NMA on log OR vs a reference treatment, equal tau2, correlation 0.5, REML for tau2.
 *   Studies without the reference arm get pseudo-data (0.001 events in 0.01 patients) as in the paper.
 * O-value: the paper prints O = mean(I(stat <= stat*)), the upper-tail share, for psi and says the others are defined similarly; psi, MDFFITS
 *   and W follow it. Choices that are mine, not the paper's: the lower-tail share P(stat* <= stat) for phi and xi, because there small values
 *   (heterogeneity falls when the design is left out) are the sign of inconsistency; phi and xi are 0/0 when the whole network shows no
 *   heterogeneity, so no O-value is given then, and a bootstrap sample with 0/0 counts as "no change" (1); tau2 is set to 0 for a design-only
 *   fit with one study (REML is flat there). Designs whose treatments are not joined to each other by the remaining studies are skipped.
 * Existing R: netmeta::decomp.design (global design-by-treatment test) and netsplit (side-splitting) give tests; no package was found
 *   that gives these influence measures.
 */
(function (global) {
  'use strict';
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function inv(A) { const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]); for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i]; if (!d) throw new Error('singular'); for (let j = 0; j < 2 * n; j++) M[i][j] /= d; for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[i][j]; } } return M.map(r => r.slice(n)); }
  function logdet(A) { const n = A.length, M = A.map(r => r.slice()); let s = 0; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; if (!M[p][i]) return -Infinity; if (p !== i) [M[i], M[p]] = [M[p], M[i]]; s += Math.log(Math.abs(M[i][i])); for (let r = i + 1; r < n; r++) { const f = M[r][i] / M[i][i]; for (let j = i; j < n; j++) M[r][j] -= f * M[i][j]; } } return s; }
  function chol(A) { const n = A.length, L = Array.from({ length: n }, () => Array(n).fill(0)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-300)) : s / L[j][j]; } return L; }
  function lgamma(z) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953]; let y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t); let s = 1.000000000190015; for (let j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / z); }
  function chi2Sf(x, k) { if (!(x > 0)) return 1; const a = k / 2, xx = x / 2; let s = 1 / a, t = 1 / a; for (let n = 1; n < 1000; n++) { t *= xx / (a + n); s += t; if (t < 1e-16 * s) break; } return Math.max(0, 1 - Math.exp(-xx + a * Math.log(xx) - lgamma(a)) * s); }
  const quad = (r, Vi) => { let s = 0; for (let i = 0; i < r.length; i++) for (let j = 0; j < r.length; j++) s += r[i] * Vi[i][j] * r[j]; return s; };
  const lo = (d, n) => Math.log(d / (n - d)), vr = (d, n) => 1 / d + 1 / (n - d);

  // Input: [{study, arms:[{trt, d, n}]}]. Output: network object with contrast data vs `ref`.
  function buildNetwork(data, ref) {
    if (!Array.isArray(data) || data.length < 3) throw new RangeError('nmaDesignInfluence: need at least 3 studies');
    const trts = [...new Set(data.flatMap(s => s.arms.map(a => a.trt)))];
    if (!ref) ref = trts.includes('Placebo') ? 'Placebo' : trts.slice().sort()[0];
    if (!trts.includes(ref)) throw new RangeError('nmaDesignInfluence: reference treatment not in data');
    // connected component of the reference
    const comp = new Set([ref]); let grew = true;
    while (grew) { grew = false; for (const s of data) { const names = s.arms.map(a => a.trt); if (names.some(t => comp.has(t)) && names.some(t => !comp.has(t))) { names.forEach(t => comp.add(t)); grew = true; } } }
    const dropped = data.filter(s => !s.arms.some(a => comp.has(a.trt))).map(s => s.study);
    const others = trts.filter(t => t !== ref && comp.has(t)).sort(), tIdx = new Map(others.map((t, i) => [t, i]));
    const studies = [];
    for (const s of data) {
      if (!s.arms.some(a => comp.has(a.trt))) continue;
      if (new Set(s.arms.map(a => a.trt)).size !== s.arms.length) throw new RangeError('nmaDesignInfluence: study ' + s.study + ' has the same treatment in two arms');
      if (s.arms.length < 2) throw new RangeError('nmaDesignInfluence: study ' + s.study + ' needs at least 2 arms');
      const arms = s.arms.map(a => { if (!Number.isFinite(a.d) || !Number.isFinite(a.n) || a.d < 0 || !(a.n > 0) || a.d > a.n) throw new RangeError('nmaDesignInfluence: bad counts in ' + s.study); const z = a.d === 0 || a.d === a.n; return { t: a.trt, d: a.d + (z ? 0.5 : 0), n: a.n + (z ? 1 : 0) }; });
      const rf = arms.find(a => a.t === ref), hasRef = !!rf, r = hasRef ? { l: lo(rf.d, rf.n), v: vr(rf.d, rf.n) } : { l: lo(0.001, 0.01), v: vr(0.001, 0.01) };
      const oth = arms.filter(a => a.t !== ref), Y = oth.map(a => lo(a.d, a.n) - r.l), S = oth.map((a, i) => oth.map((b, j) => (i === j ? vr(a.d, a.n) : 0) + r.v));
      const k = oth.length, C = hasRef ? oth.map((_, i) => oth.map((_, j) => +(i === j))) : oth.slice(1).map((_, i) => oth.map((_, j) => j === 0 ? -1 : (j === i + 1 ? 1 : 0)));
      studies.push({ study: s.study, trts: arms.map(a => a.t), design: arms.map(a => a.t).sort().join(' vs '), idx: oth.map(a => tIdx.get(a.t)), Y, S, C, hasRef, k });
    }
    return { studies, others, ref, dropped };
  }
  // Are these treatments joined to each other by the studies in st?
  function joined(st, trts) {
    const seen = new Set([trts[0]]); let grew = true;
    while (grew) { grew = false; for (const s of st) if (s.trts.some(t => seen.has(t)) && s.trts.some(t => !seen.has(t))) { s.trts.forEach(t => seen.add(t)); grew = true; } }
    return trts.every(t => seen.has(t));
  }
  const activeOf = st => [...new Set(st.flatMap(s => s.idx))].sort((a, b) => a - b);
  function gls(st, tau2, p) {
    const A = Array.from({ length: p }, () => Array(p).fill(0)), b = Array(p).fill(0); let lds = 0;
    const Ws = st.map(s => { const V = s.S.map((r, i) => r.map((x, j) => x + (i === j ? tau2 : tau2 / 2))), W = inv(V); lds += logdet(V); for (let i = 0; i < s.idx.length; i++) for (let j = 0; j < s.idx.length; j++) { A[s.idx[i]][s.idx[j]] += W[i][j]; b[s.idx[i]] += W[i][j] * s.Y[j]; } return W; });
    return { A, b, lds, Ws };
  }
  function fitAt(st, tau2, p) { const ix = activeOf(st), F = gls(st, tau2, p), Ar = ix.map(i => ix.map(j => F.A[i][j])), V = inv(Ar), mu = Array(p).fill(NaN); ix.forEach((i, a) => { mu[i] = ix.reduce((s, j, c) => s + V[a][c] * F.b[j], 0); }); return { mu, V, ix, F, Ar }; }
  function reml(st, p, forceZero) {
    const f = t2 => { const m = fitAt(st, t2, p); let q = 0; st.forEach((s, si) => { const r = s.Y.map((y, i) => y - m.mu[s.idx[i]]); q += quad(r, m.F.Ws[si]); }); return m.F.lds + q + logdet(m.Ar); };
    let t2 = 0;
    if (!forceZero && st.length > 1) { let a = 0, b = 1; while (b < 1e4 && f(b) < f(b / 2)) b *= 4; let g = (Math.sqrt(5) - 1) / 2, c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d); for (let i = 0; i < 60; i++) { if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } } t2 = (a + b) / 2; if (t2 < 1e-8 || f(0) <= f(t2)) t2 = 0; }
    return Object.assign({ tau2: t2 }, fitAt(st, t2, p));
  }
  function i2Of(st, R, p) { const F0 = fitAt(st, 0, p), q = R.ix.length, Rr2 = Math.exp((logdet(R.V) - logdet(F0.V)) / q); return Math.max(0, (Rr2 - 1) / Rr2); }
  const sub = (V, ixs, a, b) => V[ixs.indexOf(a)][ixs.indexOf(b)];
  function oneDesign(st, d, p, full) {
    const Td = st.filter(s => s.design === d), rest = st.filter(s => s.design !== d), comps = activeOf(Td);
    const ra = activeOf(rest);
    if (!rest.length || comps.some(i => ra.indexOf(i) < 0) || !joined(rest, Td[0].trts)) return null;
    // Without a real path the pseudo-data would still give an estimate, with a variance near 1000, and the design would look harmless.
    let loo; try { loo = reml(rest, p); } catch (e) { return null; }
    const out = { design: d, studies: Td.map(s => s.study), nStudies: Td.length };
    // psi
    let sum = 0;
    for (const s of Td) { const k = s.idx.length, Vs = s.S.map((r, i) => r.map((x, j) => x + (i === j ? loo.tau2 : loo.tau2 / 2 ) + sub(loo.V, loo.ix, s.idx[i], s.idx[j]))); const r = s.Y.map((y, i) => y - loo.mu[s.idx[i]]); const C = s.C, pi = C.length; const Cr = C.map(row => row.reduce((a, c, j) => a + c * r[j], 0)); const CV = C.map(ra_ => C.map(rb => { let a = 0; ra_.forEach((c, i) => rb.forEach((c2, j) => { if (c && c2) a += c * c2 * Vs[i][j]; })); return a; })); sum += quad(Cr, inv(CV)) / pi; }
    out.psi = sum / Td.length;
    // contrast matrix for the design on the component scale
    const hasRef = Td[0].hasRef, cm = hasRef ? comps.map((_, i) => comps.map((_, j) => +(i === j))) : comps.slice(1).map((_, i) => comps.map((_, j) => j === 0 ? -1 : (j === i + 1 ? 1 : 0)));
    const pd = cm.length, pick = (mu) => cm.map(row => row.reduce((a, c, j) => a + c * mu[comps[j]], 0));
    const cov = (V, ixs) => cm.map(ra_ => cm.map(rb => { let a = 0; ra_.forEach((c, i) => rb.forEach((c2, j) => { if (c && c2) a += c * c2 * sub(V, ixs, comps[i], comps[j]); })); return a; }));
    const dm = pick(full.mu).map((x, i) => x - pick(loo.mu)[i]);
    out.mdffits = quad(dm, inv(cov(loo.V, loo.ix))) / pd;
    out.phi = full.tau2 > 0 ? loo.tau2 / full.tau2 : NaN;
    const Rl = loo; out.xi = full.i2 > 0 ? i2Of(rest, Rl, p) / full.i2 : NaN;
    // Wald test, design only vs rest
    const a = reml(Td, p, Td.length === 1), e1 = pick(a.mu), e2 = pick(loo.mu), V1 = cov(a.V, a.ix), V2 = cov(loo.V, loo.ix), dd = e1.map((x, i) => x - e2[i]);
    out.W = quad(dd, inv(V1.map((r, i) => r.map((x, j) => x + V2[i][j])))); out.df = pd; out.pWald = chi2Sf(out.W, pd);
    out.estDesign = e1; out.estRest = e2; out.tau2Rest = loo.tau2;
    return out;
  }
  function analyse(st, p) {
    const full = reml(st, p); full.i2 = i2Of(st, full, p);
    const designs = [...new Set(st.map(s => s.design))], res = [];
    for (const d of designs) { const r = oneDesign(st, d, p, full); if (r) res.push(r); else res.push({ design: d, skipped: 'design not joined to the rest after removal, or no studies left' }); }
    return { full, designs: res };
  }
  const STATS = ['psi', 'mdffits', 'W', 'phi', 'xi'], LOWER = { phi: true, xi: true };
  function nmaDesignInfluence(data, opts) {
    opts = opts || {};
    const net = buildNetwork(data, opts.ref), st = net.studies, p = net.others.length, B = opts.B === undefined ? 0 : opts.B;
    const obs = analyse(st, p), out = { ref: net.ref, treatments: net.others, droppedStudies: net.dropped, tau: Math.sqrt(obs.full.tau2), i2: obs.full.i2, mu: net.others.map((t, i) => ({ trt: t, logOR: obs.full.mu[i], or: Math.exp(obs.full.mu[i]) })), designs: obs.designs };
    if (B > 0) {
      const rand = rng(opts.seed === undefined ? 1 : opts.seed), norm = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      const Ls = st.map(s => chol(s.S.map((r, i) => r.map((x, j) => x + (i === j ? obs.full.tau2 : obs.full.tau2 / 2)))));
      const ok = obs.designs.filter(r => !r.skipped), cnt = new Map(ok.map(r => [r.design, { psi: 0, mdffits: 0, W: 0, phi: 0, xi: 0, n: 0 }]));
      for (let b = 0; b < B; b++) {
        const sb = st.map((s, i) => { const z = s.idx.map(() => norm()), e = Ls[i].map(row => row.reduce((a, c, j) => a + c * z[j], 0)); return Object.assign({}, s, { Y: s.idx.map((t, j) => obs.full.mu[t] + e[j]) }); });
        let ob; try { ob = analyse(sb, p); } catch (e) { continue; }
        ob.designs.forEach(r => { const o = ok.find(x => x.design === r.design); if (!o || r.skipped) return; const c = cnt.get(r.design); c.n++; for (const k of STATS) { const v = LOWER[k] && !Number.isFinite(r[k]) ? 1 : r[k], x = o[k]; if (!Number.isFinite(v) || !Number.isFinite(x)) continue; if (LOWER[k] ? v <= x : v >= x) c[k]++; } });
      }
      ok.forEach(o => { const c = cnt.get(o.design); o.O = {}; for (const k of STATS) o.O[k] = c.n && Number.isFinite(o[k]) ? c[k] / c.n : NaN; o.pBoot = o.O.W; o.B = c.n; });
    }
    return out;
  }
  const api = { nmaDesignInfluence, _buildNetwork: buildNetwork, _chi2Sf: chi2Sf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmNmaDesignInfluence = api;
})(typeof window !== 'undefined' ? window : globalThis);
