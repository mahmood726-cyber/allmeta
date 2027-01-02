/* shared/prediction-model.js — meta-analysis of prediction model performance.
 *
 * The frequentist two-stage analysis of R's metamisc::valmeta (Debray et al., BMJ 2017;356:i6460 and
 * Stat Methods Med Res 2019;28:2768-86): the c-statistic (concordance) and the total observed:expected
 * ratio of each validation study are put on a common scale with a standard error, by the first route the
 * reported information allows, and pooled by inverse variance with a random effect.
 *
 *   cstat(rows, opts)   = metamisc::ccalc    rows: { cstat, se, cilb, ciub, cilv, sdLP, N, O, Po }
 *   oe(rows, opts)      = metamisc::oecalc   rows: { OE, se, cilb, ciub, cilv, EO, EOse, N, O, E, Po, Pose, Pe }
 *   valmeta(measure, rows, opts)             opts: { scale, method, test, level, approx, add, asMetamisc }
 *
 * A missing value is null, undefined or NaN. Standard errors from N and events follow Newcombe (Stat Med
 * 2006;25:559-73) method 4 (default) or the Hanley-McNeil formula (method 2). The between-study variance
 * comes from shared/ma-core.js; normal and t quantiles from shared/rate-glmm.js.
 *
 * One deliberate difference from metamisc 0.4.0: for a c-statistic derived from the standard deviation of
 * the linear predictor on the logit scale, metamisc puts logit(c) into the variance formula where c
 * belongs. This file uses c; opts.asMetamisc = true reproduces the package (used by the tests only).
 *
 * Browser: window.AlmPredictionModel. Node: module.exports.
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var Core = global.AlmMaCore || (isNode ? require("./ma-core.js") : null);
  var Rate = global.AlmRateGlmm || (isNode ? require("./rate-glmm.js") : null);
  var qnorm = Rate._dist.qnorm, qt = Rate._dist.qt;

  function na(x) { return x == null || x !== x; }
  // +"" and +"  " are 0: an empty cell was read as the number 0 (an empty SE became SE = 0, a variance of 0 that outranks the CI and the
  // Newcombe fallback and gives the study unbounded weight). An empty or blank string is a missing value, as null is.
  function num(x) { return na(x) || (typeof x === "string" && x.trim() === "") ? NaN : +x; }
  function firstOk(arr) { for (var i = 0; i < arr.length; i++) if (!na(arr[i])) return i; return 0; }   // R: which.min(is.na(x))
  function logit(p) { return Math.log(p / (1 - p)); }
  function expit(x) { return 1 / (1 + Math.exp(-x)); }

  // 20-point Gauss-Legendre nodes and weights on [-1, 1].
  var GLX = [0.0765265211334973, 0.2277858511416451, 0.3737060887154195, 0.5108670019508271, 0.6360536807265150,
    0.7463319064601508, 0.8391169718222188, 0.9122344282513259, 0.9639719272779138, 0.9931285991850949];
  var GLW = [0.1527533871307258, 0.1491729864726037, 0.1420961093183820, 0.1316886384491766, 0.1181945319615184,
    0.1019301198172404, 0.0832767415767048, 0.0626720483341091, 0.0406014298003869, 0.0176140071391521];

  // c-statistic implied by the standard deviation of the linear predictor, for a normally distributed
  // linear predictor with equal variance in events and non-events (White, Rapsomaniki et al. 2015):
  // c = 2 * integral over x > 0 of expit(sqrt(2) * sd * x) * dnorm(x).
  function cFromSdLP(sd) {
    if (na(sd)) return NaN;
    // For sd > 1 integrate 1-c with u = sqrt(2)*sd*x. Its transition then has
    // unit scale even for very large sd; fixed x panels can miss it entirely.
    // The omitted u > 50 tail is < 2*dnorm(0)*exp(-50)/(sqrt(2)*sd).
    var complement = sd > 1;
    var total = 0, panels = 48, width = (complement ? 50 : 12) / panels, k = Math.SQRT2 * sd, c0 = 1 / Math.sqrt(2 * Math.PI);
    for (var p = 0; p < panels; p++) {
      var mid = (p + 0.5) * width, half = width / 2;
      for (var j = 0; j < 10; j++) {
        for (var s = -1; s <= 1; s += 2) {
          var x = mid + s * half * GLX[j];
          var normalX = complement ? x / k : x;
          total += GLW[j] * half * expit(complement ? -x : k * x) * c0 * Math.exp(-0.5 * normalX * normalX);
        }
      }
    }
    return complement ? 1 - 2 * total / k : 2 * total;
  }

  // Variance of a c-statistic from the numbers of participants and events. method 4: Newcombe's
  // modification (m* = n* = N/2 - 1); method 2: Hanley and McNeil (m* = m - 1, n* = n - 1).
  function hanleyVar(c, N, events, method) {
    var n = events, m = N - events, ms, ns;
    if (method === 2) { ms = m - 1; ns = n - 1; } else { ms = ns = N / 2 - 1; }
    return c * (1 - c) * (1 + ns * (1 - c) / (2 - c) + ms * c / (1 + c)) / (m * n);
  }

  function ciFill(out, theta, se, level) {
    var z = qnorm((1 + level) / 2);
    if (na(out.cilb)) out.cilb = theta - z * se;
    if (na(out.ciub)) out.ciub = theta + z * se;
  }

  /* Study-level c-statistics. opts: { scale: "logit" (default) | "identity", level: 0.95, approx: 4 | 2,
   * asMetamisc: false }. Returns one object per row: { theta, se, cilb, ciub, source, seSource, c, O, N }
   * with theta and its interval on the chosen scale and c on the natural scale. */
  function cstat(rows, opts) {
    opts = opts || {};
    var lg = (opts.scale || "logit") === "logit", level = opts.level || 0.95, approx = opts.approx === 2 ? 2 : 4;
    var g = lg ? logit : function (x) { return x; };
    var newcombe = "Newcombe (Method " + approx + ")";
    return rows.map(function (r) {
      var c = num(r.cstat), se = num(r.se), lb = num(r.cilb), ub = num(r.ciub), lv = na(r.cilv) ? 0.95 : +r.cilv, sd = num(r.sdLP);
      var N = num(r.N), O = num(r.O), Po = num(r.Po);
      if (na(O)) O = Po * N;
      if (na(N)) N = O / Po;
      var cWhite = cFromSdLP(sd);
      var est = [na(c) ? NaN : g(c), na(cWhite) ? NaN : g(cWhite)], si = firstOk(est);
      var cNat = [c, cWhite][si];
      var out = { theta: est[si], source: ["c-statistic", "std.dev(LP)"][si], cilb: NaN, ciub: NaN };
      if (lv === level) { out.cilb = na(lb) ? NaN : g(lb); out.ciub = na(ub) ? NaN : g(ub); }
      var d = function (cc) { return lg ? 1 / (cc * (1 - cc)) : 1; };
      var vSe = se * se * d(c) * d(c);
      var vCi = Math.pow((g(ub) - g(lb)) / (2 * qnorm((1 + lv) / 2)), 2);
      var vH = hanleyVar(c, N, O, approx) * d(c) * d(c);
      var vH2;
      if (lg && opts.asMetamisc) { var t = logit(cWhite); vH2 = hanleyVar(t, N, O, approx) * d(t) * d(t); }   // the package's slip
      else vH2 = hanleyVar(cWhite, N, O, approx) * d(cWhite) * d(cWhite);
      var vars = [vSe, vCi, vH, vH2].map(function (v) { return v >= 0 ? v : NaN; });      // sqrt of a negative variance is NaN in R
      var vi = firstOk(vars);
      out.se = Math.sqrt(vars[vi]);
      out.seSource = ["Standard Error", "Confidence Interval", newcombe, newcombe][vi];
      if (na(out.se)) out.seSource = null;
      ciFill(out, out.theta, out.se, level);
      out.c = cNat; out.O = O; out.N = N;
      return out;
    });
  }

  var OE_ROUTES = ["OE and SE(OE)", "OE and CI(OE)", "O, E and N", "O, Pe and N", "E, Po and N", "Po, Pe and N", "EO and SE(EO)",
    "O, E and Po", "O, E and Pe", "O and E", "Po, Pe and SE(Po)", "Po and Pe"];

  /* Study-level total O:E ratios. opts: { scale: "log" (default) | "identity", level: 0.95, add: 0.5 }.
   * "add" is added to O, E (and N) of a study with no expected events. Returns per row
   * { theta, se, cilb, ciub, source, OE, O, E, N }. */
  function oe(rows, opts) {
    opts = opts || {};
    var lg = (opts.scale || "log") === "log", level = opts.level || 0.95, add = opts.add == null ? 0.5 : opts.add;
    var g = lg ? Math.log : function (x) { return x; };
    function oen(O, E, N) { if (E === 0) { E += add; O += add; N += add; } return [O / E, O * (1 - O / N) / (E * E)]; }
    return rows.map(function (r) {
      var OE = num(r.OE), se = num(r.se), lb = num(r.cilb), ub = num(r.ciub), lv = na(r.cilv) ? 0.95 : +r.cilv, EO = num(r.EO), EOse = num(r.EOse);
      var N = num(r.N), O = num(r.O), E = num(r.E), Po = num(r.Po), Pose = num(r.Pose), Pe = num(r.Pe);
      var res = [
        [OE, se * se],
        [OE, Math.pow((ub - lb) / (2 * qnorm(0.5 + lv / 2)), 2)],
        oen(O, E, N), oen(O, Pe * N, N), oen(Po * N, E, N), oen(Po * N, Pe * N, N),
        [1 / EO, EOse * EOse / Math.pow(EO, 4)],
        oen(O, E, O / Po), oen(O, E, E / Pe),
        (function () { var o = O, e = E; if (e === 0) { e += add; o += add; } return [o / e, o / (e * e)]; })(),
        [Po / Pe, Pose * Pose / (Pe * Pe)],
        [Po / Pe, NaN]
      ];
      var ests = res.map(function (x) { return na(x[0]) ? NaN : g(x[0]); });
      var ses = res.map(function (x, i) { var v = lg ? x[1] / (x[0] * x[0]) : x[1]; return na(ests[i]) || !(v >= 0) ? NaN : Math.sqrt(v); });
      var sel = Math.max(firstOk(ests), firstOk(ses));
      var out = { theta: ests[sel], se: ses[sel], source: OE_ROUTES[sel], cilb: NaN, ciub: NaN };
      if (lv === level) { out.cilb = na(lb) ? NaN : g(lb); out.ciub = na(ub) ? NaN : g(ub); }
      // "OE and CI(OE)" on the log scale: the SE above is metamisc's (ratio-scale width / (2 z), then / OE). A reported
      // O:E interval is as a rule symmetric on the log scale, where its own SE is (log ub - log lb) / (2 z). The package
      // value stays the default; this one is carried beside it so valmeta() can say when the two differ.
      if (lg && sel === 1 && lb > 0 && ub > lb) out.seFromLimits = (Math.log(ub) - Math.log(lb)) / (2 * qnorm(0.5 + lv / 2));
      ciFill(out, out.theta, out.se, level);
      out.OE = res[sel][0];
      if (na(O)) O = Po * N;
      if (na(E)) E = Pe * N;
      if (na(N)) N = O / Po;
      if (na(N)) N = E / Pe;
      out.O = O; out.E = E; out.N = N;
      return out;
    });
  }

  var TAU = { REML: "tau2REML", ML: "tau2ML", DL: "tau2DL", PM: "tau2PM", EB: "tau2PM", HE: "tau2HE", HS: "tau2HS", SJ: "tau2SJ" };

  /* Pool on the analysis scale as metafor::rma(yi, sei, method, test) and add valmeta's approximate
   * prediction interval: estimate +/- t(k - 2) * sqrt(tau2 + SE^2), with the reported (Hartung-Knapp when
   * chosen) SE. FE: test is "z" and there is no prediction interval. */
  function pool(yi, sei, opts) {
    opts = opts || {};
    var method = opts.method || "REML", level = opts.level || 0.95, k = yi.length;
    var test = method === "FE" ? "z" : (opts.test || "knha");
    if (method !== "FE" && !TAU[method]) throw new Error("Unknown estimator: " + method);
    var vi = sei.map(function (s) { return s * s; });
    var tau2 = method === "FE" || k < 2 ? 0 : Core[TAU[method]](yi, vi);
    var sw = 0, swy = 0, i;
    for (i = 0; i < k; i++) { var w = 1 / (vi[i] + tau2); sw += w; swy += w * yi[i]; }
    var b = swy / sw, se = Math.sqrt(1 / sw), Q = 0, QE = 0, sw0 = 0, sw0y = 0, cross = 0;
    for (i = 0; i < k; i++) { var w0 = 1 / vi[i]; cross += w0 * sw0; sw0 += w0; sw0y += yi[i] / vi[i]; }
    for (i = 0; i < k; i++) { Q += Math.pow(yi[i] - b, 2) / (vi[i] + tau2); QE += Math.pow(yi[i] - sw0y / sw0, 2) / vi[i]; }
    var crit;
    if (test === "knha" && k > 1) { se = Math.sqrt(Q / (k - 1) / sw); crit = qt((1 + level) / 2, k - 1); }
    else crit = qnorm((1 + level) / 2);
    var s2 = k > 1 ? (k - 1) / (2 * (cross / sw0)) : NaN;
    var out = { b: b, se: se, tau2: tau2, k: k, QE: QE, method: method, test: test, level: level,
      I2: method === "FE" ? (QE > 0 ? Math.max(0, 100 * (QE - (k - 1)) / QE) : 0) : 100 * tau2 / (tau2 + s2),
      ciLb: b - crit * se, ciUb: b + crit * se, piLb: NaN, piUb: NaN };
    if (method !== "FE" && k > 2) {
      var tq = qt((1 + level) / 2, k - 2), sp = Math.sqrt(tau2 + se * se);
      out.piLb = b - tq * sp; out.piUb = b + tq * sp;
    }
    return out;
  }

  /* valmeta(measure, rows, opts): measure "cstat" or "OE". opts.scale: "logit" | "identity" for the
   * c-statistic, "log" | "identity" for O:E; method (REML, ML, DL, PM, EB, HE, HS, SJ, FE); test
   * ("knha" | "z"); level; approx; add. Returns { study: [...], used: [row indices], fit, est, ciLb, ciUb,
   * piLb, piUb } with est and intervals back on the natural scale. Throws an Error with .userMessage when
   * fewer than one study has an estimate and a standard error. */
  function valmeta(measure, rows, opts) {
    opts = opts || {};
    var isC = measure === "cstat";
    if (!isC && measure !== "OE") throw new Error("measure must be \"cstat\" or \"OE\"");
    var scale = opts.scale || (isC ? "logit" : "log");
    var o = { scale: scale, level: opts.level || 0.95, approx: opts.approx, add: opts.add, asMetamisc: opts.asMetamisc };
    var study = isC ? cstat(rows, o) : oe(rows, o);
    var used = [];
    study.forEach(function (s, i) { if (!na(s.theta) && isFinite(s.theta) && s.se > 0 && isFinite(s.se)) used.push(i); });
    if (!used.length) { var e = new Error("No study has both an estimate and a standard error."); e.userMessage = e.message; throw e; }
    var fit = pool(used.map(function (i) { return study[i].theta; }), used.map(function (i) { return study[i].se; }), opts);
    var back = scale === "logit" ? expit : scale === "log" ? Math.exp : function (x) { return x; };
    var res = { measure: measure, scale: scale, study: study, used: used, fit: fit,
      est: back(fit.b), ciLb: back(fit.ciLb), ciUb: back(fit.ciUb), piLb: back(fit.piLb), piUb: back(fit.piUb), back: back };
    if (!isC) res.oeIntervalNote = oeIntervalNote(study, used, opts, back);
    return res;
  }

  /* O:E entered with an interval and no SE, log scale: rows (indices into the study list) whose default SE (as
   * metamisc) differs from the SE their shown interval implies by more than OE_NOTE_REL, the largest difference in
   * percent, and the pooled result when every interval-only row uses its interval-implied SE. null when no row qualifies. */
  var OE_NOTE_REL = 0.01;
  function oeIntervalNote(study, used, opts, back) {
    var rows = used.filter(function (i) { var s = study[i]; return s.seFromLimits > 0 && Math.abs(s.se - s.seFromLimits) > OE_NOTE_REL * s.seFromLimits; });
    if (!rows.length) return null;
    var maxPct = 0;
    rows.forEach(function (i) { maxPct = Math.max(maxPct, 100 * Math.abs(study[i].se - study[i].seFromLimits) / study[i].seFromLimits); });
    // the alternative pool uses the interval-implied SE for every study that has one (also those within the threshold)
    var f = pool(used.map(function (i) { return study[i].theta; }), used.map(function (i) { return study[i].seFromLimits > 0 ? study[i].seFromLimits : study[i].se; }), opts);
    return { rows: rows, maxPercent: maxPct, threshold: OE_NOTE_REL, fit: f,
      est: back(f.b), ciLb: back(f.ciLb), ciUb: back(f.ciUb), piLb: back(f.piLb), piUb: back(f.piUb) };
  }

  var api = { cstat: cstat, oe: oe, pool: pool, valmeta: valmeta, cFromSdLP: cFromSdLP, hanleyVar: hanleyVar, OE_ROUTES: OE_ROUTES,
    METHODS: ["REML", "ML", "DL", "PM", "EB", "HE", "HS", "SJ", "FE"] };
  if (isNode) module.exports = api;
  global.AlmPredictionModel = api;
})(typeof window !== "undefined" ? window : globalThis);
