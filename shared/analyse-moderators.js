/* AlmModerators: subgroup analysis and one-moderator meta-regression for Analyse my data.
 * Inputs are the effects built by AlmAnalyse.toEffects (fx.studies[{label,yi,vi,row}]) and a column of the pasted table.
 * Uses AlmMaCore for pooling. Does not touch ma-core.js.
 *
 * subgroups(fx, labelOf): per-group REML pool (Hartung-Knapp CI as the page's main analysis), tau-squared separate per group,
 *   Q-between = weighted squared spread of the group estimates (z-based RE weights, df = groups - 1), refusing groups of one study.
 * metaReg(fx, xOf): REML tau-squared given x (restricted likelihood), Knapp-Hartung t(k-2) test and CI for slope (metafor test="knha"),
 *   QE (FE weights, df k-2) and R-squared = 1 - tau2(x)/tau2(none), floored at 0. */
(function (global) {
  "use strict";
  function core() { return global.AlmMaCore || (typeof require !== "undefined" ? require("./ma-core.js") : null); }
  function missing(x) { return x === undefined || x === null || /^(|na|n\/a|nan|\.|-)$/i.test(String(x).trim()); }
  function caution(k) { return " These comparisons are observational across studies, not evidence of causation." + (k < 10 ? " With fewer than 10 studies the test has low power." : ""); }
  function num(x) { if (x === undefined || x === null) return NaN; var s = String(x).trim(); if (s === "" || /^(na|n\/a|nan|\.|-)$/i.test(s)) return NaN; return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN; }
  // ---- distributions (self-contained) ----
  function lg(z) { var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6], y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t); var s = 1.000000000190015; for (var j = 0; j < 6; j++) { y++; s += c[j] / y; } return -t + Math.log(2.5066282746310005 * s / z); }
  function bcf(a, b, x) { var FP = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < FP) d = FP; d = 1 / d; var h = d;
    for (var m = 1; m <= 300; m++) { var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break; } return h; }
  function bi(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1; var bt = Math.exp(lg(a + b) - lg(a) - lg(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * bcf(a, b, x) / a : 1 - bt * bcf(b, a, 1 - x) / b; }
  function tTwoSided(t, df) { return bi(df / 2, 0.5, df / (df + t * t)); }
  function chisqUpper(q, df) { // regularised upper incomplete gamma Q(df/2, q/2)
    var a = df / 2, x = q / 2; if (x <= 0) return 1;
    if (x < a + 1) { var s = 1 / a, t = s; for (var n = 1; n < 1000; n++) { t *= x / (a + n); s += t; if (Math.abs(t) < Math.abs(s) * 1e-15) break; } return 1 - s * Math.exp(-x + a * Math.log(x) - lg(a)); }
    var FP = 1e-300, b = x + 1 - a, c = 1 / FP, d = 1 / b, h = d; for (var i = 1; i < 1000; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < FP) d = FP; c = b + an / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break; }
    return Math.exp(-x + a * Math.log(x) - lg(a)) * h;
  }
  function back(v, sc) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; }

  // ---- column classification ----
  function extraColumns(table, det) {
    // Exclude every mapped outcome/uncertainty/count input, including redundant
    // CI bounds in effect/SE tables. Unused treatment guesses (e.g. "group")
    // remain valid candidates, as do year and other explanatory columns.
    var roles = {binary:['ev1','n1','ev0','n0'], continuous:['m1','sd1','n1','m0','sd0','n0'],
      correlation:['r','n'], proportion:['events','total'], 'effect-se':['est','se','vi'], 'effect-ci':['est','lo','hi']}[det.type];
    if (!roles) return [];
    var used = {}; roles.concat(['label','est','se','vi','lo','hi','n','events','total',
      'ev1','n1','ev0','n0','m1','sd1','m0','sd0','r','mean','sd','tp','fp','fn','tn',
      'post','pre','none1','none0']).forEach(function(k) { if(det.mapping[k] !== undefined) used[det.mapping[k]]=true; });
    var out = [];
    table.headers.forEach(function (h, j) {
      if (used[j] || !String(h).trim()) return;
      var vals = table.rows.map(function (r) { return r[j]; }), filled = vals.filter(function (v) { return !missing(v); });
      var nums = filled.map(num), numeric = !filled.length || nums.some(isFinite), distinct = Object.create(null); filled.forEach(function (v) { distinct[String(v).trim()] = 1; });
      var nd = Object.keys(distinct).length;
      // A malformed cell must not hide a numeric candidate. The fit filters
      // individual rows and explains exclusions, including insufficient data.
      // Categories can hold numbers too ("2", "2/3", "3"), so a mixed column that
      // repeats its values is offered both ways, the more likely reading first.
      var nNum = nums.filter(isFinite).length, asNumber = { index: j, name: String(h), kind: "numeric" }, asGroup = { index: j, name: String(h), kind: "group" };
      var grouped = nNum < filled.length && nd <= Math.max(2, Math.floor(filled.length / 2));
      if (numeric && grouped) out.push.apply(out, nNum * 2 > filled.length ? [asNumber, asGroup] : [asGroup, asNumber]);
      else if (numeric) out.push(asNumber);
      else if (grouped) out.push(asGroup);
    });
    return out;
  }

  // ---- subgroup analysis ----
  function subgroups(fx, labelOf) {
    var C = core(), by = Object.create(null), order = [], dropped = [];
    fx.studies.forEach(function (s) { var value = labelOf(s), g = missing(value) ? "" : String(value).trim(); if (g === "") { dropped.push(s.label); return; } if (!by[g]) { by[g] = []; order.push(g); } by[g].push(s); });
    var ok = order.filter(function (g) { return by[g].length >= 2; }), single = order.filter(function (g) { return by[g].length < 2; });
    if (single.length || ok.length < 2) return { ok: false, error: "Subgroup analysis needs at least two groups with two or more studies each" + (single.length ? " (these groups have one study: " + single.join(", ") + ")" : "") + ".", single: single };
    var groups = ok.map(function (g) {
      var yi = by[g].map(function (s) { return s.yi; }), vi = by[g].map(function (s) { return s.vi; }), kn = by[g].length >= 2;
      var f = C.pool(yi, vi, { method: "REML", knha: kn }), z = C.pool(yi, vi, { method: "REML", knha: false });
      return { name: g, k: by[g].length, mu: f.mu, ciLo: f.ciLo, ciHi: f.ciHi, tau2: f.tau2, I2: f.I2, seZ: z.se,
        shown: { est: back(f.mu, fx.scale), lo: back(f.ciLo, fx.scale), hi: back(f.ciHi, fx.scale) } };
    });
    var sw = 0, swm = 0; groups.forEach(function (g) { var w = 1 / (g.seZ * g.seZ); sw += w; swm += w * g.mu; });
    var mbar = swm / sw, Q = 0; groups.forEach(function (g) { Q += Math.pow(g.mu - mbar, 2) / (g.seZ * g.seZ); });
    var df = groups.length - 1;
    return { ok: true, groups: groups, Qb: Q, df: df, p: chisqUpper(Q, df), single: single, unlabelled: dropped,
      note: "Each group has its own tau-squared. Q-between uses the groups' normal-theory standard errors (no Hartung-Knapp adjustment); the group intervals shown use Hartung-Knapp. This is not the common-tau-squared categorical moderator test." + caution(fx.studies.length - dropped.length) };
  }

  // ---- meta-regression (one moderator) ----
  function wls(y, v, x, t2) { // y on [1, x] with weights 1/(v+t2): returns beta, cov, logdetXWX, rss
    var k = y.length, s0 = 0, sx = 0, sy = 0, w = [];
    for (var i = 0; i < k; i++) { var wi = 1 / (v[i] + t2); w.push(wi); s0 += wi; sx += wi*x[i]; sy += wi*y[i]; }
    var mx = sx/s0, my = sy/s0, sxx = 0, sxy = 0;
    for (i = 0; i < k; i++) { sxx += w[i]*Math.pow(x[i]-mx,2); sxy += w[i]*(x[i]-mx)*(y[i]-my); }
    var beta1 = sxy/sxx, beta0 = my-beta1*mx, rss = 0, score = 0;
    for (i = 0; i < k; i++) {
      var e = y[i]-my-beta1*(x[i]-mx); rss += w[i]*e*e;
      score += w[i]*w[i]*e*e - w[i] + w[i]*w[i]*(1/s0 + Math.pow(x[i]-mx,2)/sxx);
    }
    return { b0: beta0, b1: beta1, v00: 1/s0+mx*mx/sxx, v11: 1/sxx, v01: -mx/sxx, det: s0*sxx, rss: rss, score: score, w: w };
  }

  function remlLL(y, v, x, t2) { var f = wls(y, v, x, t2), s = 0; for (var i = 0; i < y.length; i++) s += Math.log(v[i] + t2); return -0.5 * (s + Math.log(f.det) + f.rss); }
  function remlTau2(y, v, x) {
    var k = y.length, m = y.reduce(function (a, b) { return a + b; }, 0) / k, vy = y.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / Math.max(1, k - 1);
    // Normalize variance units and remove an affine trend (which leaves REML
    // unchanged). This avoids cancellation when the fitted trend dwarfs noise.
    var scale = Math.max(vy, Math.max.apply(null, v)), rootScale = Math.sqrt(scale);
    if (!(scale > 0) || !isFinite(scale)) return NaN;
    var trend = wls(y, v, x, 0);
    y = y.map(function (a, i) { return (a - trend.b0 - trend.b1*x[i]) / rootScale; });
    v = v.map(function (a) { return a / scale; });
    var best = 0, bl = remlLL(y,v,x,0), left = 0, sl = wls(y,v,x,0).score;
    if (!isFinite(bl) || !isFinite(sl)) return NaN;
    var positiveAtZero = sl > 0, found = false;
    // Search score sign changes, not sampled likelihood values. Begin below
    // the smallest sampling variance, even when raw outcome variance is huge.
    // Continue after the first mode: unequal variances can give multiple modes.
    var upper = 1e12, right = Math.min.apply(null,v)*1e-8;
    if (!(right > 0)) return NaN;
    while (left < upper) {
      right = Math.min(right,upper);
      var sr = wls(y,v,x,right).score;
      if (!isFinite(sr)) return NaN;
      if (sl > 0 && sr <= 0) {
        var a = left, b = right;
        for (var i=0;i<100;i++) {
          var mid = a+(b-a)/2, sm = wls(y,v,x,mid).score;
          if (!isFinite(sm)) return NaN;
          if (mid === a || mid === b) break;
          if (sm > 0) a=mid; else b=mid;
        }
        var t2 = a+(b-a)/2, ll = remlLL(y,v,x,t2);
        if (!isFinite(ll)) return NaN;
        if (ll > bl || (positiveAtZero && !found)) { best=t2; bl=ll; }
        found=true;
      }
      left=right; sl=sr; right*=2;
    }
    // A missing bracket must not masquerade as a zero-heterogeneity estimate.
    if (sl > 0 || (positiveAtZero && !found)) return NaN;
    return best*scale;
  }
  function metaReg(fx, xOf) {
    var C = core(), S = [], x = [], excludedRows = [];
    fx.studies.forEach(function (s) {
      var value = xOf(s), n = num(value);
      if (isFinite(n)) { S.push(s); x.push(n); }
      else excludedRows.push({ row: s.row, label: s.label, reason: missing(value) ? "missing moderator value" : "non-numeric moderator value" });
    });
    var k = S.length;
    function refuse(error) { return { ok: false, error: error, k: k, excluded: excludedRows.length, excludedRows: excludedRows }; }
    if (k < 3) return refuse("Meta-regression needs at least 3 studies with a numeric moderator value; " + k + " remain after exclusions.");
    var y = S.map(function (s) { return s.yi; }), v = S.map(function (s) { return s.vi; });
    if (Math.max.apply(null, x) === Math.min.apply(null, x)) return refuse("The moderator is constant (the same value in every study), so there is nothing to regress on.");
    var mean = x.reduce(function(a,b){return a+b;},0)/k;
    var centered = x.reduce(function(a,b){return a+Math.pow(b-mean,2);},0), raw = x.reduce(function(a,b){return a+b*b;},0);
    if (!(centered > 1e-14*raw)) return refuse("The moderator is numerically collinear with the intercept; recenter or rescale the column.");
    var t2 = remlTau2(y, v, x), f = wls(y, v, x, t2), df = k - 2, s2 = f.rss / df;
    var se = Math.sqrt(s2 * f.v11), se0 = Math.sqrt(s2 * f.v00), tcrit = C._qt(0.975, df), t = f.b1 / se, p = tTwoSided(t, df);
    if (![t2,f.b1,se,t,p].every(isFinite) || !(se > 0)) return refuse("The moderator fit is degenerate or numerically collinear; no reliable test can be reported.");
    var fe = wls(y, v, x, 0), t20 = C.pool(y, v, { method: "REML" }).tau2, R2 = t20 > 0 ? Math.max(0, 100 * (t20 - t2) / t20) : 0;
    return { ok: true, k: k, slope: f.b1, se: se, ciLo: f.b1 - tcrit * se, ciHi: f.b1 + tcrit * se, t: t, df: df, p: p, QM: t*t, excluded: excludedRows.length, excludedRows: excludedRows, intercept: f.b0, seIntercept: se0, tau2: t2, tau2None: t20, R2: R2, QE: fe.rss, QEp: chisqUpper(fe.rss, df),
      xmin: Math.min.apply(null, x), xmax: Math.max.apply(null, x), points: S.map(function (s, i) { return { label: s.label, x: x[i], y: y[i], v: v[i] }; }),
      note: "Random-effects REML with one moderator; slope test and interval use the Knapp-Hartung adjustment (t with k-2 df). The omnibus moderator statistic QM is F = t-squared with 1 and k-2 df." + caution(k) };
  }
  function rScript(table, det, fx) {
    var L = [], vector = function(a) { return 'c(' + a.join(', ') + ')'; };
    extraColumns(table,det).forEach(function(c) {
      var cell = function(s) { return table.rows[s.row-1][c.index]; };
      var r = c.kind === 'numeric' ? metaReg(fx,cell) : subgroups(fx,cell);
      // A column name may contain newlines; quote it as R data, never code.
      L.push('local({', '  cat("\\nExploratory moderator: ", ' + JSON.stringify(c.name) + ', "\\n")',
        '  # Observational across studies; low power with fewer than 10 studies.');
      if (!r.ok) { L.push('  cat(' + JSON.stringify(r.error+'\n') + ')','})'); return; }
      var S = fx.studies.filter(function(s) { return c.kind === 'numeric' ? isFinite(num(cell(s))) : !missing(cell(s)); });
      L.push('  y <- '+vector(S.map(function(s){return s.yi;})), '  v <- '+vector(S.map(function(s){return s.vi;})),
        '  ctl <- list(threshold=1e-10, maxiter=10000)');
      if(c.kind === 'numeric') {
        L.push('  x <- '+vector(S.map(function(s){return num(cell(s));})),
          '  fit <- rma(y, v, mods=~x, method="REML", test="knha", control=ctl)',
          '  print(fit)', '  print(c(R2=fit$R2, QE=fit$QE, QM=fit$QM))');
      } else {
        L.push('  group <- '+vector(S.map(function(s){return JSON.stringify(String(cell(s)).trim());})),
          '  fits <- lapply(unique(group), function(g) { i <- group == g; rma(y[i], v[i], method="REML", test="knha", control=ctl) })',
          '  names(fits) <- unique(group)', '  print(fits)',
          '  # Separate tau2 per group; Q-between uses normal-theory, NOT KH, variances.',
          '  zfits <- lapply(unique(group), function(g) { i <- group == g; rma(y[i], v[i], method="REML", test="z", control=ctl) })',
          '  b <- vapply(zfits, function(f) as.numeric(coef(f)), 0.0)',
          '  w <- 1/vapply(zfits, function(f) f$se, 0.0)^2',
          '  Qb <- sum(w*(b-sum(w*b)/sum(w))^2)',
          '  print(c(Qbetween=Qb, df=length(b)-1, p=pchisq(Qb, length(b)-1, lower.tail=FALSE)))');
      }
      L.push('})');
    });
    return L.length ? '\n# Exploratory analyses of all candidate extra columns (separate from the main analysis).\n'+L.join('\n')+'\n' : '';
  }
  // A column that holds an effect size, its standard error, variance, interval, weight or another number the page derived is the
  // outcome itself or built from it: comparing studies by it is circular, so the page never offers it as a moderator.
  function circularName(name) {
    return /(^|[^a-z])(se|sei|sem|std\.? ?err\w*|standard ?errors?|variances?|var|yi|vi|effects?( ?sizes?)?|es|smd|md|hedges\W*g|cohen\W*d|log\W*(or|rr|hr)|ln\W*(or|rr|hr)|derived|lower|upper|lcl|ucl|ci|weights?|z|p|pvalue)([^a-z]|$)/i.test(String(name).replace(/_/g, " "));
  }
  // Subgroups with one or two studies: their estimate rests on almost nothing and a group of one has no heterogeneity at all.
  function smallGroupNote(groups) {
    var tiny = (groups || []).filter(function (q) { return q.k <= 2; });
    if (!tiny.length) return "";
    return "Group" + (tiny.length > 1 ? "s " : " ") + tiny.map(function (q) { return "'" + q.name + "' (" + q.k + (q.k === 1 ? " study" : " studies") + ")"; }).join(", ") + (tiny.length > 1 ? " have" : " has") + " only one or two studies, so " + (tiny.length > 1 ? "their estimates are" : "its estimate is") + " very imprecise and I-squared means little (it is undefined for a single study). A difference between groups that rests on such a group should not be read as a finding.";
  }
  var api = { circularName: circularName, smallGroupNote: smallGroupNote, rScript: rScript, extraColumns: extraColumns, subgroups: subgroups, metaReg: metaReg, _tTwoSided: tTwoSided, _chisqUpper: chisqUpper, _num: num };
  global.AlmModerators = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
