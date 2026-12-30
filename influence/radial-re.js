/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* influence/radial-re.js -- "Radial and Baujat plots for any model" panel.
 *
 * The page's existing Baujat plot (REML) and radial plot (fixed effect, +/-2 band) stay unchanged.
 * This module gives metafor 4.8-0 radial() (galbraith()) and baujat() for rma(yi, vi, method = M, level = L)
 * with M one of FE, REML, DL, PM, ML, HE, SJ, EB, HS (intercept-only model, z test, no user weights).
 *
 * Port of radial.rma() (center = FALSE, steps = 7, digits = 2, arc.res = 100, default limits):
 *   tau2 = 1/mean(1/tau2) (= tau2; 0 for FE),  x_i = 1/sqrt(v_i + tau2),  y_i (z_i) = y_i/sqrt(v_i + tau2)
 *   alpha = (100 - level)/100 (metafor's .level()), zcrit = qnorm(alpha/2, lower.tail = FALSE) (also the CI's);  through-origin line of slope beta (the model estimate);
 *   band from (0, +/-zcrit) to (xmax, beta*xmax +/- zcrit), xmax = 1.3 max(x)  (xlim = c(0, xmax))
 *   ci.xpos = 1.12 xmax, ya.xpos = 1.14 xmax;
 *   zlim = c(min(-5, 1.1 min(z), 1.1 ci.lb ci.xpos, 1.1 min(y) ya.xpos, -1.1 zcrit + xmax beta),
 *            max( 5, 1.1 max(z), 1.1 ci.ub ci.xpos, 1.1 max(y) ya.xpos,  1.1 zcrit + xmax beta))
 *   With xaxs = yaxs = "i" the plot's usr is exactly c(xlim, zlim), so asp.rat = diff(zlim)/diff(xlim).
 *   A value a on the arc of radius len sits at x = sqrt(len^2/(1 + (a/asp.rat)^2)), z = x a;
 *   a point is drawn only if zlim[1] < z < zlim[2] (each end, for tick marks).
 *   y-axis arc: 100 values seq(min(y), max(y)) at len = ya.xpos; 7 ticks seq(min(y), max(y), length.out = 7)
 *   from ya.xpos to ya.xpos + 0.015 xmax, labelled formatC(value, "f", digits = 2) at ya.xpos + 0.02 xmax;
 *   CI arc: 25 values seq(ci.lb, ci.ub) at len = ci.xpos, ticks at ci.lb, beta, ci.ub from ci.xpos -/+ 0.007 xmax.
 *   Returned data frame: x, y, ids, slab.
 * Port of baujat.rma() for rma.uni: x_i = (y_i - beta)^2/(v_i + tau2), y_i = (beta_(-i) - beta)^2/se_(-i)^2 with the
 * same estimator refitted without study i (NA where that refit fails, as metafor's try()). Returns x, y, ids, slab.
 * tau^2 comes from the audited shared/ma-core.js (AlmMaCore); EB has the same estimating equation as PM there.
 */
(function (g) {
  'use strict';
  const MODELS = ['FE', 'REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS'];
  const LABELS = {
    FE: 'Fixed (equal) effect, FE', REML: 'Random effects, REML', DL: 'Random effects, DerSimonian–Laird (DL)',
    PM: 'Random effects, Paule–Mandel (PM)', ML: 'Random effects, maximum likelihood (ML)', HE: 'Random effects, Hedges (HE)',
    SJ: 'Random effects, Sidik–Jonkman (SJ)', EB: 'Random effects, empirical Bayes (EB)', HS: 'Random effects, Hunter–Schmidt (HS)',
  };
  const CONTROL = 'threshold = 1e-12, tol = 1e-12, maxiter = 10000, tau2.max = 1e8';
  const STEPS = 7, ARC_RES = [100, 25], DIGITS = 2;
  const core = () => g.AlmMaCore;

  // Wichura (1988) AS 241 PPND16, the algorithm of R's qnorm(): full double precision.
  // R's qnorm(p, lower.tail): as in R, the tail probability is used as given (qnorm(a, lower.tail = FALSE) does not form 1 - a).
  function qnormR(pIn, lowerTail) {
    if (!(pIn > 0 && pIn < 1)) return NaN;
    const p = lowerTail ? pIn : 0.5 - pIn + 0.5, q = p - 0.5; // R_DT_qIv
    let r, val;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r +
        13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r +
          5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    r = Math.sqrt(-Math.log(q > 0 ? (lowerTail ? 0.5 - pIn + 0.5 : pIn) : p)); // R_DT_CIv(p) or p_
    if (r <= 5) {
      r -= 1.6;
      val = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r +
        3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r +
          0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      val = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r +
        0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r +
          0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -val : val;
  }

  function tau2Of(model, yi, vi) {
    if (model === 'FE') return 0;
    const C = core();
    const fn = { DL: C.tau2DL, HE: C.tau2HE, HS: C.tau2HS, SJ: C.tau2SJ, ML: C.tau2ML, REML: C.tau2REML, EB: C.tau2PM, PM: C.tau2PM }[model];
    if (!fn) throw Error('Unknown model "' + model + '".');
    const t = fn(yi, vi);
    if (!(t >= 0) || !Number.isFinite(t)) throw Error('The ' + model + ' tau^2 estimate is not a finite number.');
    return t;
  }

  // rma.uni intercept-only fit: estimate, SE, CI at level 1 - alpha.
  function fitModel(yi, vi, model, alpha) {
    const tau2 = tau2Of(model, yi, vi);
    let sw = 0, swy = 0;
    for (let i = 0; i < yi.length; i++) { const w = 1 / (vi[i] + tau2); sw += w; swy += w * yi[i]; }
    const beta = swy / sw, se = Math.sqrt(1 / sw), crit = qnormR(alpha / 2, false);
    if (!Number.isFinite(beta) || !(se > 0) || !Number.isFinite(se)) throw Error('The pooled estimate is not finite.');
    return { tau2, beta, se, ci_lb: beta - crit * se, ci_ub: beta + crit * se };
  }

  // R's seq(from, to, length.out = n) for n > 2: c(from, from + (1:(n-2)) * by, to).
  function seqLen(from, to, n) {
    if (from === to) return Array(n).fill(from);
    const by = (to - from) / (n - 1), out = [from];
    for (let i = 1; i < n - 1; i++) out.push(from + i * by);
    out.push(to);
    return out;
  }
  // formatC(x, format = "f", digits = d): C's "%.*f" rounds the exact binary value, ties to even.
  function fmtC(x, d) {
    if (!Number.isFinite(x)) return 'NA';
    let s = x.toFixed(d);
    // toFixed breaks an exact tie upwards; C rounds it to even. A tie is exact only when x * 10^d * 2 is an odd integer
    // representable without error, which is checked on the exact decimal expansion of x.
    const exact = Math.abs(x).toFixed(Math.min(100, d + 60)).replace(/0+$/, '');
    const frac = exact.split('.')[1] || '';
    if (frac.length === d + 1 && frac[d] === '5') {
      const down = (Math.sign(x) * (Math.floor(Math.abs(x) * 10 ** d) / 10 ** d)).toFixed(d);
      const lastDigit = Number(down.replace(/[^0-9]/g, '').slice(-1));
      if (lastDigit % 2 === 0) s = down;
    }
    return s;
  }

  function checkInput(rows) {
    if (!Array.isArray(rows) || rows.length < 3) throw Error('At least 3 studies are needed (as for the rest of this page).');
    const yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se);
    if (!yi.every(Number.isFinite) || !vi.every((v) => v > 0 && Number.isFinite(v))) throw Error('Every study needs a finite effect and a positive, finite SE.');
    return { yi, vi };
  }
  function checkOpts(opts) {
    const model = (opts && opts.model) || 'REML';
    if (!MODELS.includes(model)) throw Error('Unknown model "' + model + '".');
    const levelPct = opts && opts.level !== undefined ? Number(opts.level) : 95;
    // 50 <= level < 100 keeps metafor's .level() on its plain branch, alpha = (100 - level)/100.
    if (!(levelPct >= 50 && levelPct < 100)) throw Error('The level must be a percentage from 50 to below 100 (for example 95).');
    return { model, levelPct, alpha: (100 - levelPct) / 100 };
  }

  // Points of values a[] on an arc of radius len, with metafor's validity rule.
  function arc(values, len, asp) {
    return values.map((a) => { const x = Math.sqrt(len * len / (1 + (a / asp) * (a / asp))); return { value: a, x, z: x * a }; });
  }

  // metafor::radial(rma(yi, vi, method = model, level = level)).
  function radial(rows, opts) {
    const { yi, vi } = checkInput(rows), { model, levelPct, alpha } = checkOpts(opts);
    const fit = fitModel(yi, vi, model, alpha), beta = fit.beta, ci_lb = fit.ci_lb, ci_ub = fit.ci_ub;
    const tau2 = fit.tau2 === 0 ? 0 : 1 / (1 / fit.tau2); // 1/mean(1/x$tau2), scalar tau2
    const zcrit = qnormR(alpha / 2, false);
    const x = [], y = [];
    for (let i = 0; i < yi.length; i++) { const s = Math.sqrt(vi[i] + tau2); x.push(1 / s); y.push(yi[i] / s); }
    if (![...x, ...y].every(Number.isFinite)) throw Error('Setting the axis limits automatically is not possible (infinite coordinates).');
    const ymin = Math.min(...yi), ymax = Math.max(...yi);
    const xlim = [0, 1.3 * Math.max(...x)], xr = xlim[1] - xlim[0];
    const ciXpos = xlim[1] + 0.12 * xr, yaXpos = xlim[1] + 0.14 * xr, xmax = xlim[1];
    const zlim = [Math.min(-5, 1.1 * Math.min(...y), 1.1 * ci_lb * ciXpos, 1.1 * ymin * yaXpos, 1.1 * ymin * yaXpos, -1.1 * zcrit + xmax * beta),
      Math.max(5, 1.1 * Math.max(...y), 1.1 * ci_ub * ciXpos, 1.1 * ymax * yaXpos, 1.1 * ymax * yaXpos, 1.1 * zcrit + xmax * beta)];
    const asp = (zlim[1] - zlim[0]) / (xlim[1] - xlim[0]);
    const inside = (z) => z > zlim[0] && z < zlim[1];
    const ticksOn = (values, lenL, lenU) => {
      const l = arc(values, lenL, asp), u = arc(values, lenU, asp);
      return values.map((v, i) => ({ value: v, x0: l[i].x, z0: l[i].z, x1: u[i].x, z1: u[i].x * v, valid: inside(l[i].z) && inside(u[i].z) }));
    };
    const axisArc = arc(seqLen(ymin, ymax, ARC_RES[0]), yaXpos, asp).filter((p) => inside(p.z));
    const tickValues = seqLen(ymin, ymax, STEPS);
    const ticks = ticksOn(tickValues, yaXpos, yaXpos + 0.015 * xr);
    const labelPos = arc(tickValues, yaXpos + 0.02 * xr, asp);
    const labels = tickValues.map((v, i) => ({ value: v, label: fmtC(v, DIGITS), x: labelPos[i].x, z: labelPos[i].z, valid: inside(labelPos[i].z) }));
    const ciArc = arc(seqLen(ci_lb, ci_ub, ARC_RES[1]), ciXpos, asp).filter((p) => inside(p.z));
    const ciTicks = ticksOn([ci_lb, beta, ci_ub], ciXpos - 0.007 * xr, ciXpos + 0.007 * xr);
    return {
      model, level: levelPct, k: yi.length, tau2, beta, se: fit.se, ci_lb, ci_ub, zcrit,
      x, y, ids: yi.map((_, i) => i + 1), slab: rows.map((r, i) => (r.label === undefined ? String(i + 1) : String(r.label))),
      resid: y.map((z, i) => z - beta * x[i]),
      xlim, zlim, asp, ciXpos, yaXpos,
      line: { x0: 0, z0: 0, x1: xmax, z1: xmax * beta },
      band: [{ x0: 0, z0: -zcrit, x1: xmax, z1: -zcrit + xmax * beta }, { x0: 0, z0: zcrit, x1: xmax, z1: zcrit + xmax * beta }],
      axisArc, ticks, labels, ciArc, ciTicks,
    };
  }

  // metafor::baujat(rma(yi, vi, method = model)).
  function baujat(rows, opts) {
    const { yi, vi } = checkInput(rows), { model, levelPct, alpha } = checkOpts(opts);
    const fit = fitModel(yi, vi, model, alpha), k = yi.length, x = [], y = [];
    let failed = 0;
    for (let i = 0; i < k; i++) {
      x.push((yi[i] - fit.beta) * (yi[i] - fit.beta) / (fit.tau2 + vi[i]));
      let del = null;
      try { del = fitModel(yi.filter((_, j) => j !== i), vi.filter((_, j) => j !== i), model, alpha); } catch (e) { failed++; }
      y.push(del ? (del.beta - fit.beta) * (del.beta - fit.beta) / (del.se * del.se) : NaN);
    }
    return { model, level: levelPct, k, tau2: fit.tau2, beta: fit.beta, x, y, ids: yi.map((_, i) => i + 1),
      slab: rows.map((r, i) => (r.label === undefined ? String(i + 1) : String(r.label))), failed };
  }

  // R control shown with the page's R call (same rule in forest-plot/pooling-options.js, Codex #881/#885): threshold and
  // tol are 1e-12 relative to the data scale S = max(1, range(yi)^2, max(vi)), since metafor compares the absolute tau^2
  // step with them (1e-12 cannot be met for tau^2 ~ 1e4: REML on 0, 100, 200, SE 1 stopped); tau2.max is
  // max(1e8, 100 * range^2) so large raw units fit. Data on a unit scale keep the reference control exactly.
  // Checked in R 4.5.1 / metafor 4.8 for REML/ML/PM/EB/SJ/DL/HE/HS on five inputs (0,100,200; 0,1e5,2e5; ...).
  const num = (x) => { const t = Number(x.toPrecision(3)); return (Math.abs(Math.log10(t) - Math.round(Math.log10(t))) < 1e-12 ? '1e' + Math.round(Math.log10(t)) : t.toExponential()).replace('e+', 'e'); };
  function controlFor(rows) {
    let lo = Infinity, hi = -Infinity, vmax = 0;
    for (const r of rows) {
      if (Number.isFinite(r.te)) { lo = Math.min(lo, r.te); hi = Math.max(hi, r.te); }
      if (Number.isFinite(r.se)) vmax = Math.max(vmax, r.se * r.se);
    }
    const range2 = hi > lo ? (hi - lo) * (hi - lo) : 0, S = Math.max(1, range2, vmax), tmax = Math.max(1e8, 100 * range2);
    if (!Number.isFinite(S) || !Number.isFinite(tmax)) return CONTROL;
    if (S === 1 && tmax === 1e8) return CONTROL;
    return 'threshold = ' + num(1e-12 * S) + ', tol = ' + num(1e-12 * S) + ', maxiter = 10000, tau2.max = ' + num(tmax);
  }
  const rStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
  // tau2.init: Fisher scoring (ML, REML, EB) climbs to the mode nearest its start; started at the panel's estimate (the
  // global maximum, shared ma-core search) R reproduces the panel instead of a lower mode (Codex #885: ML on yi 6.8,
  // -1.3, 0.3, 0.1, SE 5.43, .574, .088, 8.13 gave tau^2 0 from metafor's start, 0.3968 from this one). Same rule as
  // forest-plot/pooling-options.js (#881).
  function initFor(rows, model) {
    if (!['ML', 'REML', 'EB'].includes(model)) return '';
    let t;
    try { t = tau2Of(model, rows.map((r) => r.te), rows.map((r) => r.se * r.se)); } catch (e) { return ''; }
    return Number.isFinite(t) && t > 0 ? ', tau2.init = ' + Number(t.toPrecision(17)) : '';
  }
  // baujat(res) refits each deleted-study model from res's tau2.init, and Fisher scoring can then stop at a lower mode
  // than the panel's (Codex #885: REML on 7.5, 1, -5.5, -5.2, SE 4.669, .055, .062, .087 gave tau^2 29.74 without B, not
  // 0.0406, and B's y 0.0495, not 569.6). The replay refits each deletion as baujat() does, started at the panel's own
  // deleted-study tau^2, and computes baujat()'s x and y from them.
  function baujatR(rows, model, levelPct) {
    if (!['ML', 'REML', 'EB'].includes(model)) return 'bj <- baujat(res)    # returns x, y, ids, slab\n';   // no Fisher scoring, no start
    const init = rows.map((_, i) => {
      const sub = rows.filter((__, j) => j !== i);
      let t; try { t = tau2Of(model, sub.map((r) => r.te), sub.map((r) => r.se * r.se)); } catch (e) { return 'NA'; }
      return Number.isFinite(t) && t > 0 ? String(Number(t.toPrecision(17))) : 'NA';
    });
    return '# Baujat: baujat(res) would refit each deletion from res\'s tau^2 and can stop at a lower likelihood mode;\n' +
      '# each deleted-study fit here starts at the panel\'s own tau^2 for it (NA: metafor\'s start). Same x and y as baujat().\n' +
      'init.del <- c(' + init.join(', ') + ')\n' +
      'del <- t(sapply(seq_along(yi), function(i) tryCatch({\n' +
      '  cl <- list(' + controlFor(rows) + '); if (!is.na(init.del[i])) cl$tau2.init <- init.del[i]\n' +
      '  r <- rma(yi[-i], vi[-i], method = "' + model + '", level = ' + levelPct + ', test = "z", control = cl); c(coef(r), r$se)\n' +
      '}, error = function(e) c(NA, NA))))\n' +
      'bj <- data.frame(x = resid(res)^2 / (res$tau2 + vi), y = (del[, 1] - coef(res))^2 / del[, 2]^2, ids = seq_along(yi), slab = slab)\n' +
      'plot(bj$x, bj$y, type = "n", xlab = "Squared Pearson Residual", ylab = "Influence on Overall Result")   # as baujat(res)\n' +
      'text(bj$x, bj$y, bj$slab, cex = 0.8)\n';
  }
  function rCall(rows, opts) {
    const { model, levelPct } = checkOpts(opts);
    return 'library(metafor)  # 4.8-0\n' +
      'yi <- c(' + rows.map((r) => String(r.te)).join(', ') + ')\n' +
      'vi <- c(' + rows.map((r) => String(r.se * r.se)).join(', ') + ')\n' +
      'slab <- c(' + rows.map((r) => rStr(r.label)).join(', ') + ')\n' +
      'res <- rma(yi, vi, slab = slab, method = "' + model + '", level = ' + levelPct + ', test = "z",\n' +
      '           control = list(' + controlFor(rows) + initFor(rows, model) + '))\n' +
      'rad <- radial(res)   # galbraith(res); returns x, y, ids, slab\n' +
      baujatR(rows, model, levelPct) +
      'print(rad, digits = 15); print(bj, digits = 15)\n';
  }

  // One CSV: radial points, Baujat points, then the axis arc tick labels and the CI arc ticks.
  function csv(rad, bj) {
    const cell = (v) => {
      if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NA';
      let s = String(v);
      if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s)))) s = "'" + s; // spreadsheet formula guard
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [['part', 'model', 'level', 'ids', 'slab', 'x', 'y', 'value', 'label'].join(',')];
    rad.x.forEach((_, i) => lines.push(['radial', rad.model, rad.level, rad.ids[i], rad.slab[i], rad.x[i], rad.y[i], '', ''].map(cell).join(',')));
    bj.x.forEach((_, i) => lines.push(['baujat', bj.model, bj.level, bj.ids[i], bj.slab[i], bj.x[i], bj.y[i], '', ''].map(cell).join(',')));
    rad.labels.filter((t) => t.valid).forEach((t) => lines.push(['radial_axis_label', rad.model, rad.level, '', '', t.x, t.z, t.value, t.label].map(cell).join(',')));
    rad.ciTicks.forEach((t, i) => lines.push(['radial_ci_tick', rad.model, rad.level, '', ['ci.lb', 'estimate', 'ci.ub'][i], t.x0, t.z0, t.value, t.valid ? '' : 'outside plot'].map(cell).join(',')));
    lines.push(['radial_band', rad.model, rad.level, '', 'zcrit', '', '', rad.zcrit, ''].map(cell).join(','));
    return lines.join('\r\n') + '\r\n';
  }

  // ---- drawing ----
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : 'NA');
  // About five round tick values inside [lo, hi] (like R's axTicks/pretty), for the drawn axes only.
  function niceTicks(lo, hi) {
    const raw = (hi - lo) / 5 || Math.abs(hi) || 1, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
    const step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p, out = [];
    if (!isFinite(lo) || !isFinite(hi) || !(step > 0) || !isFinite(step)) return out;
    // Ticks by index, at most 12: v += step stalls when step is below one float step of v (an axis range of
    // ~1e-16 around 1 looped forever, Codex #885). Duplicates from rounding are dropped.
    const first = Math.ceil(lo / step - 1e-9);
    for (let i = 0; i < 12; i++) {
      const v = (first + i) * step;
      if (!(v <= hi + step * 1e-9)) break;
      const t = +v.toPrecision(12);
      if (out[out.length - 1] !== t) out.push(t);
    }
    return out;
  }
  function radialSvg(rad) {
    // par(pty = "s"): x and z ranges map to the same pixel size, so the arcs are circular as in R.
    const S = 300, L = 46, T = 14, R = 150, B = 40, W = L + S + R, H = T + S + B;
    const X = (v) => L + (v - rad.xlim[0]) / (rad.xlim[1] - rad.xlim[0]) * S, Z = (v) => T + S - (v - rad.zlim[0]) / (rad.zlim[1] - rad.zlim[0]) * S;
    const n = (v) => +v.toFixed(2);
    const s = [`<title>Radial (Galbraith) plot, ${esc(LABELS[rad.model])}, ${rad.level}% band</title>`];
    s.push(`<desc>Each point is a study at x = 1/sqrt(v + tau^2) and z = y/sqrt(v + tau^2) (tau^2 = ${esc(String(rad.tau2))}). The solid line through the origin has slope ${esc(f2(rad.beta))}, the model estimate; the shaded band is plus or minus ${esc(rad.zcrit.toFixed(3))}. The arc on the right is the effect-size scale; the short arc marks the confidence interval.</desc>`);
    s.push(`<path d="M${n(X(0))} ${n(Z(rad.band[1].z0))}L${n(X(rad.band[1].x1))} ${n(Z(rad.band[1].z1))}L${n(X(rad.band[0].x1))} ${n(Z(rad.band[0].z1))}L${n(X(0))} ${n(Z(rad.band[0].z0))}Z" fill="currentColor" fill-opacity="0.08" stroke="none" data-role="band"/>`);
    s.push(`<line data-role="line" x1="${n(X(0))}" y1="${n(Z(0))}" x2="${n(X(rad.line.x1))}" y2="${n(Z(rad.line.z1))}" stroke="currentColor"/>`);
    rad.band.forEach((b) => s.push(`<line data-role="band-edge" x1="${n(X(b.x0))}" y1="${n(Z(b.z0))}" x2="${n(X(b.x1))}" y2="${n(Z(b.z1))}" stroke="currentColor" stroke-dasharray="2 3"/>`));
    // x axis (pretty ticks) and the z axis ticks -2, 0, 2 (minor -4..4), as radial() draws them
    s.push(`<line x1="${L}" y1="${T + S}" x2="${L + S}" y2="${T + S}" stroke="currentColor" opacity="0.6"/>`);
    for (const v of niceTicks(rad.xlim[0], rad.xlim[1])) s.push(`<line x1="${n(X(v))}" y1="${T + S}" x2="${n(X(v))}" y2="${T + S + 4}" stroke="currentColor"/><text x="${n(X(v))}" y="${T + S + 15}" font-size="10" text-anchor="middle" fill="currentColor">${esc(+v.toPrecision(6))}</text>`);
    for (let v = -4; v <= 4; v++) if (v > rad.zlim[0] && v < rad.zlim[1]) s.push(`<line x1="${L}" y1="${n(Z(v))}" x2="${L - (v % 2 ? 3 : 5)}" y2="${n(Z(v))}" stroke="currentColor"/>` + (v % 2 === 0 && Math.abs(v) <= 2 ? `<text x="${L - 7}" y="${n(Z(v)) + 3}" font-size="10" text-anchor="end" fill="currentColor">${v}</text>` : ''));
    const poly = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + n(X(p.x)) + ' ' + n(Z(p.z))).join('');
    if (rad.axisArc.length) s.push(`<path data-role="axis-arc" d="${poly(rad.axisArc)}" fill="none" stroke="currentColor"/>`);
    rad.ticks.forEach((t) => { if (t.valid) s.push(`<line data-role="axis-tick" x1="${n(X(t.x0))}" y1="${n(Z(t.z0))}" x2="${n(X(t.x1))}" y2="${n(Z(t.z1))}" stroke="currentColor"/>`); });
    rad.labels.forEach((t) => { if (t.valid) s.push(`<text data-role="axis-label" data-value="${t.value}" x="${n(X(t.x)) + 2}" y="${n(Z(t.z)) + 3}" font-size="9" fill="currentColor">${esc(t.label)}</text>`); });
    if (rad.ciArc.length) s.push(`<path data-role="ci-arc" d="${poly(rad.ciArc)}" fill="none" stroke="currentColor"/>`);
    rad.ciTicks.forEach((t) => { if (t.valid) s.push(`<line data-role="ci-tick" x1="${n(X(t.x0))}" y1="${n(Z(t.z0))}" x2="${n(X(t.x1))}" y2="${n(Z(t.z1))}" stroke="currentColor"/>`); });
    rad.x.forEach((xi, i) => {
      const out = Math.abs(rad.resid[i]) > rad.zcrit;
      s.push(`<g data-i="${i}"><title>${esc(rad.slab[i])}: x ${esc(xi.toPrecision(5))}, z ${esc(rad.y[i].toPrecision(5))}${out ? ', outside the band' : ''}</title><circle cx="${n(X(xi))}" cy="${n(Z(rad.y[i]))}" r="3.5" fill="${out ? 'var(--warn)' : 'var(--accent)'}" fill-opacity="0.7" stroke="currentColor" stroke-width="0.6"/></g>`);
    });
    s.push(`<text x="${L + S / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="currentColor">${rad.model === 'FE' ? 'x = 1/sqrt(v)' : 'x = 1/sqrt(v + tau²)'}</text>`);
    s.push(`<text x="12" y="${T + S / 2}" transform="rotate(-90 12 ${T + S / 2})" text-anchor="middle" font-size="11" fill="currentColor">${rad.model === 'FE' ? 'z = y/sqrt(v)' : 'z = y/sqrt(v + tau²)'}</text>`);
    return { viewBox: `0 0 ${W} ${H}`, inner: s.join('') };
  }
  function baujatSvg(bj) {
    const W = 600, H = 300, L = 56, R = 20, T = 16, B = 42, pw = W - L - R, ph = H - T - B;
    const fx = bj.x.filter(Number.isFinite), fy = bj.y.filter(Number.isFinite);
    const xr = [Math.min(...fx), Math.max(...fx)], yr = fy.length ? [Math.min(...fy), Math.max(...fy)] : [0, 1]; // range(), as baujat()
    const pad = (r) => { const d = (r[1] - r[0]) || Math.abs(r[0]) || 1; return [r[0] - 0.04 * d, r[1] + 0.04 * d]; }; // xaxs = "r"
    const xd = pad(xr), yd = pad(yr), n = (v) => +v.toFixed(2);
    const X = (v) => L + (v - xd[0]) / (xd[1] - xd[0]) * pw, Y = (v) => T + ph - (v - yd[0]) / (yd[1] - yd[0]) * ph;
    const s = [`<title>Baujat plot, ${esc(LABELS[bj.model])}</title>`];
    s.push(`<rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="none" stroke="currentColor" opacity="0.5"/>`);
    bj.x.forEach((xi, i) => {
      if (!Number.isFinite(xi) || !Number.isFinite(bj.y[i])) return;
      s.push(`<g data-i="${i}"><title>${esc(bj.slab[i])}: x ${esc(xi.toPrecision(5))}, y ${esc(bj.y[i].toPrecision(5))}</title><text x="${n(X(xi))}" y="${n(Y(bj.y[i])) + 3}" font-size="10" text-anchor="middle" fill="currentColor">${bj.ids[i]}</text></g>`);
    });
    for (const v of niceTicks(xd[0], xd[1])) s.push(`<line x1="${n(X(v))}" y1="${T + ph}" x2="${n(X(v))}" y2="${T + ph + 4}" stroke="currentColor"/><text x="${n(X(v))}" y="${T + ph + 15}" font-size="9" text-anchor="middle" fill="currentColor">${esc(String(v))}</text>`);
    for (const v of niceTicks(yd[0], yd[1])) s.push(`<line x1="${L}" y1="${n(Y(v))}" x2="${L - 4}" y2="${n(Y(v))}" stroke="currentColor"/><text x="${L - 6}" y="${n(Y(v)) + 3}" font-size="9" text-anchor="end" fill="currentColor">${esc(String(v))}</text>`);
    s.push(`<text x="${L + pw / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="currentColor">${bj.model === 'FE' ? 'Contribution to Overall Heterogeneity' : 'Squared Pearson Residual'}</text>`);
    s.push(`<text x="14" y="${T + ph / 2}" transform="rotate(-90 14 ${T + ph / 2})" text-anchor="middle" font-size="11" fill="currentColor">Influence on Overall Result</text>`);
    return { viewBox: `0 0 ${W} ${H}`, inner: s.join('') };
  }

  // ---- panel ----
  const el = (id) => document.getElementById(id);
  let last = null, lastKey = null;
  const keyNow = () => el('src').value + '\u0000' + el('radre-model').value + '\u0000' + el('radre-level').value;
  function clear(msg) {
    last = null; lastKey = null;
    if (!el('radre-status')) return;
    g.__almInfluenceWarnings([], 'radre-warn');
    for (const id of ['radre-radial', 'radre-baujat']) { el(id).innerHTML = ''; el(id).style.display = 'none'; }
    el('radre-ticks').innerHTML = ''; el('radre-r').textContent = ''; el('radre-fit').textContent = '';
    el('radre-csv').disabled = true;
    el('radre-status').textContent = msg || 'Not calculated for the current input.';
  }
  function run() {
    clear('Calculating…');
    const opts = { model: el('radre-model').value, level: el('radre-level').value.trim() };
    try {
      if (!/^[0-9]*\.?[0-9]+$/.test(opts.level)) throw Error('The level must be a percentage from 50 to below 100 (for example 95).');
      const p = g.__almInfluenceParse(el('src').value);
      g.__almInfluenceWarnings(p.warnings, 'radre-warn');
      if (p.errors.length) throw Error(p.errors.length + ' input line(s) could not be read; fix the input first.');
      const rad = radial(p.rows, opts), bj = baujat(p.rows, opts);
      for (const [id, d] of [['radre-radial', radialSvg(rad)], ['radre-baujat', baujatSvg(bj)]]) { el(id).setAttribute('viewBox', d.viewBox); el(id).innerHTML = d.inner; el(id).style.display = ''; }
      el('radre-fit').textContent = LABELS[rad.model] + ': estimate (slope) ' + rad.beta.toFixed(4) + ', ' + rad.level + '% CI ' + rad.ci_lb.toFixed(4) + ' to ' + rad.ci_ub.toFixed(4) +
        ', tau² = ' + rad.tau2.toFixed(4) + '; band ±' + rad.zcrit.toFixed(4) + '. Outside the band: ' + rad.resid.filter((r) => Math.abs(r) > rad.zcrit).length + ' of ' + rad.k + ' studies.';
      el('radre-ticks').innerHTML = '<table class="diag"><caption>Effect-size arc of the radial plot: tick values as metafor labels them (formatC, 2 decimals) and their plot coordinates</caption><thead><tr><th scope="col">Tick value</th><th scope="col">Label</th><th scope="col">x</th><th scope="col">z</th></tr></thead><tbody>' +
        rad.labels.filter((t) => t.valid).map((t) => '<tr><td>' + esc(t.value.toPrecision(8)) + '</td><td>' + esc(t.label) + '</td><td>' + esc(t.x.toFixed(4)) + '</td><td>' + esc(t.z.toFixed(4)) + '</td></tr>').join('') + '</tbody></table>';
      el('radre-r').textContent = rCall(p.rows, opts);
      el('radre-status').textContent = 'k = ' + rad.k + '.' + (bj.failed ? ' ' + bj.failed + ' leave-one-out refit(s) failed; those Baujat points are NA, as in metafor.' : '');
      last = { rad, bj }; lastKey = keyNow(); el('radre-csv').disabled = false;
    } catch (e) { clear('Not calculated: ' + e.message); }
  }
  function download() {
    // Never export coordinates for an input other than the one they were calculated from.
    if (!last || lastKey !== keyNow()) { clear(); return; }
    const blob = new Blob([csv(last.rad, last.bj)], { type: 'text/csv' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'radial-baujat-' + last.rad.model + '.csv'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  function attach() {
    if (!el('radre-run')) return;
    el('radre-run').addEventListener('click', run);
    el('radre-csv').addEventListener('click', download);
    el('src').addEventListener('input', () => clear());
    el('radre-model').addEventListener('change', () => clear());
    el('radre-level').addEventListener('input', () => clear());
    // Some loaders (restore, CSV upload, reset) set the input without an input event; the main table re-renders then.
    if (el('body') && typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (last && lastKey !== keyNow()) clear(); }).observe(el('body'), { childList: true });
  }
  g.AlmRadialRE = { MODELS, LABELS, CONTROL, controlFor, qnormR, fmtC, seqLen, niceTicks, radial, baujat, rCall, csv, radialSvg, baujatSvg, run, clear, last: () => last };
  if (typeof document !== 'undefined' && document.getElementById) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach(); }
  if (typeof module !== 'undefined' && module.exports) module.exports = g.AlmRadialRE;
})(typeof window !== 'undefined' ? window : globalThis);
