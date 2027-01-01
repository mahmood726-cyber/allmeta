/* multilevel-ma/influence-engine.js: which study (cluster) drives the three-level result, and an orchard plot.
 *
 * Leave-one-cluster-out diagnostics for the intercept-only three-level model, as metafor does them:
 *   res <- rma.mv(yi, vi, random = ~ 1 | study/esid, data = dat)           (REML)
 *   cooks.distance(res, cluster = study)   refits without each study (variance components re-estimated)
 *   dfbetas(res, cluster = study)          change in the estimate in units of the leave-one-out SE
 * Cook's distance of study i is (b - b(-i))^2 / vb with vb the full-data variance of the estimate (one coefficient);
 * DFBETAS is (b - b(-i)) / sqrt(vb*), where vb* is the variance of the estimate in the FULL data with the variance
 * components fixed at their leave-one-out values (metafor's .dfbetas.rma.mv does exactly this). The refits use shared/multilevel-reml.js, the engine of the page's REML result. */
(function (root) {
  'use strict';
  var finite = Number.isFinite;
  function fail(msg) { var e = new Error(msg); e.refusal = true; throw e; }

  // Variance of the GLS estimate of mu in all rows with the variance components fixed: 1 / sum over clusters of 1' S^-1 1,
  // S = s3 11' + diag(s2 + v), by Sherman-Morrison (1' S^-1 1 = q / (1 + s3 q), q = sum 1 / (s2 + v)).
  function fixedVar(rows, s2, s3) {
    var by = Object.create(null), tot = 0;
    rows.forEach(function (r) { var c = String(r.cluster); by[c] = (by[c] || 0) + 1 / (s2 + r.v); });
    Object.keys(by).forEach(function (c) { tot += by[c] / (1 + s3 * by[c]); });
    return 1 / tot;
  }

  // True when every study has one effect: V = diag(s3 + s2 + v), so REML determines the sum s3 + s2 and not the split.
  function oneEach(rows) { var n = Object.create(null); return rows.every(function (r) { var c = String(r.cluster); n[c] = (n[c] || 0) + 1; return n[c] === 1; }); }
  var NOTE = 'without it every study has one effect: the two variances cannot be separated, so DFBETAS is not defined';

  function influence(rows) {
    var M = root.AlmMultilevelREML || (typeof require === 'function' ? require('../shared/multilevel-reml.js') : null);
    if (!M || typeof M.fit !== 'function') fail('The REML engine is not loaded.');
    var ids = [], seen = Object.create(null);
    rows.forEach(function (r) { var c = String(r.cluster); if (!seen[c]) { seen[c] = 1; ids.push(c); } });
    if (ids.length < 3) fail('Leave-one-study-out needs at least 3 studies (clusters); with ' + ids.length + ' one refit would have fewer than 2.');
    var full = M.fit(rows);
    if (!full || !finite(full.mu) || !finite(full.se) || !(full.se > 0)) fail('The full-data model did not fit, so no refit can be compared with it.');
    var fullOne = oneEach(rows);
    var out = ids.map(function (c) {
      var rest = rows.filter(function (r) { return String(r.cluster) !== c; });
      var f = null; try { f = M.fit(rest); } catch (e) { f = null; }
      if (!f || !finite(f.mu) || !finite(f.se) || !(f.se > 0)) return { cluster: c, k: rows.length - rest.length, error: 'refit failed' };
      var d = full.mu - f.mu;
      // The estimate, its SE and Cook's distance depend on the sum of the variances only; the DFBETAS denominator is taken
      // in the full data, where the split matters (unless the full data also has one effect per study).
      if (!fullOne && oneEach(rest)) return { cluster: c, k: rows.length - rest.length, mu: f.mu, se: f.se, delta: d, cook: d * d / (full.se * full.se), dfbetas: NaN, sigma2Between: NaN, sigma2Within: NaN, note: NOTE };
      return { cluster: c, k: rows.length - rest.length, mu: f.mu, se: f.se, delta: d, cook: d * d / (full.se * full.se), dfbetas: d / Math.sqrt(fixedVar(rows, f.sigma2Within, f.sigma2Between)),
        sigma2Between: f.sigma2Between, sigma2Within: f.sigma2Within };
    });
    return { full: full, rows: out };
  }

  function rCall(rows) {
    var num = function (a) { return 'c(' + a.join(', ') + ')'; }, esc = function (s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; };
    var ids = []; rows.forEach(function (r, i) { ids.push(i + 1); });
    return ['library(metafor)',
      'dat <- data.frame(study = ' + num(rows.map(function (x) { return esc(x.cluster); })) + ',',
      '                  esid  = ' + num(ids) + ',',
      '                  yi = ' + num(rows.map(function (x) { return String(x.y); })) + ',',
      '                  vi = ' + num(rows.map(function (x) { return String(x.v); })) + ')',
      'res <- rma.mv(yi, vi, random = ~ 1 | study/esid, data = dat)',
      'cooks.distance(res, cluster = dat$study)',
      'dfbetas(res, cluster = dat$study)'].join('\n');
  }

  function csv(r) {
    var n = function (v) { return finite(v) ? String(v) : ''; }, q = function (s) { var t = String(s); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    var L = ['study,effects,estimate_without,se_without,change,cooks_distance,dfbetas,between_without,within_without,note'];
    r.rows.forEach(function (x) { L.push([q(x.cluster), x.k, n(x.mu), n(x.se), n(x.delta), n(x.cook), n(x.dfbetas), n(x.sigma2Between), n(x.sigma2Within), q(x.note || x.error || '')].join(',')); });
    return L.join('\n');
  }

  // Orchard plot as SVG text: every effect (circle area proportional to precision 1/se), the pooled estimate with its
  // confidence interval (thick) and prediction interval (thin), as orchaRd draws it for an intercept-only model.
  function orchard(rows, est) {
    var W = 640, H = 300, L = 60, R = 20, T = 20, B = 50;
    var lo = Math.min(est.piLo, est.ciLo), hi = Math.max(est.piHi, est.ciHi);
    rows.forEach(function (r) { lo = Math.min(lo, r.y); hi = Math.max(hi, r.y); });
    var pad = (hi - lo) * 0.05 || 1; lo -= pad; hi += pad;
    var X = function (v) { return L + (v - lo) / (hi - lo) * (W - L - R); };
    var maxP = Math.max.apply(null, rows.map(function (r) { return 1 / Math.sqrt(r.v); })), cy = T + (H - T - B) / 2;
    var s = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Orchard plot: each effect size as a circle sized by precision, the pooled estimate with its confidence and prediction intervals">'];
    if (lo < 0 && hi > 0) s.push('<line x1="' + X(0) + '" x2="' + X(0) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="#888" stroke-dasharray="4 3"/>');
    var seed = 12345, rnd = function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    rows.forEach(function (r) {
      var rad = 12 * Math.sqrt((1 / Math.sqrt(r.v)) / maxP); // area proportional to 1/se
      s.push('<circle cx="' + X(r.y).toFixed(2) + '" cy="' + (cy - 70 + rnd() * 140).toFixed(2) + '" r="' + rad.toFixed(2) + '" fill="#2a6fb0" fill-opacity="0.35" stroke="#2a6fb0"/>');
    });
    s.push('<line x1="' + X(est.piLo) + '" x2="' + X(est.piHi) + '" y1="' + cy + '" y2="' + cy + '" stroke="#111" stroke-width="1.5"/>');
    s.push('<line x1="' + X(est.ciLo) + '" x2="' + X(est.ciHi) + '" y1="' + cy + '" y2="' + cy + '" stroke="#111" stroke-width="6"/>');
    s.push('<circle cx="' + X(est.mu) + '" cy="' + cy + '" r="5" fill="#fff" stroke="#111" stroke-width="2"/>');
    var step = (hi - lo) / 5;
    for (var i = 0; i <= 5; i++) { var v = lo + i * step; s.push('<text x="' + X(v).toFixed(1) + '" y="' + (H - B + 18) + '" font-size="11" text-anchor="middle">' + Number(v.toPrecision(3)) + '</text>'); }
    s.push('<text x="' + (L + (W - L - R) / 2) + '" y="' + (H - 8) + '" font-size="12" text-anchor="middle">Effect size (circle area = precision; thick bar = 95% CI; thin bar = 95% prediction interval)</text></svg>');
    return s.join('');
  }

  var api = { influence: influence, rCall: rCall, csv: csv, orchard: orchard };
  root.AlmMlmaInfluence = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
