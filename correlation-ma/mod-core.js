/* correlation-ma/mod-core.js — moderator analysis on the Fisher-z scale.
 *
 * One moderator per study, matched to the accepted rows by label.
 *   numeric values  -> meta-regression  rma(yi, vi, mods = ~ x, method, test)
 *   any text value  -> subgroups: the mixed-effects test of moderators (QM) from
 *                      rma(yi, vi, mods = ~ factor(g, levels = L), method, test), plus a separate
 *                      rma(yi, vi, method, test) within each subgroup (its own τ²).
 * yi = atanh(r), vi = 1/(n − 3), as the page. The regression itself is the metafor 4.8 rma.uni port
 * in meta-regression/estimator-panel.js (AlmMetaRegEstimators.fit); subgroup pooling uses
 * shared/ma-core.js (AlmMaCore.pool), the engine of the main analysis. Nothing is re-implemented here.
 * Levels are ordered by JavaScript string order and passed to R explicitly, so both sides agree on the
 * reference level. FE fits use τ² = 0; HKSJ is not applicable to FE, as in the main panel.
 *
 * Browser: window.AlmCorrMod. Node: module.exports.
 */
(function (global) {
  "use strict";
  function MR() { return global.AlmMetaRegEstimators || (typeof require === "function" ? require("../meta-regression/estimator-panel.js") : null); }
  function MC() { return global.AlmMaCore || (typeof require === "function" ? require("../shared/ma-core.js") : null); }
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

  // "label, value" lines; the value is everything after the last comma.
  function parseModerator(text) {
    var map = Object.create(null), rejected = [], seen = Object.create(null), name = null;
    String(text || "").split(/\r?\n/).forEach(function (line, i) {
      var t = line.trim(); if (!t) return;
      if (t.charAt(0) === "#") { var m = /^#\s*label\s*,\s*(.+)$/i.exec(t); if (m) name = m[1].trim(); return; }
      var cut = t.lastIndexOf(",");
      if (cut < 0) { rejected.push({ line: i + 1, text: t, reason: "needs label, value" }); return; }
      var label = t.slice(0, cut).trim(), value = t.slice(cut + 1).trim();
      if (!label) { rejected.push({ line: i + 1, text: t, reason: "missing label" }); return; }
      if (!value) { rejected.push({ line: i + 1, text: t, reason: "missing value" }); return; }
      if (Object.prototype.hasOwnProperty.call(seen, label)) { rejected.push({ line: i + 1, text: t, reason: "label already given on line " + seen[label] }); return; }
      seen[label] = i + 1; map[label] = value;
    });
    return { map: map, rejected: rejected, name: name };
  }

  function levelsOf(values) {
    var u = []; values.forEach(function (v) { if (u.indexOf(v) < 0) u.push(v); });
    return u.sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; });
  }

  // studies: [{label, r, n, value}] (value a string; studies without one are left out by the caller).
  function analyse(studies, opts) {
    opts = opts || {};
    var method = opts.method || "REML", test = opts.test || "z";
    if (method === "FE" && test !== "z") return { refused: true, reason: "HKSJ is not applicable to the fixed-effect model. Choose Wald z for the fixed-effect model." };
    var k = studies.length;
    // opts.categorical: treat number codes (1 = lab, 2 = field) as categories, not as a slope.
    var numeric = !opts.categorical && studies.every(function (s) { return NUM.test(String(s.value).trim()); });
    var yi = studies.map(function (s) { return Math.atanh(s.r); }), vi = studies.map(function (s) { return 1 / (s.n - 3); });
    var out = { refused: false, method: method, test: test, k: k, type: numeric ? "numeric" : "categorical" };
    var mods, names, levels = null;
    if (numeric) {
      var x = studies.map(function (s) { return Number(s.value); });
      if (x.every(function (v) { return v === x[0]; })) return { refused: true, reason: "The moderator has the same value in every study." };
      mods = x.map(function (v) { return [v]; }); names = ["x"];
    } else {
      levels = levelsOf(studies.map(function (s) { return String(s.value).trim(); }));
      if (levels.length < 2) return { refused: true, reason: "The moderator has only one category." };
      mods = studies.map(function (s) { var g = String(s.value).trim(); return levels.slice(1).map(function (l) { return g === l ? 1 : 0; }); });
      names = levels.slice(1).map(function (l) { return "level: " + l; });
      out.levels = levels;
    }
    var p = mods[0].length + 1;
    if (k <= p) return { refused: true, reason: "k = " + k + " studies cannot fit " + p + " coefficients; need k > " + p + "." };
    var input = { yi: yi, vi: vi, mods: mods, names: names, method: method === "FE" ? "DL" : method, test: test };
    if (method === "FE") input.tau2 = 0;
    var f;
    try { f = MR().fit(input); } catch (e) { return { refused: true, reason: e.message }; }
    out.reg = {
      coef: f.coef.map(function (c) { return { name: c.name, estimate: c.estimate, se: c.se, stat: c.stat, p: c.p, ci_lb: c.ci_lb, ci_ub: c.ci_ub }; }),
      QM: f.QM, QMdf: f.QMdf, QMp: f.QMp, QE: f.QE, QEdf: f.QEdf, QEp: f.QEp,
      tau2: f.tau2, I2: method === "FE" ? null : f.I2, R2: method === "FE" ? null : f.R2, r2note: method === "FE" ? null : f.r2note,
    };
    if (!numeric) {
      out.subgroups = levels.map(function (l) {
        var idx = []; studies.forEach(function (s, i) { if (String(s.value).trim() === l) idx.push(i); });
        var z = idx.map(function (i) { return yi[i]; }), v = idx.map(function (i) { return vi[i]; });
        var g = { level: l, k: idx.length };
        if (idx.length < 2) { g.single = true; g.mu = z[0]; g.se = Math.sqrt(v[0]); g.ciLo = g.mu - 1.959963984540054 * g.se; g.ciHi = g.mu + 1.959963984540054 * g.se; g.tau2 = null; }
        else {
          var pr = MC().pool(z, v, { method: method, knha: test !== "z", knhaFloor: test === "adhoc" });
          g.mu = pr.mu; g.se = pr.se; g.ciLo = pr.ciLo; g.ciHi = pr.ciHi; g.tau2 = method === "FE" ? 0 : pr.tau2; g.I2 = pr.I2;
        }
        g.r = Math.tanh(g.mu); g.r_lo = Math.tanh(g.ciLo); g.r_hi = Math.tanh(g.ciHi);
        return g;
      });
    }
    return out;
  }

  function rStr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"'; }
  function rScript(studies, res) {
    var numeric = res.type === "numeric", method = res.method, test = res.test;
    var L = [
      "# Moderator analysis exported from Ahmadmeta correlation-ma (Fisher z scale).",
      "suppressPackageStartupMessages(library(metafor))",
      "dat <- data.frame(",
      "  label = c(" + studies.map(function (s) { return rStr(s.label); }).join(", ") + "),",
      "  r = c(" + studies.map(function (s) { return String(s.r); }).join(", ") + "),",
      "  n = c(" + studies.map(function (s) { return String(s.n); }).join(", ") + "),",
      "  g = c(" + studies.map(function (s) { return numeric ? String(Number(s.value)) : rStr(String(s.value).trim()); }).join(", ") + "),",
      "  stringsAsFactors = FALSE)",
      "dat <- escalc(measure = \"ZCOR\", ri = r, ni = n, data = dat)",
      "ctrl <- list(threshold = 1e-12, maxiter = 10000, stepadj = 0.5, tol = .Machine$double.eps^0.75)",
    ];
    if (numeric) L.push("res <- rma(yi, vi, mods = ~ g, data = dat, method = \"" + method + "\", test = \"" + test + "\", control = ctrl)");
    else {
      L.push("dat$g <- factor(dat$g, levels = c(" + res.levels.map(rStr).join(", ") + "))");
      L.push("res <- rma(yi, vi, mods = ~ g, data = dat, method = \"" + method + "\", test = \"" + test + "\", control = ctrl)");
    }
    L.push("print(res)");
    if (!numeric) {
      L.push("# Each subgroup on its own (separate tau^2), back-transformed to r:");
      L.push("for (lv in levels(dat$g)) { s <- dat[dat$g == lv, ]; if (nrow(s) < 2) next");
      L.push("  f <- rma(yi, vi, data = s, method = \"" + method + "\", test = \"" + test + "\", control = ctrl)");
      L.push("  cat(lv, \": r =\", round(tanh(c(f$b, f$ci.lb, f$ci.ub)), 4), \"\\n\") }");
    }
    return L.join("\n") + "\n";
  }

  var api = { analyse: analyse, parseModerator: parseModerator, levelsOf: levelsOf, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCorrMod = api;
})(typeof window !== "undefined" ? window : globalThis);
