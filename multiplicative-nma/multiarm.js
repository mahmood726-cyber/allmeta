/* multiarm.js: multiplicative-heterogeneity network meta-analysis for networks with multi-arm studies.
 *
 * Model (Xu, Biom J 2026, doi:10.1002/bimj.70202): y ~ N(Xd, phi V). V is block-diagonal; a study with k arms contributes
 * k - 1 contrasts with their exact covariance. The estimates are the common-effect ones; Var = phi (X'V^-1 X)^-1 with
 * phi = max(1, Q / df). The additive model is y ~ N(Xd, V + tau2 D), D having 1 on the diagonal and 1/2 between contrasts
 * of one study. Delta AIC = AIC(multiplicative) - AIC(additive), both at the plug-in estimates of the paper (phi above,
 * DerSimonian-Laird tau2); negative favours the multiplicative model.
 *
 * Every study must give all k(k - 1)/2 contrasts: the arm variances, and with them the covariances, follow from the k(k - 1)/2
 * standard errors. The likelihood does not depend on which arm is taken as the base (the change of base has determinant +-1).
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.AlmMultiplicativeMultiarm = api;
})(this, function () {
  'use strict';
  const sum = (a) => a.reduce((s, x) => s + x, 0);

  // lower Cholesky factor; throws when the matrix is not positive definite
  function chol(A, what) {
    const n = A.length, L = A.map((r) => r.map(() => 0));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 1e-12 * A[i][i])) throw new Error(what); L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    return L;
  }
  const forward = (L, b) => { const x = []; for (let i = 0; i < b.length; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x.push(s / L[i][i]); } return x; };
  function invert(A, what) {
    const n = A.length, L = chol(A, what), C = A.map((_, j) => forward(L, A.map((__, i) => +(i === j))));   // C[j] = column j of L^-1
    return A.map((_, i) => A.map((__, j) => { let s = 0; for (let k = Math.max(i, j); k < n; k++) s += C[i][k] * C[j][k]; return s; }));
  }

  // rows: [{ study, trtA, trtB, yi (B minus A), sei }] -> one block per study: arms, contrasts against the first arm, covariance
  function blocks(rows) {
    const by = new Map();
    for (const r of rows) {
      if (!Number.isFinite(r.yi) || !(r.sei > 0) || !Number.isFinite(r.sei) || r.trtA === r.trtB) throw new Error(`Study ${r.study}: unusable contrast.`);
      if (!by.has(r.study)) by.set(r.study, []);
      by.get(r.study).push(r);
    }
    return [...by].map(([study, rs]) => {
      const arms = [...new Set(rs.flatMap((r) => [r.trtA, r.trtB]))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), k = arms.length;
      const y = new Map(), v = new Map(), key = (i, j) => i + ',' + j;
      for (const r of rs) {
        let i = arms.indexOf(r.trtA), j = arms.indexOf(r.trtB), s = 1;
        if (i > j) { [i, j] = [j, i]; s = -1; }
        if (y.has(key(i, j))) throw new Error(`Study ${study} gives ${r.trtA} vs ${r.trtB} more than once.`);
        y.set(key(i, j), s * r.yi); v.set(key(i, j), r.sei * r.sei);
      }
      if (y.size !== k * (k - 1) / 2) throw new Error(`Study ${study} has ${k} treatments but not every pair of them: enter all ${k * (k - 1) / 2} contrasts.`);
      if (k === 2) return { study, arms, y: [y.get('0,1')], V: [[v.get('0,1')]] };
      // least squares over all pairs: arm means (sum 0) and arm variances; exact when the contrasts are consistent
      const Y = (i, j) => (i === j ? 0 : i < j ? y.get(key(i, j)) : -y.get(key(j, i))), W = (i, j) => (i === j ? 0 : v.get(i < j ? key(i, j) : key(j, i)));
      const mean = arms.map((_, i) => -sum(arms.map((__, j) => Y(i, j))) / k);
      const total = sum([...v.values()]) / (k - 1), arm = arms.map((_, i) => (sum(arms.map((__, j) => W(i, j))) - total) / (k - 2));
      const big = Math.sqrt(Math.max(...v.values()));
      for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
        if (Math.abs(mean[j] - mean[i] - Y(i, j)) > 0.02 * big) throw new Error(`Study ${study}: its contrasts do not add up (${arms[i]}, ${arms[j]} against the other arms).`);
        if (Math.abs(Math.sqrt(Math.max(0, arm[i] + arm[j])) - Math.sqrt(W(i, j))) > 0.02 * big) throw new Error(`Study ${study}: its standard errors do not fit together.`);
      }
      if (arm.some((x) => !(x > 0))) throw new Error(`Study ${study}: its standard errors do not fit together (an arm would have a negative variance).`);
      const idx = arms.slice(1).map((_, i) => i + 1);
      return { study, arms, y: idx.map((j) => mean[j] - mean[0]), V: idx.map((i) => idx.map((j) => arm[0] + (i === j ? arm[i] : 0))) };
    });
  }

  // generalised least squares with block covariance f V + tau2 D
  function gls(B, pos, p, f, tau2) {
    const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0), white = [];
    let logdet = 0;
    for (const s of B) {
      const L = chol(s.V.map((r, i) => r.map((x, j) => f * x + tau2 * (i === j ? 1 : 0.5))), `Study ${s.study}: its standard errors do not fit together.`);
      logdet += 2 * sum(L.map((r, i) => Math.log(r[i])));
      const col = new Map();   // whitened design columns, sparse
      const add = (t, sign, i) => { const c = pos.get(t); if (c === undefined) return; if (!col.has(c)) col.set(c, s.y.map(() => 0)); col.get(c)[i] += sign; };
      s.y.forEach((_, i) => { add(s.arms[i + 1], 1, i); add(s.arms[0], -1, i); });
      const cols = [...col].map(([c, x]) => [c, forward(L, x)]), y = forward(L, s.y);
      for (const [c, x] of cols) { b[c] += sum(x.map((q, i) => q * y[i])); for (const [d, z] of cols) A[c][d] += sum(x.map((q, i) => q * z[i])); }
      white.push([cols, y, L]);
    }
    const cov = invert(A, 'The network is not connected or cannot be fitted.'), beta = cov.map((r) => sum(r.map((x, j) => x * b[j])));
    const Q = sum(white.map(([cols, y]) => sum(y.map((q, i) => (q - sum(cols.map(([c, x]) => x[i] * beta[c]))) ** 2))));
    return { beta, cov, Q, logdet, white };
  }

  function connected(B, treatments) {
    const up = new Map(treatments.map((t) => [t, t])), find = (a) => { while (up.get(a) !== a) a = up.get(a); return a; };
    for (const s of B) for (const a of s.arms.slice(1)) up.set(find(a), find(s.arms[0]));
    return new Set(treatments.map(find)).size === 1;
  }

  // tr(P D) at tau2 = 0: the denominator of the DerSimonian-Laird estimator, P = W - W X (X'WX)^-1 X'W
  function trPD(B, fe) {
    let t = 0;
    B.forEach((s, q) => {
      const [cols, , L] = fe.white[q], m = s.y.length;
      const K = s.y.map((_, j) => forward(L, s.y.map((__, i) => (i === j ? 1 : 0.5))));     // L^-1 D, by column
      const R = s.y.map((_, i) => forward(L, K.map((c) => c[i])));                          // L^-1 D L^-T
      for (let i = 0; i < m; i++) t += R[i][i];
      for (const [c, x] of cols) for (const [d, z] of cols) t -= fe.cov[c][d] * sum(x.map((u, i) => sum(z.map((w, j) => u * R[i][j] * w))));
    });
    return t;
  }

  // Paule-Mandel tau2: Q(tau2) = df
  function pauleMandel(q, df, start) {
    if (!(df > 0) || q(0) <= df) return 0;
    let lo = 0, hi = start;
    for (let i = 0; q(hi) > df; i++) { if (i > 200) throw new Error('No Paule-Mandel tau2 found.'); lo = hi; hi *= 2; }
    for (let i = 0; i < 200 && hi - lo > 1e-15 * hi; i++) { const m = (lo + hi) / 2; if (q(m) > df) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  // { t, value } at the smallest value of h(t) over t >= 0: doubling grid, then golden section between the neighbours of the best grid point
  function minimum(h, top) {
    const g = [0];
    for (let t = 2 ** -30; t < 2 * top; t *= 2) g.push(t);
    const v = g.map(h);
    let i = 0;
    v.forEach((x, j) => { if (x < v[i]) i = j; });
    let lo = g[Math.max(0, i - 1)], hi = g[Math.min(g.length - 1, i + 1)], best = { t: g[i], value: v[i] };
    const keep = (t, x) => { if (x < best.value) best = { t, value: x }; };
    const r = (Math.sqrt(5) - 1) / 2;
    let a = hi - r * (hi - lo), b = lo + r * (hi - lo), ha = h(a), hb = h(b);
    for (let k = 0; k < 100 && hi - lo > 1e-9 * hi; k++) {
      keep(a, ha); keep(b, hb);
      if (ha < hb) { hi = b; b = a; hb = ha; a = hi - r * (hi - lo); ha = h(a); } else { lo = a; a = b; ha = hb; b = lo + r * (hi - lo); hb = h(b); }
    }
    keep(a, ha); keep(b, hb);
    return v[0] - best.value > 1e-9 ? best : { t: 0, value: v[0] }; // a gain of rounding size is no gain: stay at exactly 0
  }

  function fit(rows, options) {
    const o = options || {}, B = blocks(rows), all = [...new Set(B.flatMap((s) => s.arms))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const reference = o.reference === undefined ? all[0] : o.reference;
    if (!all.includes(reference)) throw new Error(`${reference} is not in the network.`);
    if (!connected(B, all)) throw new Error('The network is not connected.');
    // work in units of a typical standard error, so that nothing depends on the units of the data
    const u = 2 ** Math.round(Math.log2(Math.sqrt(sum(B.map((s) => s.V[0][0])) / B.length)));
    const S = B.map((s) => ({ ...s, y: s.y.map((x) => x / u), V: s.V.map((r) => r.map((x) => x / u / u)) }));
    const others = all.filter((t) => t !== reference), pos = new Map(others.map((t, i) => [t, i])), p = others.length;
    const n = sum(S.map((s) => s.y.length)), df = n - p, fe = gls(S, pos, p, 1, 0), est = df > 0;
    const phiRaw = est ? fe.Q / df : null, phi = est ? Math.max(1, phiRaw) : null;
    const tau2 = est ? Math.max(0, (fe.Q - df) / trPD(S, fe)) : null, tau2PM = est ? pauleMandel((t) => gls(S, pos, p, 1, t).Q, df, fe.Q / df) : null;
    // -2 log L without the constant, which cancels
    const m2 = (g) => g.logdet + g.Q, dev = (f, t) => m2(gls(S, pos, p, f, t));
    const re = est ? gls(S, pos, p, 1, tau2) : null;
    const phiML = fe.Q / n, cst = n * Math.log(2 * Math.PI) + 2 * n * Math.log(u) + 2 * (p + 1);
    const ml = est ? minimum((t) => dev(1, t), 1024 * Math.max(1, tau2PM)) : null;
    const aicAdditive = est ? ml.value + cst : null, aicMultiplicative = est && phiML > 0 ? dev(phiML, 0) + cst : null;
    const effects = {};
    others.forEach((t, i) => {
      const seCommon = Math.sqrt(fe.cov[i][i]) * u;
      effects[t] = { estimate: fe.beta[i] * u, seCommon, se: seCommon * Math.sqrt(phi === null ? 1 : phi),
        random: re ? { estimate: re.beta[i] * u, se: Math.sqrt(re.cov[i][i]) * u } : null };
    });
    return { reference, treatments: all, effects, Q: fe.Q, df, n, p, phi, phiRaw, phiML, tau2: est ? tau2 * u * u : null, tau2PM: est ? tau2PM * u * u : null, tau2ML: est ? ml.t * u * u : null,
      dAIC: est ? dev(phi, 0) - m2(re) : null,
      // the page's own convention: additive minus multiplicative, both at maximum likelihood (phi not limited to >= 1)
      aicAdditive, aicMultiplicative, dAICpage: aicMultiplicative === null ? null : aicAdditive - aicMultiplicative, studies: B.length, multiarm: B.filter((s) => s.arms.length > 2).map((s) => s.study) };
  }

  // ---- page side ----
  // the result in the shape and with the conventions of shared/multiplicative-nma.js: phi = Q/df without the limit at 1, t
  // intervals on df, Paule-Mandel tau2 shown; the AIC uses the maximum-likelihood phi and tau2, not the ones shown
  function pageFit(rows, treatments, level) {
    try {
      const f = fit(rows, { reference: treatments[0] }), z = 1.959963984540054, phi = f.df > 0 ? f.phiRaw : 1, lev = level || 0.95;
      const core = typeof window !== 'undefined' ? window.AlmMaCore : null, t = core && core._qt && f.df > 0 ? core._qt(1 - (1 - lev) / 2, f.df) : z;
      const effects = { [f.reference]: { vs: f.reference, estimate: 0, seFE: 0, se: 0, ciLo: 0, ciHi: 0 } };
      for (const [k, e] of Object.entries(f.effects)) {
        const se = e.seCommon * Math.sqrt(phi);
        effects[k] = { vs: f.reference, estimate: e.estimate, seFE: e.seCommon, se, ciLo: e.estimate - t * se, ciHi: e.estimate + t * se };
      }
      const d = f.dAICpage;
      return { ok: true, model: 'multiplicative', treatments, reference: f.reference, effects, Q: f.Q, df: f.df, phi,
        I2: f.df > 0 && f.Q > 0 ? Math.max(0, (f.Q - f.df) / f.Q) : 0, n: f.n, p: f.p, level: lev, tCrit: t,
        additive: { tau2: f.tau2PM, tau2ML: f.tau2ML, aic: f.aicAdditive }, multiplicative: { phi, phiML: f.phiML, aic: f.aicMultiplicative }, aicDiff: d,
        prefer: f.df === 0 ? 'not-estimable' : d === null ? 'degenerate' : d >= 2 ? 'multiplicative' : d <= -2 ? 'additive' : 'comparable' };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  // R script: netmeta common-effect fit, standard errors times sqrt(Q / df), compared with the page
  function rCode(rows, page) {
    const q = (x) => JSON.stringify(String(x)), v = (a) => `c(${a.join(', ')})`, t = page.treatments.filter((x) => x !== page.reference);
    return ['# Multiplicative-heterogeneity network meta-analysis with multi-arm studies (Xu 2026, doi:10.1002/bimj.70202).',
      '# netmeta gives the common-effect fit with the covariance of multi-arm studies; the standard errors are multiplied here by',
      '# sqrt(Q / df).', 'library(netmeta)',
      `d <- data.frame(study = ${v(rows.map((r) => q(r.study)))},`, `  t1 = ${v(rows.map((r) => q(r.trtB)))},`, `  t2 = ${v(rows.map((r) => q(r.trtA)))},`,
      `  TE = ${v(rows.map((r) => r.yi))},`, `  seTE = ${v(rows.map((r) => r.sei))})`,
      '# tolerances: entered effects and standard errors of a multi-arm study may be rounded',
      `m <- netmeta(TE, seTE, t1, t2, study, data = d, common = TRUE, random = FALSE, reference.group = ${q(page.reference)}, tol.multiarm = 0.02 * max(d$seTE), tol.multiarm.se = 0.02 * max(d$seTE))`,
      'phi <- if (m$df.Q > 0) m$Q / m$df.Q else 1', `trt <- ${v(t.map(q))}; ref <- ${q(page.reference)}`,
      'crit <- if (m$df.Q > 0) qt(0.975, m$df.Q) else qnorm(0.975)',
      'est <- m$TE.common[trt, ref]; se <- m$seTE.common[trt, ref] * sqrt(phi)',
      'print(data.frame(treatment = trt, estimate = est, se = se, lower = est - crit * se, upper = est + crit * se), row.names = FALSE)',
      'cat("Q", m$Q, "df", m$df.Q, "phi", phi, "\\n")',
      `est.page <- ${v(t.map((x) => page.effects[x].estimate))}`, `se.page <- ${v(t.map((x) => page.effects[x].se))}`,
      `ok <- abs(m$Q - ${page.Q}) < 1e-6 * max(1, m$Q) && m$df.Q == ${page.df} && all(abs(est - est.page) < 1e-6) && all(abs(se - se.page) < 1e-6)`,
      'if (ok) cat("Estimates, standard errors and Q agree with the page.\\n") else stop("The page and netmeta differ; entered values of a multi-arm study may be rounded.")', ''].join('\n');
  }
  let offered = null;
  function offerR(x) {
    offered = x;
    const p = document.getElementById('multiarm-r'), b = document.getElementById('btn-multiarm-r');
    if (!p || !b) return;
    p.hidden = !x;
    b.onclick = () => {
      if (!offered) return;
      const url = URL.createObjectURL(new Blob([rCode(offered.rows, offered.page)], { type: 'text/plain' })), a = document.createElement('a');
      a.href = url; a.download = 'multiplicative-nma-multiarm.R'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 0);
    };
  }

  return { fit, blocks, pageFit, rCode, offerR };
});
