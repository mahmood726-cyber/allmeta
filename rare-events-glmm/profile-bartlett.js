/* rare-events-glmm/profile-bartlett.js — profile-likelihood intervals with a simplified Bartlett correction for the
 * CM.EL model (hypergeometric-normal: the exact conditional likelihood, random log odds ratio ~ N(theta, tau2)).
 *
 * Statistic: T(b) = 2 [ sup l(theta, tau2) - sup_{tau2} l(b, tau2) ];  interval: { b : T(b) / (1 + 2 C(b)) <= chi2_1 }.
 *   published C  = S3 / (S1 S2)                    Hanada & Sugimoto 2026, Biometrics, 10.1093/biomtc/ujag148 (from Noma 2011)
 *   corrected C  = S3 / (S1 S2) - S2 / (4 S1^2)    Michael 2026, arXiv 2606.14837, Proposition 1 (c = 1 + 2C)
 *   Sr = sum_k w_k^r, w_k = 1 / (sigma2_k + tau2~(b)), tau2~(b) = the maximum-likelihood tau2 with theta fixed at b.
 *
 * What is ours, not the papers': sigma2_k. Given its margins a 2x2 table is a one-parameter exponential family in the
 * log odds ratio x (Fisher's noncentral hypergeometric), so it is a study of the paper's model (3) with canonical link;
 * the variance of the study estimate is 1 / I_k. The usual plug-in I_k at the study's own estimate is 0 when a cell is
 * zero, so I_k is evaluated at x = b, the value being tested: I_k = Var(count | margins, x = b), finite for every
 * informative table and needing no +0.5. A table whose margins fix the count carries no information (w = 0, l = 0).
 *
 * All sums over the count are exact (terms below 1e-20 of the largest dropped). The study log-likelihood is held as a
 * table in x (exact values at the nodes, computed when first needed; cubic Hermite between nodes, used only for very small
 * tau) and integrated over N(theta, tau2) by the trapezoid rule.
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const G = node ? require('../shared/rare-events-glmm.js') : root.AlmRareEventsGLMM;
  const P = {};
  const LN_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
  const FAR = 60;                    // |theta| beyond this is reported as no finite limit

  // One table: support, relative log coefficients, lazy node table.
  P.table = function (s) {
    const m1 = s.a + s.c, lo = Math.max(0, m1 - s.n2), hi = Math.min(s.n1, m1), lc = new Float64Array(hi - lo + 1);
    for (let x = lo; x < hi; x++) lc[x - lo + 1] = lc[x - lo] + Math.log((s.n1 - x) / (x + 1)) + Math.log((m1 - x) / (s.n2 - m1 + x + 1));
    const T = { a: s.a, lo, hi, lc, informative: hi > lo, atLo: s.a === lo, atHi: s.a === hi, nodes: new Map() };
    T.v = Math.min(m1, s.n1 + s.n2 - m1, s.n1, s.n2) / 4 + 0.25;      // bound on the count variance at any log odds ratio
    T.h = Math.min(0.05, 0.25 / Math.sqrt(T.v));
    return T;
  };
  // log-likelihood of the observed count at log odds ratio x, its slope, and the information (count variance).
  P.exact = function (T, x) {
    const lc = T.lc, n = lc.length;
    if (n === 1) return { l: 0, d: 0, v: 0 };
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (lc[mid + 1] - lc[mid] + x > 0) lo = mid + 1; else hi = mid; }
    const ib = lo, best = lc[ib] + ib * x;
    let s0 = 0, s1 = 0, s2 = 0, i, t, e, v;
    for (i = ib; i < n; i++) { t = lc[i] + i * x - best; if (t < -46) break; e = Math.exp(t); v = i - ib; s0 += e; s1 += e * v; s2 += e * v * v; }
    for (i = ib - 1; i >= 0; i--) { t = lc[i] + i * x - best; if (t < -46) break; e = Math.exp(t); v = i - ib; s0 += e; s1 += e * v; s2 += e * v * v; }
    const m = s1 / s0, j = T.a - T.lo;
    return { l: lc[j] + j * x - best - Math.log(s0), d: j - ib - m, v: Math.max(0, s2 / s0 - m * m) };
  };
  function nodeAt(T, i) { let q = T.nodes.get(i); if (!q) { q = P.exact(T, i * T.h); T.nodes.set(i, q); } return q; }
  function ll(T, x) {
    const u = x / T.h, i = Math.floor(u), t = u - i, p = nodeAt(T, i), q = nodeAt(T, i + 1), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p.l + (t3 - 2 * t2 + t) * T.h * p.d + (3 * t2 - 2 * t3) * q.l + (t3 - t2) * T.h * q.d;
  }
  // -log of one study's likelihood integrated over x ~ N(b, tau^2). The log integrand is concave, so it is summed outwards
  // from its mode until terms are below e^-40 of the largest. Trapezoid rule: the likelihood is analytic for |Im x| < pi and
  // its curvature is at most T.v, so a step of 0.8 / sqrt(T.v + 1 / tau^2) leaves an error of about e^-30. (Adaptive
  // Gauss-Hermite quadrature, as in the page engine, fails here: with theta far from the study estimates and a large tau
  // it was wrong by more than 50 log units.)
  function studyNll(T, b, tau) {
    if (!T.informative) return 0;
    if (!(tau > 0)) return -P.exact(T, b).l;
    const p2 = 1 / (tau * tau), want = 0.8 / Math.sqrt(T.v + p2), m = Math.floor(want / T.h), h = m >= 1 ? m * T.h : want;
    const val = i => { const x = i * h, d = x - b; return (m >= 1 ? nodeAt(T, i * m).l : ll(T, x)) - 0.5 * p2 * d * d; };
    let lo = Math.round(b / h), hi = lo, st = 1;                  // bracket the mode on the grid, then bisect the difference
    const up = i => val(i + 1) > val(i);
    if (up(lo)) { hi = lo + 1; while (up(hi)) { lo = hi; hi += st; st *= 2; } } else { lo = hi - 1; while (!up(lo)) { hi = lo; lo -= st; st *= 2; } }
    while (hi - lo > 1) { const c = (lo + hi) >> 1; if (up(c)) lo = c; else hi = c; }
    const top = val(hi); let s = 1;
    for (let i = hi + 1; ; i++) { const t = val(i) - top; if (t < -40) break; s += Math.exp(t); }
    for (let i = hi - 1; ; i--) { const t = val(i) - top; if (t < -40) break; s += Math.exp(t); }
    return -(top + Math.log(s * h / tau) - LN_SQRT_2PI);
  }
  P.nll = function (Ts, b, tau) { let s = 0; for (let k = 0; k < Ts.length; k++) s += studyNll(Ts[k], b, tau); return s; };

  // Bounded one-dimensional minimiser (golden section with parabolic steps, Brent 1973).
  function brentMin(f, a, b, tol) {
    const c = 0.3819660112501051; let x = a + c * (b - a), w = x, v = x, fx = f(x), fw = fx, fv = fx, d = 0, e = 0;
    for (let it = 0; it < 200; it++) {
      const m = 0.5 * (a + b), t1 = tol * Math.abs(x) + 1e-10, t2 = 2 * t1;
      if (Math.abs(x - m) <= t2 - 0.5 * (b - a)) break;
      let useG = true;
      if (Math.abs(e) > t1) {
        let r = (x - w) * (fx - fv), q = (x - v) * (fx - fw), p = (x - v) * q - (x - w) * r; q = 2 * (q - r);
        if (q > 0) p = -p; q = Math.abs(q); const e0 = e; e = d;
        if (!(Math.abs(p) >= Math.abs(0.5 * q * e0) || p <= q * (a - x) || p >= q * (b - x))) {
          d = p / q; const uu = x + d; if (uu - a < t2 || b - uu < t2) d = x < m ? t1 : -t1; useG = false;
        }
      }
      if (useG) { e = x < m ? b - x : a - x; d = c * e; }
      const u = Math.abs(d) >= t1 ? x + d : x + (d > 0 ? t1 : -t1), fu = f(u);
      if (fu <= fx) { if (u < x) b = x; else a = x; v = w; fv = fw; w = x; fw = fx; x = u; fx = fu; }
      else { if (u < x) a = u; else b = u; if (fu <= fw || w === x) { v = w; fv = fw; w = u; fw = fu; } else if (fu <= fv || v === x || v === w) { v = u; fv = fu; } }
    }
    return { x, f: fx };
  }
  // tau maximising the likelihood with theta fixed at b: grid on tau (the profile can have its best value at 0 or have
  // two modes), then Brent inside the best cell.
  P.constrainedTau = function (Ts, b) {
    const f = t => P.nll(Ts, b, t), g = [0, 0.05, 0.15, 0.35, 0.7, 1.2, 2, 3.2], vals = g.map(f);
    let j = 0; vals.forEach((v, i) => { if (v < vals[j]) j = i; });
    while (g[g.length - 1] < 1.7 * Math.abs(b) || (j === g.length - 1 && g[j] < 500)) {
      g.push(g[g.length - 1] * 1.6); vals.push(f(g[g.length - 1])); if (vals[vals.length - 1] < vals[j]) j = vals.length - 1;
    }
    const o = brentMin(f, g[Math.max(0, j - 1)], g[Math.min(g.length - 1, j + 1)], 1e-4);
    return vals[0] <= o.f + 1e-10 ? { tau: 0, nll: vals[0] } : { tau: o.x, nll: o.f };
  };
  P.correction = function (Ts, b, tau) {
    let s1 = 0, s2 = 0, s3 = 0;
    Ts.forEach(T => { const v = P.exact(T, b).v; if (!(v > 0)) return; const w = 1 / (1 / v + tau * tau); s1 += w; s2 += w * w; s3 += w * w * w; });
    const published = s1 > 0 && s2 > 0 ? s3 / (s1 * s2) : 1;     // no information at all at b: the single-study limit
    return { published, corrected: published - (s1 > 0 && s2 > 0 ? s2 / (4 * s1 * s1) : 0.25) };
  };
  P.divisor = function (c, kind) {
    if (kind === 'none') return 1;
    if (kind !== 'published' && kind !== 'corrected') throw Error('Unknown correction: ' + kind);
    return 1 + 2 * c[kind];
  };

  // Informative tables from page rows. Studies whose margins fix the count drop out by themselves.
  P.setup = function (rows) {
    const pr = G.prepare(rows);
    if (pr.rows.length !== rows.length) throw Error('Some rows are not valid 2x2 counts');
    const Ts = pr.studies.map(P.table).filter(T => T.informative);
    if (Ts.length < 2) throw Error('Need at least 2 studies that carry information on the odds ratio; found ' + Ts.length);
    return { Ts, pr, k: Ts.length, side: Ts.every(T => T.atLo) ? -1 : Ts.every(T => T.atHi) ? 1 : 0 };
  };
  // Unconstrained maximum. With complete separation the supremum of the likelihood is 1, at theta = -inf or +inf.
  P.maximum = function (S) {
    if (S.side) return { theta: S.side * Infinity, tau: 0, nll: 0 };
    let best = null, num = 0, den = 0;
    S.Ts.forEach(T => { const e = P.exact(T, 0); num += e.d; den += e.v; });
    const f = x => { const c = P.constrainedTau(S.Ts, x); if (!best || c.nll < best.nll) best = { theta: x, tau: c.tau, nll: c.nll }; return c.nll; };
    const b = Math.max(-5, Math.min(5, num / den)), f0 = f(b); let step = 0.5, lo = b - step, hi = b + step;
    const up = f(hi), dn = f(lo);
    if (up < f0 || dn < f0) {
      const dir = up < dn ? 1 : -1; let p = b, c = b + dir * step, fc = Math.min(up, dn);
      for (;;) { step *= 1.6; const n = c + dir * step, fn = f(n); if (fn >= fc || Math.abs(n) > FAR) { lo = Math.min(p, n); hi = Math.max(p, n); break; } p = c; c = n; fc = fn; }
    }
    brentMin(f, lo, hi, 1e-5);
    return best;
  };
  P.statistic = function (S, max, b) {
    const c = P.constrainedTau(S.Ts, b);
    return { T: Math.max(0, 2 * (c.nll - max.nll)), tau2: c.tau * c.tau, C: P.correction(S.Ts, b, c.tau) };
  };
  // Interval by inverting the statistic. A limit not reached by |theta| = 60 is returned as +/-Infinity.
  P.interval = function (S, max, crit, kind) {
    const g = b => { const s = P.statistic(S, max, b); return s.T / P.divisor(s.C, kind) - crit; };
    const limit = dir => {
      if (S.side === dir) return dir * Infinity;
      let inn = max.theta, step = 0.5;
      if (S.side) { inn = 0; for (let j = 1; g(inn) > 0; j *= 2) { inn += S.side * j; if (Math.abs(inn) > FAR) return NaN; } }
      let out = inn + dir * step;
      while (g(out) <= 0) { inn = out; step *= 1.6; out += dir * step; if (Math.abs(out) > FAR) return dir * Infinity; }
      let a = inn, b = out, fa = g(a), fb = g(b);
      for (let i = 0; i < 100 && Math.abs(b - a) > 1e-7; i++) {          // secant guarded by bisection
        let c = b - fb * (b - a) / (fb - fa);
        if (!(c > Math.min(a, b) && c < Math.max(a, b)) || i % 3 === 2) c = 0.5 * (a + b);
        const fc = g(c); if (fc <= 0) { a = c; fa = fc; } else { b = c; fb = fc; }
        if (Math.abs(fc) < 1e-9) return c;
      }
      return 0.5 * (a + b);
    };
    return { lo: limit(-1), hi: limit(1) };
  };
  // ---------------------------------------------------------------------------------------------
  // Analysis of page rows, R script and the opt-in panel. Nothing above the panel is changed by it.
  const Stats = node ? require('../shared/stats-qt.js') : root.AlmStats;
  P.analyse = function (rows, level) {
    const L = level === undefined ? 95 : Number(level);
    if (!Number.isFinite(L) || L < 50 || L >= 100) throw Error('Confidence level: type it in per cent, from 50 to below 100, e.g. 95');
    const S = P.setup(rows), max = P.maximum(S), z = Stats.qnorm(0.5 + L / 200), crit = z * z;
    const at0 = P.statistic(S, max, 0), out = { level: L, k: S.k, theta: max.theta, tau2: max.tau * max.tau, side: S.side,
      dropped: S.pr.dropped00_labels.slice(), T0: at0.T, tau2_0: at0.tau2, intervals: {} };
    for (const kind of ['none', 'published', 'corrected']) {
      const ci = P.interval(S, max, crit, kind), d = P.divisor(at0.C, kind);
      out.intervals[kind] = { lo: ci.lo, hi: ci.hi, divisor0: d, p0: Math.max(0, 1 - Stats.pchisq(at0.T / d, 1)) };
    }
    return out;
  };
  P.rScript = function (rows, r) {
    const vec = k => 'c(' + rows.map(x => x[k]).join(', ') + ')', num = x => x === Infinity ? 'Inf' : x === -Infinity ? '-Inf' : String(x), I = r.intervals;
    return [
      '# Profile-likelihood intervals with a simplified Bartlett correction, hypergeometric-normal model (CM.EL). Base R only.',
      '# Written separately from the page: 2001-point trapezoid integration, optimize() for tau, uniroot() for the limits.',
      '# Published C: Hanada & Sugimoto 2026 (doi 10.1093/biomtc/ujag148). Corrected C: Michael 2026 (arXiv 2606.14837).',
      '# Our step: sigma2_k = 1 / Var(count | margins) at the tested log OR, because the conditional model has no other plug-in',
      '# that is finite with a zero cell. Related R software (different corrections or models):',
      '#   barthgn (github.com/nomahi/barthgn): the same model; LRCI_mu_RE, LRCI_mu_RE_Bartlett (moment based), LRCI_mu_RE_bartbs (bootstrap)',
      '#   metaGLMM (CRAN): confint_SBC(correction = "corrected" or "noma") for unconditional binomial GLMMs',
      'ai <- ' + vec('events_T') + '; n1 <- ' + vec('n_T'),
      'ci <- ' + vec('events_C') + '; n2 <- ' + vec('n_C'),
      'level <- ' + r.level / 100,
      'page <- list(none = c(' + num(I.none.lo) + ', ' + num(I.none.hi) + '), published = c(' + num(I.published.lo) + ', ' + num(I.published.hi) + '), corrected = c(' + num(I.corrected.lo) + ', ' + num(I.corrected.hi) + '))',
      'm1 <- ai + ci; lo <- pmax(0, m1 - n2); hi <- pmin(n1, m1); use <- hi > lo   # a table whose margins fix the count is not informative',
      'ai <- ai[use]; ci <- ci[use]; n1 <- n1[use]; n2 <- n2[use]; m1 <- m1[use]; lo <- lo[use]; hi <- hi[use]; k <- length(ai)',
      'cnt <- lapply(seq_len(k), function(i) lo[i]:hi[i])',
      'lc <- lapply(seq_len(k), function(i) lchoose(n1[i], cnt[[i]]) + lchoose(n2[i], m1[i] - cnt[[i]]))',
      'll1 <- function(i, x) {                                  # log P(ai | margins, log OR = x), vectorised in x',
      '  e <- outer(cnt[[i]], x) + lc[[i]]; m <- apply(e, 2, max)',
      '  lc[[i]][ai[i] - lo[i] + 1] + ai[i] * x - m - log(colSums(exp(sweep(e, 2, m))))',
      '}',
      'info <- function(i, x) { p <- lc[[i]] + cnt[[i]] * x; p <- exp(p - max(p)); p <- p / sum(p); sum(p * cnt[[i]]^2) - sum(p * cnt[[i]])^2 }',
      'z <- seq(-9, 9, length.out = 2001); wz <- dnorm(z) * (z[2] - z[1])',
      'nll <- function(b, tau) -sum(vapply(seq_len(k), function(i) if (tau == 0) ll1(i, b) else { l <- ll1(i, b + tau * z); m <- max(l); m + log(sum(wz * exp(l - m))) }, 0))',
      'con <- function(b) {                                     # maximum over tau with the log OR fixed at b',
      '  g <- c(0, .05, .15, .35, .7, 1.2, 2, 3.2, 5, 8); while (max(g) < 1.7 * abs(b)) g <- c(g, 1.6 * max(g))',
      '  v <- vapply(g, function(t) nll(b, t), 0); j <- which.min(v)',
      '  o <- optimize(function(t) nll(b, t), c(g[max(1, j - 1)], g[min(length(g), j + 1)]), tol = 1e-5)',
      '  if (v[1] <= o$objective) c(0, v[1]) else c(o$minimum, o$objective)',
      '}',
      'side <- if (all(ai == lo)) -1 else if (all(ai == hi)) 1 else 0     # complete separation: estimate at -Inf or Inf',
      'if (side == 0) { b0 <- optimize(function(b) con(b)[2], c(-6, 6), tol = 1e-5); est <- b0$minimum; top <- b0$objective } else { est <- side * Inf; top <- 0 }',
      'div <- function(b, tau, kind) {',
      '  if (kind == "none") return(1)',
      '  w <- 1 / (1 / vapply(seq_len(k), info, 0, x = b) + tau^2)',
      '  1 + 2 * (sum(w^3) / (sum(w) * sum(w^2)) - if (kind == "corrected") sum(w^2) / (4 * sum(w)^2) else 0)',
      '}',
      'g <- function(b, kind) { s <- con(b); 2 * (s[2] - top) / div(b, s[1], kind) - qchisq(level, 1) }',
      'limit <- function(dir, kind) {',
      '  if (side == dir) return(dir * Inf)',
      '  a <- if (side == 0) est else { a <- 0; j <- 1; while (g(a, kind) > 0) { a <- a + side * j; j <- 2 * j }; a }',
      '  s <- .5; b <- a + dir * s; while (g(b, kind) <= 0) { s <- 1.6 * s; b <- b + dir * s; if (abs(b) > 60) return(dir * Inf) }',
      '  uniroot(function(x) g(x, kind), sort(c(a, b)), tol = 1e-6)$root',
      '}',
      'cat("log OR (ML):", est, "\\n"); ok <- TRUE',
      'for (kind in names(page)) {',
      '  r <- c(limit(-1, kind), limit(1, kind)); same <- all(r == page[[kind]] | abs(r - page[[kind]]) < 5e-4)',
      '  ok <- ok && isTRUE(same); cat(sprintf("%-10s R: %.4f to %.4f   page: %.4f to %.4f   %s\\n", kind, r[1], r[2], page[[kind]][1], page[[kind]][2], if (isTRUE(same)) "ok" else "DIFFERS"))',
      '}',
      'cat(if (ok) "MATCH\\n" else "MISMATCH\\n")'
    ].join('\n') + '\n';
  };
  // Same row rule as the page's Studies box: five fields, whole counts; the first digit-free row is a header.
  P.parse = function (text) {
    const rows = [];
    let seen = false;
    String(text).split(/\r\n|\r|\n/).forEach((line, i) => {
      const t = line.trim(); if (!t || t.startsWith('#')) return;
      const p = t.split(/\s*,\s*/);
      if (!seen && p.length === 5 && p.slice(1).every(s => !/\d/.test(s))) { seen = true; return; }
      seen = true;
      const v = p.slice(1).map(Number);
      if (p.length !== 5 || !p.slice(1).every(s => /^\d+$/.test(s)) || !v.every(Number.isSafeInteger)) throw Error('Line ' + (i + 1) + ': expected label and four whole counts (events_T, n_T, events_C, n_C)');
      if (v[1] < 1 || v[3] < 1 || v[0] > v[1] || v[2] > v[3]) throw Error('Line ' + (i + 1) + ': each arm needs a total above 0 and no more events than its total');
      rows.push({ label: p[0], events_T: v[0], n_T: v[1], events_C: v[2], n_C: v[3] });
    });
    return rows;
  };
  function mount() {
    const doc = root.document, src = doc.getElementById('src');
    const section = doc.createElement('section'); section.className = 'panel'; section.id = 'plsbc-panel';
    section.setAttribute('data-alm-noautosave', ''); section.setAttribute('aria-label', 'Few studies: profile-likelihood interval');
    const details = doc.createElement('details'); section.appendChild(details);
    const el = (tag, text, parent) => { const e = doc.createElement(tag); if (text) e.textContent = text; (parent || details).appendChild(e); return e; };
    el('summary', 'Few studies: profile-likelihood interval with Bartlett correction (exact conditional model)');
    el('p', 'With 3 to 10 studies the Wald intervals of a GLMM can be too narrow, because they treat tau² as known. This panel inverts the likelihood-ratio test of the CM.EL model instead and shrinks the test statistic by a Bartlett factor. It uses the counts in the Studies box as they are (no +0.5) and also works when every study has a zero in the same arm; a limit is then infinite. The results above are unchanged.');
    const ll = el('label', 'Confidence level (%) '), lv = el('input', '', ll); lv.type = 'text'; lv.inputMode = 'decimal'; lv.value = '95'; lv.id = 'plsbc-level'; lv.size = 5;
    const run = el('button', 'Compute intervals'); run.type = 'button'; run.id = 'plsbc-run'; run.style.marginLeft = '.6rem';
    const out = el('div'); out.id = 'plsbc-out'; out.setAttribute('role', 'status');
    let last = null; root.__almLastRarePLSBC = () => last;
    const clear = () => { if (!last && !out.firstChild) return; last = null; out.replaceChildren(); el('p', 'Inputs changed: press Compute intervals.', out); };
    if (src) src.addEventListener('input', clear);
    lv.addEventListener('input', clear);
    const f = (x, d) => x === Infinity ? '∞' : x === -Infinity ? '−∞' : x.toFixed(d);
    const fo = x => x === Infinity ? '∞' : x === -Infinity ? '0' : (() => { const e = Math.exp(x); return e >= 1e5 || (e < 1e-3 && e > 0) ? e.toExponential(2) : e.toFixed(3); })();
    run.addEventListener('click', () => {
      last = null; out.replaceChildren(); el('p', 'Computing…', out); run.disabled = true;
      setTimeout(() => { try { compute(); } finally { run.disabled = false; } }, 30);
    });
    function compute() {
      last = null; out.replaceChildren();
      let rows, r;
      try { rows = P.parse(src.value); r = P.analyse(rows, lv.value.trim() === '' ? NaN : lv.value); } catch (e) { const p = el('p', 'Not computed: ' + e.message + '.', out); p.id = 'plsbc-error'; return; }
      el('p', 'Maximum-likelihood odds ratio ' + fo(r.theta) + ', tau² ' + r.tau2.toFixed(4) + ', ' + r.k + ' informative studies.', out);
      const wrap = el('div', '', out); wrap.style.overflowX = 'auto';
      const t = el('table', '', wrap), tr0 = el('tr', '', el('thead', '', t)), body = el('tbody', '', t);
      ['Interval', 'OR, ' + r.level + '% CI', 'log OR, ' + r.level + '% CI', 'p (OR = 1)'].forEach(h => { const th = el('th', h, tr0); th.scope = 'col'; th.style.cssText = 'text-align:left;padding:.3rem .5rem'; });
      [['published', 'Bartlett-corrected, published factor (Hanada & Sugimoto 2026)'], ['corrected', 'Bartlett-corrected, second-order factor (Michael 2026)'], ['none', 'Profile likelihood, no correction']].forEach(([key, name]) => {
        const c = r.intervals[key], tr = el('tr', '', body); tr.dataset.kind = key; const th = el('th', name, tr); th.scope = 'row'; th.style.cssText = 'text-align:left;font-weight:normal;padding:.3rem .5rem';
        [fo(c.lo) + ' to ' + fo(c.hi), f(c.lo, 4) + ' to ' + f(c.hi, 4), c.p0 < 1e-4 ? '<0.0001' : c.p0.toFixed(4)].forEach(v => { el('td', v, tr).style.cssText = 'padding:.3rem .5rem'; });
      });
      if (r.side) el('p', 'Complete separation: every informative study has ' + (r.side < 0 ? 'the fewest' : 'the most') + ' treatment events its margins allow, so the estimate is ' + (r.side < 0 ? 'OR = 0' : 'infinite') + ' and only one limit can be finite.', out);
      if (r.dropped.length) el('p', 'Not used (no events, or only events, in both arms): ' + r.dropped.join(', ') + '.', out);
      el('p', NOTE, out);
      const dl = el('button', 'Download R script', out); dl.type = 'button'; dl.id = 'plsbc-r';
      dl.addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob([P.rScript(rows, r)], { type: 'text/plain' })), a = doc.createElement('a');
        a.href = url; a.download = 'rare-events-bartlett-profile.R'; doc.body.appendChild(a); a.click();
        setTimeout(() => { doc.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
      });
      last = r;
    }
    doc.body.appendChild(section);
  }
  const NOTE = 'The published factor is 1 + 2 S3 / (S1 S2) with Sr the sum of w^r, w = 1 / (s² + tau²), and tau² re-estimated at each tested odds ratio. The second-order factor also subtracts S2 / (4 S1²), a term that Michael (arXiv 2606.14837) shows was lost through a printing error in an older paper; with few studies either can be the better calibrated one. The papers do not treat this conditional model: taking s² as one over the variance of the event count given the margins, at the tested odds ratio, is this page\'s own step. In R, metaGLMM (CRAN) applies both factors to unconditional binomial models, and barthgn (GitHub) has other corrections for this conditional model.';
  if (node) module.exports = P;
  else {
    root.AlmRareProfileBartlett = P;
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', mount); else mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
