/* shared/living-anytime.js - replay a living meta-analysis one dated study at a time.
 *
 * At each update two intervals are computed from the studies so far:
 *   conventional: random-effects pool (REML, Wald), the interval a living review normally reports and re-tests;
 *   anytime-valid: the normal-mixture confidence sequence of shared/anytime-valid.js on variances v_i + c^2,
 *     where c is a heterogeneity CEILING (largest between-study SD you are willing to assume), fixed in advance.
 *
 * Why a ceiling is enough. Let w_i = 1/(v_i + c^2), S = sum w_i (y_i - theta), V = sum w_i. If the true between-study
 * SD is tau <= c and y_i ~ N(theta, v_i + tau^2), then w_i (y_i - theta) has variance w_i^2 (v_i + tau^2) <= w_i, so
 * exp(l S - l^2 V / 2) is a nonnegative supermartingale for every l, and so is its normal mixture (the e-value).
 * Ville's inequality then gives P(ever excluding the true theta) <= alpha for ANY tau <= c, with no estimate of tau.
 * If tau > c the guarantee is lost; replay() warns when the current REML estimate is above the ceiling.
 * Common-effect anytime-valid meta-analysis (c = 0) is also in the R package safestats (saviMa).
 *
 * The mixture is tuned by the first study's variance and a planned number of studies, so no later study changes an
 * earlier row. Variances are treated as known, as in any inverse-variance meta-analysis.
 */
(function (global) {
  "use strict";
  function dep(name, path) {
    if (global[name]) return global[name];
    if (typeof require !== "undefined") return require(path);
    throw new Error(name + " is not loaded");
  }
  var DATE = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/;
  function dateKey(d) {
    var m = DATE.exec(String(d).trim());
    if (!m || +m[2] > 12 || +m[3] > 31 || m[2] === "00" || m[3] === "00") return null;
    return (+m[1]) * 10000 + (m[2] ? +m[2] * 100 : 0) + (m[3] ? +m[3] : 0);
  }
  function cells(line) {
    if (line.indexOf("\t") >= 0) return line.split("\t").map(function (s) { return s.trim(); });
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"' && cur.trim() === "") { q = true; cur = ""; }
      else if (c === ",") { out.push(cur.trim()); cur = ""; }
      else cur += c;
    }
    out.push(cur.trim()); return out;
  }
  function num(s) { return s === "" || s === undefined ? NaN : Number(s); }

  // text: one study per line: name, date (YYYY, YYYY-MM or YYYY-MM-DD), effect, standard error. A header line is allowed.
  function parse(text) {
    var rows = [], errors = [], seen = false;
    String(text).split(/\r?\n/).forEach(function (line, i) {
      if (!line.trim()) return;
      var c = cells(line), n = "line " + (i + 1), first = !seen; seen = true;
      if (first && c.length >= 4 && isNaN(num(c[2])) && isNaN(num(c[3])) && dateKey(c[1]) === null) return; // header
      if (c.length !== 4) { errors.push(n + ": needs 4 columns (study, date, effect, standard error), found " + c.length); return; }
      var y = num(c[2]), se = num(c[3]);
      if (dateKey(c[1]) === null) errors.push(n + ": the date '" + c[1] + "' is not YYYY, YYYY-MM or YYYY-MM-DD");
      else if (!isFinite(y)) errors.push(n + ": the effect '" + c[2] + "' is not a number");
      else if (!isFinite(se) || !(se > 0)) errors.push(n + ": the standard error '" + c[3] + "' is not a positive number");
      else rows.push({ label: c[0], date: c[1], y: y, v: se * se });
    });
    return { rows: rows, errors: errors };
  }

  function settings(opts) {
    opts = opts || {};
    var s = { alpha: opts.alpha === undefined ? 0.05 : opts.alpha, nullValue: opts.nullValue || 0, tauCeiling: opts.tauCeiling, plannedStudies: opts.plannedStudies === undefined ? 10 : opts.plannedStudies };
    if (!(s.alpha > 0 && s.alpha < 1)) throw new RangeError("alpha must be between 0 and 1");
    if (typeof s.tauCeiling !== "number" || !isFinite(s.tauCeiling) || s.tauCeiling < 0) throw new RangeError("the heterogeneity ceiling must be a number of 0 or more");
    if (!(s.plannedStudies > 0) || !isFinite(s.plannedStudies)) throw new RangeError("the planned number of studies must be above 0");
    return s;
  }
  function order(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error("at least one study is needed");
    return rows.map(function (r, i) {
      if (!isFinite(r.y) || !(r.v > 0) || !isFinite(r.v)) throw new Error("study " + (i + 1) + " needs a finite effect and a positive variance");
      var k = dateKey(r.date); if (k === null) throw new Error("study " + (i + 1) + " needs a date");
      return { label: r.label, date: r.date, y: r.y, v: r.v, key: k, i: i };
    }).sort(function (a, b) { return a.key - b.key || a.i - b.i; });
  }
  function side(lo, hi, h0) { return lo > h0 ? 1 : hi < h0 ? -1 : 0; }

  function replay(rows, opts) {
    var s = settings(opts), d = order(rows), A = dep("AlmAnytime", "./anytime-valid.js"), M = dep("AlmMaCore", "./ma-core.js");
    var z = dep("AlmSequentialMA", "./sequential-ma.js")._qnorm(1 - s.alpha / 2), c2 = s.tauCeiling * s.tauCeiling;
    var seq = A.sequence(A.cumulative(d, c2), { alpha: s.alpha, theta0: s.nullValue, plannedInfo: s.plannedStudies / (d[0].v + c2) });
    var looks = [], alerts = [], ties = 0, convSide = 0, anyAt = null, convAt = null, tauNow = 0;
    d.forEach(function (r, i) {
      if (i && r.key === d[i - 1].key) ties++;
      var conv = null, k = i + 1;
      if (k >= 2) {
        var y = d.slice(0, k).map(function (x) { return x.y; }), v = d.slice(0, k).map(function (x) { return x.v; });
        var t = M.tau2REML(y, v), t2 = typeof t === "number" ? t : t.tau2, sw = 0, sy = 0;
        y.forEach(function (yi, j) { var w = 1 / (v[j] + t2); sw += w; sy += w * yi; });
        var est = sy / sw, se = Math.sqrt(1 / sw); tauNow = Math.sqrt(t2);
        conv = { est: est, se: se, lo: est - z * se, hi: est + z * se, tau: tauNow };
        conv.side = side(conv.lo, conv.hi, s.nullValue);
        if (conv.side !== convSide) {
          if (convSide !== 0) alerts.push({ rule: "conventional", type: "reversed", k: k, label: r.label, date: r.date });
          if (conv.side !== 0) { alerts.push({ rule: "conventional", type: "crossed", k: k, label: r.label, date: r.date, direction: conv.side }); if (convAt === null) convAt = k; }
          convSide = conv.side;
        }
      }
      var a = seq.looks[i];
      if (a.reject && anyAt === null) { anyAt = k; alerts.push({ rule: "anytime", type: "crossed", k: k, label: r.label, date: r.date, direction: a.est > s.nullValue ? 1 : -1 }); }
      looks.push({ k: k, label: r.label, date: r.date, y: r.y, v: r.v, conv: conv, any: { est: a.est, lo: a.lo, hi: a.hi, e: a.e, p: a.anytimeP, reject: a.reject } });
    });
    var warnings = [];
    if (tauNow > s.tauCeiling) warnings.push("The between-study SD estimated from all studies (" + tauNow.toPrecision(3) + ") is above the ceiling (" + s.tauCeiling + "). The anytime-valid guarantee needs the true value to be at or below the ceiling, so treat this sequence with caution.");
    return { looks: looks, alerts: alerts, anytimeAlertAt: anyAt, conventionalAlertAt: convAt, tiedDates: ties, warnings: warnings, settings: s };
  }

  function rstr(x) { return '"' + String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ") + '"'; }
  function rScript(rows, opts) {
    var s = settings(opts), d = order(rows);
    var col = function (f) { return d.map(f).join(", "); };
    return ["# Living replay: conventional random-effects interval and anytime-valid sequence after each study.",
      "library(metafor)",
      "study <- c(" + col(function (r) { return rstr(r.label); }) + ")",
      "date <- c(" + col(function (r) { return rstr(r.date); }) + ")",
      "yi <- c(" + col(function (r) { return r.y; }) + ")",
      "vi <- c(" + col(function (r) { return r.v; }) + ")",
      "alpha <- " + s.alpha, "h0 <- " + s.nullValue, "ceiling <- " + s.tauCeiling + "  # largest between-study SD assumed, fixed in advance",
      "planned <- " + s.plannedStudies,
      "k <- seq_along(yi)",
      "# Conventional: refit after every study, test at alpha every time",
      "conv <- t(sapply(k, function(j) if (j < 2) c(NA, NA, NA) else { f <- rma(yi[1:j], vi[1:j], method = \"REML\", level = 100 * (1 - alpha), control = list(maxiter = 1000, threshold = 1e-10)); c(f$b, f$ci.lb, f$ci.ub) }))",
      "# Anytime-valid: normal-mixture confidence sequence on variances vi + ceiling^2 (base R)",
      "w <- 1 / (vi + ceiling^2); V <- cumsum(w); est <- cumsum(w * yi) / V",
      "f <- function(x) x - log(x) - 1 - log(1 / alpha^2)   # solves the tuning equation, x > 1",
      "x <- uniroot(f, c(1 + 1e-9, 1e4), tol = 1e-13)$root",
      "rho <- planned * w[1] / (x - 1)",
      "half <- sqrt((V + rho) * log((V + rho) / (alpha^2 * rho))) / V",
      "out <- data.frame(study, date, conv.lo = conv[, 2], conv.hi = conv[, 3], any.lo = est - half, any.hi = est + half)",
      "out$conv.crossed <- conv[, 2] > h0 | conv[, 3] < h0",
      "out$any.crossed <- cummax(out$any.lo > h0 | out$any.hi < h0) == 1",
      "print(out, digits = 6)", ""].join("\n");
  }
  var api = { parse: parse, replay: replay, rScript: rScript };
  global.AlmLivingAnytime = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
