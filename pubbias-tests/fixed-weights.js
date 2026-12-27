/* pubbias-tests/fixed-weights.js — sensitivity analysis with fixed selection weights (Vevea & Woods 2005).
 *
 * The step-function selection model with every weight given, not estimated:
 *   metafor::selmodel(rma(yi, vi, method = "ML"), type = "stepfun", steps = , delta = )   (all delta fixed)
 *   weightr::weightfunct(effect, v, steps = , weights = )
 * Study i has p-value p_i (one-sided, "greater" or "less", or two-sided) from y_i / sqrt(v_i); the p-value scale is cut
 * at `steps` into intervals with relative probabilities of publication `delta`. With eta_i^2 = v_i + tau^2,
 *   l(mu, tau^2) = sum_i [ log delta_g(i) + log phi(y_i; mu, eta_i^2) - log A_i ],
 *   A_i = sum_j delta_j P(p-value of a study with variance v_i falls in interval j | mu, eta_i^2).
 * Only mu and tau^2 are estimated. They are found by maximising l directly: a profile over a grid of tau^2 (several
 * starts for mu), then Newton steps on the exact gradient and Hessian with tau^2 >= 0. Standard errors are from the
 * exact Hessian (metafor: numDeriv). tau^2 is held fixed for the standard error of mu only when the maximum is on the
 * boundary tau^2 = 0; metafor also does so whenever tau^2 < min(v_i / 10, 1e-4), a rule that depends on the unit of
 * measurement, so `metaforRule` carries the value under that rule for comparison.
 * The likelihood depends on the weights only through their ratios, so they need not start at 1.
 * Needs AlmSelPanel (selmodel-panel.js) for the full-precision normal distribution function and quantile.
 */
(function (g) {
  'use strict';
  const SP = (typeof module !== 'undefined' && module.exports) ? require('./selmodel-panel.js') : g.AlmSelPanel;
  const pnorm = SP.pnorm, qnorm = SP.qnorm;
  const LOG_SQRT_2PI = 0.9189385332046727, INV_SQRT_2PI = 0.3989422804014327;
  const ALTS = ['greater', 'less', 'two.sided'];

  // Vevea & Woods (2005), Table 1: one-tailed p-value cut-points and four sets of weights.
  const VW_STEPS = [0.005, 0.01, 0.05, 0.10, 0.25, 0.35, 0.50, 0.65, 0.75, 0.90, 0.95, 0.99, 0.995, 1];
  const VW = [
    { id: 'mod1', label: 'Moderate one-tailed selection', delta: [1, 0.99, 0.95, 0.80, 0.75, 0.65, 0.60, 0.55, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50] },
    { id: 'sev1', label: 'Severe one-tailed selection', delta: [1, 0.99, 0.90, 0.75, 0.60, 0.50, 0.40, 0.35, 0.30, 0.25, 0.10, 0.10, 0.10, 0.10] },
    { id: 'mod2', label: 'Moderate two-tailed selection', delta: [1, 0.99, 0.95, 0.90, 0.80, 0.75, 0.60, 0.60, 0.75, 0.80, 0.90, 0.95, 0.99, 1.00] },
    { id: 'sev2', label: 'Severe two-tailed selection', delta: [1, 0.99, 0.90, 0.75, 0.60, 0.50, 0.25, 0.25, 0.50, 0.60, 0.75, 0.90, 0.99, 1.00] },
  ];

  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  // Cut-points and weights as the user gave them -> sorted cut-points ending in 1 and one weight per interval.
  function spec(stepsIn, deltaIn) {
    if (!Array.isArray(stepsIn) || !stepsIn.length) fail('Enter at least one cut-point, for example 0.025.');
    if (!Array.isArray(deltaIn) || !deltaIn.length) fail('Enter one weight for each p-value interval.');
    for (const s of stepsIn) if (!(typeof s === 'number' && Number.isFinite(s))) fail('Cut-points must be numbers.');
    if (stepsIn.some((s) => s <= 0 || s > 1)) fail('Cut-points must be above 0 and at most 1.');
    if (new Set(stepsIn).size !== stepsIn.length) fail('Each cut-point may be given only once.');
    for (let j = 1; j < stepsIn.length; j++) if (!(stepsIn[j] > stepsIn[j - 1])) fail('Cut-points must be in increasing order, so that each weight belongs to one interval.');
    const steps = stepsIn.slice();
    if (steps[steps.length - 1] !== 1) steps.push(1);
    if (deltaIn.length !== steps.length) fail('There are ' + steps.length + ' p-value intervals (the last one ends at 1) but ' + deltaIn.length + ' weight' + (deltaIn.length === 1 ? '' : 's') + '. Give one weight for each interval.');
    for (const d of deltaIn) if (!(typeof d === 'number' && Number.isFinite(d))) fail('Weights must be numbers.');
    if (deltaIn.some((d) => d < 0)) fail('Weights cannot be negative.');
    if (!deltaIn.some((d) => d > 0)) fail('At least one weight must be above 0.');
    return { steps, delta: deltaIn.slice() };
  }

  // p-values as metafor's .selmodel.pval, and the interval of each (first j with p <= steps[j]).
  function pvalues(yi, vi, alt) {
    return yi.map((y, i) => { const z = y / Math.sqrt(vi[i]); return alt === 'two.sided' ? 2 * pnorm(Math.abs(z), false) : pnorm(z, alt === 'less'); });
  }
  function groups(p, steps) { return p.map((x) => { for (let j = 0; j < steps.length; j++) if (x <= steps[j]) return j; return steps.length - 1; }); }

  // Model: for every study the ascending boundaries on the scale z = y / sqrt(v_i) are the same; `zb` holds them and
  // `seg` the interval (index into delta) of each of the zb.length + 1 segments, from the lowest segment upwards.
  // alternative "less" is fitted as "greater" on -y (flip = -1).
  function prepare(yi, vi, sp, alt) {
    if (!ALTS.includes(alt)) fail('The alternative must be "greater", "less" or "two.sided".');
    const k = yi.length, N = sp.steps.length, flip = alt === 'less' ? -1 : 1;
    const y = yi.map((v) => flip * v), sd = vi.map(Math.sqrt);
    const p = pvalues(yi, vi, alt), grp = groups(p, sp.steps);
    const zb = [], seg = [];
    if (alt === 'two.sided') {
      const a = []; for (let j = 0; j < N - 1; j++) a.push(qnorm(sp.steps[j] / 2, false));
      for (let j = 0; j < N - 1; j++) { zb.push(-a[j]); seg.push(j); }
      seg.push(N - 1);
      for (let j = N - 2; j >= 0; j--) { zb.push(a[j]); seg.push(j); }
    } else {
      for (let j = N - 2; j >= 0; j--) zb.push(qnorm(sp.steps[j], false));
      for (let j = N - 1; j >= 0; j--) seg.push(j);
    }
    const counts = sp.steps.map((_, j) => grp.filter((x) => x === j).length);
    const bad = grp.findIndex((j) => !(sp.delta[j] > 0));
    if (bad >= 0) fail('Study ' + (bad + 1) + ' has a p-value of ' + p[bad].toPrecision(3) + ', in an interval with weight 0. Under these weights such a study could not have been published, so the model cannot be fitted.');
    return { yi: y, vi, sd, k, sp, alt, flip, p, grp, counts, zb, seg, w: seg.map((j) => sp.delta[j]) };
  }

  // Log-likelihood with gradient and Hessian in (mu, tau2); mu is on the flipped scale.
  function loglik(M, mu, tau2, order) {
    const { yi, vi, sd, k, zb, w, sp, grp } = M, nb = zb.length;
    let f = 0, g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    for (let i = 0; i < k; i++) {
      const v = vi[i] + tau2, s = Math.sqrt(v);
      let A = 0, Am = 0, Av = 0, Amm = 0, Amv = 0, Avv = 0;
      let uPrev = -Infinity;
      for (let b = 0; b <= nb; b++) {
        const u = b < nb ? (sd[i] * zb[b] - mu) / s : Infinity;
        if (w[b] !== 0) {
          let P;
          if (uPrev >= 0) P = (uPrev === Infinity ? 0 : pnorm(uPrev, false)) - (u === Infinity ? 0 : pnorm(u, false));
          else if (u <= 0) P = pnorm(u, true) - (uPrev === -Infinity ? 0 : pnorm(uPrev, true));
          else P = 1 - (uPrev === -Infinity ? 0 : pnorm(uPrev, true)) - (u === Infinity ? 0 : pnorm(u, false));
          A += w[b] * P;
        }
        if (order > 0 && b < nb) {
          const kap = w[b] - w[b + 1];
          if (kap !== 0) {
            const ph = Math.exp(-0.5 * u * u) * INV_SQRT_2PI;
            Am -= kap * ph / s; Av -= kap * ph * u / (2 * v);
            if (order > 1) { Amm -= kap * u * ph / v; Amv -= kap * ph * (u * u - 1) / (2 * v * s); Avv += kap * ph * u * (3 - u * u) / (4 * v * v); }
          }
        }
        uPrev = u;
      }
      if (!(A > 0)) return { f: -Infinity, g: [NaN, NaN], H: [[NaN, NaN], [NaN, NaN]] };
      const r = yi[i] - mu;
      f += Math.log(sp.delta[grp[i]]) - LOG_SQRT_2PI - 0.5 * Math.log(v) - 0.5 * r * r / v - Math.log(A);
      if (order > 0) {
        const am = Am / A, av = Av / A;
        g0 += r / v - am; g1 += 0.5 * (r * r / v - 1) / v - av;
        if (order > 1) {
          h00 += -1 / v - (Amm / A - am * am);
          h01 += -r / (v * v) - (Amv / A - am * av);
          h11 += 0.5 / (v * v) - r * r / (v * v * v) - (Avv / A - av * av);
        }
      }
    }
    return { f, g: [g0, g1], H: [[h00, h01], [h01, h11]] };
  }

  // Maximum over mu for a given tau2: safeguarded Newton from several starts.
  function maxMu(M, tau2, starts) {
    let best = null;
    const span = Math.max(...M.yi) - Math.min(...M.yi) + 6 * Math.sqrt(Math.max(...M.vi) + tau2);
    for (let mu of starts) {
      let cur = loglik(M, mu, tau2, 2);
      if (!Number.isFinite(cur.f)) continue;
      for (let it = 0; it < 200; it++) {
        let step = cur.H[0][0] < 0 ? -cur.g[0] / cur.H[0][0] : Math.sign(cur.g[0]) * span / 20;
        if (Math.abs(step) > span) step = Math.sign(step) * span;
        let next = null, t = 1;
        for (let h = 0; h < 60; h++, t /= 2) { const c = loglik(M, mu + t * step, tau2, 2); if (c.f >= cur.f) { next = c; break; } }
        if (!next) break;
        const moved = Math.abs(t * step); mu += t * step; const gain = next.f - cur.f; cur = next;
        if (moved <= 1e-15 * (1 + Math.abs(mu)) || (gain <= 0 && Math.abs(cur.g[0]) < 1e-12)) break;
      }
      if (!best || cur.f > best.f) best = { mu, f: cur.f, g: cur.g, H: cur.H };
    }
    return best;
  }

  // Joint Newton on (mu, tau2 >= 0) from a starting point; returns the point reached.
  function newton2(M, mu, tau2) {
    let cur = loglik(M, mu, tau2, 2);
    for (let it = 0; it < 300; it++) {
      const [g0, g1] = cur.g, H = cur.H;
      const onB = tau2 === 0 && g1 <= 0;
      let d0, d1;
      const det = H[0][0] * H[1][1] - H[0][1] * H[0][1];
      if (onB) { d0 = H[0][0] < 0 ? -g0 / H[0][0] : g0; d1 = 0; }
      else if (H[0][0] < 0 && det > 0) { d0 = -(H[1][1] * g0 - H[0][1] * g1) / det; d1 = -(-H[0][1] * g0 + H[0][0] * g1) / det; }
      else { const sc = Math.max(Math.abs(H[0][0]), Math.abs(H[1][1]), 1e-300); d0 = g0 / sc; d1 = g1 / sc; }
      let t = 1;
      if (d1 < 0 && tau2 + d1 < 0) t = Math.min(1, tau2 / -d1);        // stop at the boundary
      let next = null, nm = mu, nt = tau2;
      for (let h = 0; h < 60; h++, t /= 2) {
        nm = mu + t * d0; nt = tau2 + t * d1; if (nt < 0) nt = 0;
        const c = loglik(M, nm, nt, 2);
        if (c.f >= cur.f) { next = c; break; }
      }
      if (!next) break;
      const moved = Math.abs(nm - mu) / (1 + Math.abs(mu)) + Math.abs(nt - tau2) / (1e-300 + Math.max(tau2, nt));
      const gain = next.f - cur.f;
      mu = nm; tau2 = nt; cur = next;
      if (moved < 1e-15 || (gain <= 0 && it > 2)) break;
    }
    return { mu, tau2, f: cur.f, g: cur.g, H: cur.H };
  }

  /* The line searches above stop when the log-likelihood no longer rises in floating point, which leaves the score at
   * about 1e-8 of its scale. A few plain Newton steps, each kept only when it makes the score smaller without lowering
   * the log-likelihood by more than rounding, bring the estimate to the root of the score equations. */
  function polish(M, r, fixedTau) {
    let cur = r;
    for (let it = 0; it < 8; it++) {
      const [g0, g1] = cur.g, H = cur.H, onB = fixedTau || (cur.tau2 === 0 && g1 <= 0);
      let d0, d1 = 0;
      const det = H[0][0] * H[1][1] - H[0][1] * H[0][1];
      if (onB) { if (!(H[0][0] < 0)) break; d0 = -g0 / H[0][0]; }
      else { if (!(H[0][0] < 0 && det > 0)) break; d0 = -(H[1][1] * g0 - H[0][1] * g1) / det; d1 = -(-H[0][1] * g0 + H[0][0] * g1) / det; }
      const nm = cur.mu + d0, nt = cur.tau2 + d1;
      if (!(nt >= 0) || (nm === cur.mu && nt === cur.tau2)) break;
      const c = loglik(M, nm, nt, 2);
      const size = (q) => Math.abs(q.g[0]) * Math.sqrt(-1 / H[0][0]) + (onB ? 0 : Math.abs(q.g[1]) * Math.sqrt(Math.abs(H[0][0] / det)));
      if (!(c.f >= cur.f - 1e-12 * (1 + Math.abs(cur.f))) || !(size(c) < size(cur))) break;
      cur = { mu: nm, tau2: nt, f: c.f, g: c.g, H: c.H };
    }
    return cur;
  }

  function median(a) { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : 0.5 * (s[n / 2 - 1] + s[n / 2]); }

  function maximise(M, ee) {
    const { yi, vi, k } = M;
    let sw = 0, swy = 0; for (let i = 0; i < k; i++) { sw += 1 / vi[i]; swy += yi[i] / vi[i]; }
    const m0 = swy / sw, mean = yi.reduce((a, b) => a + b, 0) / k, lo = Math.min(...yi), hi = Math.max(...yi);
    const starts = [m0, mean, lo, hi, 0.5 * (lo + hi)];
    const at0 = maxMu(M, 0, starts);
    if (!at0) fail('The likelihood could not be evaluated for these data and weights.');
    if (ee) { const e = polish(M, { mu: at0.mu, tau2: 0, f: at0.f, g: at0.g, H: at0.H }, true); return { mu: e.mu, tau2: 0, f: e.f, g: e.g, H: e.H, boundary: false, optima: 1 }; }
    const mv = median(vi), vy = yi.reduce((a, y) => a + (y - mean) * (y - mean), 0) / Math.max(1, k - 1);
    const top = 100 * Math.max(mv, vy, Math.max(...vi)), bot = 1e-6 * Math.min(...vi);
    const grid = [0]; const n = 60; for (let q = 0; q <= n; q++) grid.push(bot * Math.pow(top / bot, q / n));
    const prof = []; let prevMu = at0.mu;
    for (const t of grid) { const r = t === 0 ? at0 : maxMu(M, t, [prevMu, m0, mean]); if (r) { prof.push({ t, mu: r.mu, f: r.f }); prevMu = r.mu; } }
    // every local maximum of the profile is refined; the highest is kept
    const cands = [];
    for (let q = 0; q < prof.length; q++) {
      const left = q === 0 ? -Infinity : prof[q - 1].f, right = q === prof.length - 1 ? -Infinity : prof[q + 1].f;
      if (prof[q].f >= left && prof[q].f >= right) cands.push(prof[q]);
    }
    let best = null; const found = [];
    for (const c of cands) {
      const r = newton2(M, c.mu, c.t);
      if (!found.some((o) => Math.abs(o.f - r.f) < 1e-8 && Math.abs(o.mu - r.mu) < 1e-6 * (1 + Math.abs(r.mu)))) found.push(r);
      if (!best || r.f > best.f) best = r;
    }
    best = polish(M, best, false);
    best.boundary = best.tau2 === 0;
    best.optima = found.length;
    return best;
  }

  /**
   * Fit the step-function selection model with fixed weights.
   * opts: steps (cut-points), delta (one weight per interval), alternative ("greater" | "less" | "two.sided"),
   *       model ("RE" random effects by maximum likelihood, "EE" equal effects), level (0.95).
   */
  function fit(yi, vi, opts) {
    opts = opts || {};
    const alt = opts.alternative || 'greater', ee = (opts.model || 'RE') === 'EE', level = opts.level === undefined ? 0.95 : opts.level;
    if (!(typeof level === 'number' && level > 0 && level < 1)) fail('The confidence level must be between 0 and 1.');
    if (!Array.isArray(yi) || !Array.isArray(vi) || yi.length !== vi.length) fail('Effects and variances must have the same length.');
    const k = yi.length;
    for (let i = 0; i < k; i++) if (!(Number.isFinite(yi[i]) && Number.isFinite(vi[i]) && vi[i] > 0)) fail('Study ' + (i + 1) + ' needs a finite effect and a positive standard error.');
    if (k < 2) fail('At least 2 studies are needed.');
    const sp = spec(opts.steps, opts.delta), M = prepare(yi, vi, sp, alt);
    const o = maximise(M, ee);
    const crit = qnorm((1 - level) / 2, false), notes = [];
    const tau2Free = !ee && !o.boundary;
    const H = o.H, det = H[0][0] * H[1][1] - H[0][1] * H[0][1];
    let se = NaN, seTau2 = NaN, cov = NaN;
    if (tau2Free) {
      if (H[0][0] < 0 && det > 0) { se = Math.sqrt(-H[1][1] / det); seTau2 = Math.sqrt(-H[0][0] / det); cov = H[0][1] / det; }
      else notes.push('The log-likelihood is not curved downwards in both parameters at the estimate, so no standard errors are given.');
    } else if (H[0][0] < 0) se = Math.sqrt(-1 / H[0][0]);
    else notes.push('The log-likelihood is not curved downwards at the estimate, so no standard error is given.');
    if (!ee && o.boundary) notes.push('The between-study variance is estimated at its boundary 0 (the log-likelihood falls as it rises from 0), so it is held at 0 for the standard error of the mean.');
    if (sp.delta[0] === 0) notes.push('These weights cannot be given to metafor: selmodel() uses 1 for the first weight whatever is passed, and the first weight is 0 here.');
    else if (sp.delta[0] !== 1) notes.push('Only the ratios of the weights matter. metafor\'s selmodel() uses 1 for the first weight whatever is passed, so to reproduce this fit in R divide all weights by the first one (the R code below does).');
    if (o.optima > 1) notes.push('The log-likelihood has ' + o.optima + ' local maxima for these data and weights; the highest is reported.');
    // metafor's rule for the Hessian: tau^2 below min(v_i / 10, 1e-4) is held fixed
    const tol = Math.min(Math.min(...vi) / 10, 1e-4);
    const metaforRule = { tau2Fixed: ee || o.tau2 < tol, se: (ee || o.tau2 < tol) ? (H[0][0] < 0 ? Math.sqrt(-1 / H[0][0]) : NaN) : se };
    if (tau2Free && o.tau2 < tol) notes.push('metafor holds a between-study variance below ' + tol.toPrecision(3) + ' fixed when it computes standard errors (a rule that depends on the unit of measurement), and would print SE ' + metaforRule.se.toPrecision(6) + ' for the mean and none for the variance.');
    const mu = M.flip * o.mu, z = mu / se;
    const empty = M.counts.filter((c) => c === 0).length;
    return {
      k, alternative: alt, model: ee ? 'EE' : 'RE', level, steps: sp.steps, delta: sp.delta, counts: M.counts, pvalues: M.p,
      mu, se, z, p: Number.isFinite(z) ? 2 * pnorm(Math.abs(z), false) : NaN, lower: mu - crit * se, upper: mu + crit * se,
      tau2: o.tau2, seTau2, tau2Lower: Number.isFinite(seTau2) ? Math.max(0, o.tau2 - crit * seTau2) : NaN, tau2Upper: Number.isFinite(seTau2) ? o.tau2 + crit * seTau2 : NaN,
      cov: Number.isFinite(cov) ? M.flip * cov : NaN, logLik: o.f, score: [M.flip * o.g[0], o.g[1]], boundary: !ee && o.boundary, optima: o.optima,
      emptyIntervals: empty, metaforRule, notes,
    };
  }

  /** The model without selection (every weight 1): maximum likelihood random effects, or equal effects. */
  function unadjusted(yi, vi, opts) { return fit(yi, vi, Object.assign({}, opts, { steps: [1], delta: [1], alternative: 'greater' })); }

  /** Unadjusted fit plus one fit for each set of weights: [{id, label, steps, delta}]. A set that cannot be fitted carries `error`. */
  function sensitivity(yi, vi, scenarios, opts) {
    const base = unadjusted(yi, vi, opts);
    const rows = scenarios.map((s) => {
      try { const r = fit(yi, vi, Object.assign({}, opts, { steps: s.steps, delta: s.delta })); return Object.assign({ id: s.id, label: s.label, change: r.mu - base.mu }, r); }
      catch (e) { if (!e.refusal) throw e; return { id: s.id, label: s.label, error: e.message, steps: s.steps, delta: s.delta }; }
    });
    return { unadjusted: base, rows };
  }
  const vwScenarios = () => VW.map((s) => ({ id: s.id, label: s.label, steps: VW_STEPS.slice(), delta: s.delta.slice() }));

  const rVec = (a) => 'c(' + a.map((x) => String(x)).join(', ') + ')';
  function rScript(scenarios, opts) {
    opts = opts || {};
    const alt = opts.alternative || 'greater', ee = (opts.model || 'RE') === 'EE', level = opts.level === undefined ? 0.95 : opts.level;
    const L = ['library(metafor)', '# yi = effects, vi = squared standard errors',
      'res <- rma(yi, vi, method = "' + (ee ? 'EE' : 'ML') + '"' + (level !== 0.95 ? ', level = ' + 100 * level : '') + ')'];
    scenarios.forEach((s, q) => {
      L.push('# ' + s.label);
      // selmodel() always uses 1 for the first weight, whatever is passed: give it the weights divided by the first
      let delta = s.delta;
      if (delta[0] === 0) { L.push('# selmodel() cannot be given these weights: it uses 1 for the first weight whatever is passed, and here that weight is 0.'); return; }
      if (delta[0] !== 1) { delta = delta.map((d) => d / s.delta[0]); L.push('# weights divided by the first one (' + s.delta[0] + '): the model is the same, and selmodel() fixes the first weight at 1 whatever is passed'); }
      L.push('sel' + (q + 1) + ' <- selmodel(res, type = "stepfun"' + (alt !== 'greater' ? ', alternative = "' + alt + '"' : '') + ',\n  steps = ' + rVec(s.steps) + ',\n  delta = ' + rVec(delta) + ')');
      L.push('sel' + (q + 1));
    });
    if (alt === 'greater') L.push('# the same weights in weightr (estimates only, no standard errors):', '# weightr::weightfunct(yi, vi, steps = ' + rVec(scenarios[0].steps) + ', weights = ' + rVec(scenarios[0].delta[0] > 0 ? scenarios[0].delta.map((d) => d / scenarios[0].delta[0]) : scenarios[0].delta) + (ee ? ', fe = TRUE' : '') + ')');
    return L.join('\n');
  }

  function toCSV(S) {
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"', n = (v) => (Number.isFinite(v) ? String(v) : '');
    const L = ['scenario,model,alternative,k,mu,se,ci_lower,ci_upper,z,p,tau2,se_tau2,logLik,change_in_mu,steps,weights,studies_per_interval,note'];
    const row = (lab, r, change) => L.push([q(lab), r.model, r.alternative, r.k, n(r.mu), n(r.se), n(r.lower), n(r.upper), n(r.z), n(r.p), n(r.tau2), n(r.seTau2), n(r.logLik), n(change),
      q(r.steps.join(' ')), q(r.delta.join(' ')), q(r.counts.join(' ')), q(r.notes.join(' '))].join(','));
    row('No selection (unadjusted)', S.unadjusted, 0);
    for (const r of S.rows) { if (r.error) L.push([q(r.label), '', '', '', '', '', '', '', '', '', '', '', '', '', q(r.steps.join(' ')), q(r.delta.join(' ')), '', q('Not fitted: ' + r.error)].join(',')); else row(r.label, r, r.change); }
    return L.join('\r\n') + '\r\n';
  }

  function parseList(text, what) {
    const parts = String(text).split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) fail('Enter the ' + what + ', separated by commas.');
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
    return parts.map((p) => { if (!num.test(p)) fail('"' + p + '" in the ' + what + ' is not a number (use a decimal point).'); return Number(p); });
  }

  g.AlmFixedWeights = { fit, unadjusted, sensitivity, vwScenarios, VW_STEPS, VW, rScript, toCSV, parseList, spec, _loglik: loglik, _prepare: prepare };
  if (typeof module !== 'undefined' && module.exports) module.exports = g.AlmFixedWeights;
})(typeof window !== 'undefined' ? window : globalThis);
