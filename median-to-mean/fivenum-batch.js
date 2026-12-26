// median-to-mean/fivenum-batch.js -- optional "More methods (metafor conv.fivenum)" panel (B8).
// Many studies at once, each with the Shi et al. (2023) skewness flag, using fivenum-engine.js. Separate from the
// original estimates above, which it never changes. Pure functions (parseStudies, analyse, toCSV, rScript) are
// exported for node tests; wire() connects them to the page.
(function (root) {
  "use strict";
  var Engine = (typeof module === "object" && module.exports) ? require("./fivenum-engine.js") : root.M2MFivenum;
  var MAX_ROWS = 2000;
  var ALIASES = { study: "study", id: "study", n: "n", min: "min", a: "min", q1: "q1", median: "median", m: "median",
    q3: "q3", max: "max", b: "max", dist: "dist" };
  var NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  var LABEL = { "luo/wan/shi": "Luo/Wan/Shi (default)", luo2016: "Luo et al. 2018 (luo2016)", wan2014: "Wan et al. 2014",
    hozo2005: "Hozo et al. 2005", walter2007: "Walter & Yao 2007", bland2015: "Bland 2015", shi2020: "Shi et al. 2020",
    qe: "McGrath et al. 2020 quantile estimation (qe)", bc: "McGrath et al. 2020 Box-Cox (bc)", mln: "Cai et al. 2021 MLN (mln)" };
  var EST = { qe: true, bc: true, mln: true };
  var DEFINED = {   // cases in which conv.fivenum defines each method (others give no estimate)
    mean: { "luo/wan/shi": [1, 2, 3], luo2016: [1, 2, 3], wan2014: [1, 2, 3], hozo2005: [1], walter2007: [1], bland2015: [3],
      qe: [1, 2, 3], bc: [1, 2, 3], mln: [1, 2, 3] },
    sd: { "luo/wan/shi": [1, 2, 3], shi2020: [3], wan2014: [1, 2, 3], hozo2005: [1], walter2007: [1], bland2015: [3],
      qe: [1, 2, 3], bc: [1, 2, 3], mln: [1, 2, 3] } };
  var CASE_TEXT = { 1: "min, median, max", 2: "q1, median, q3", 3: "five-number" };

  // One line of CSV / TSV, honouring RFC 4180 quoting: a field that starts with a double quote (after spaces) runs to the
  // matching closing quote, may contain the delimiter, and writes a literal quote as "". Unquoted fields are split at
  // every delimiter, as before. Returns {cells} or {error} (unterminated quote, or text after a closing quote).
  function splitLine(line, delim) {
    var cells = [], i = 0, L = line.length;
    for (;;) {
      var j = i;
      while (j < L && (line[j] === " " || (line[j] === "\t" && delim !== "\t"))) j++;
      if (j < L && line[j] === '"') {
        var v = "", k = j + 1, closed = false;
        while (k < L) {
          if (line[k] === '"') { if (line[k + 1] === '"') { v += '"'; k += 2; continue; } closed = true; k++; break; }
          v += line[k++];
        }
        if (!closed) return { error: "field " + (cells.length + 1) + " opens a double quote with no closing double quote" };
        while (k < L && line[k] !== delim && /\s/.test(line[k])) k++;
        if (k < L && line[k] !== delim) return { error: "field " + (cells.length + 1) + " has text after a closing double quote" };
        cells.push(v.trim());
        if (k >= L) return { cells: cells };
        i = k + 1;
      } else {
        var e = line.indexOf(delim, i);
        cells.push((e < 0 ? line.slice(i) : line.slice(i, e)).trim());
        if (e < 0) return { cells: cells };
        i = e + 1;
      }
    }
  }

  // CSV / TSV with a header. Returns {studies, rowErrors, error}. A row with a certain problem is reported and left out;
  // the other rows are analysed.
  function parseStudies(text) {
    var lines = String(text || "").replace(/^﻿/, "").split(/\r?\n/);
    var idx = [];
    lines.forEach(function (l, i) { if (l.trim() !== "") idx.push(i); });
    if (!idx.length) return { error: "Enter a header line and at least one study." };
    var head = lines[idx[0]];
    var delim = head.indexOf("\t") >= 0 ? "\t" : head.indexOf(";") >= 0 ? ";" : ",";
    var hs = splitLine(head, delim);
    if (hs.error) return { error: "Line " + (idx[0] + 1) + ": " + hs.error + "." };
    var cols = hs.cells.map(function (h) { return h.toLowerCase(); });
    var keys = [], seen = {};
    for (var c = 0; c < cols.length; c++) {
      var k = ALIASES[cols[c]];
      if (!k) return { error: "Line " + (idx[0] + 1) + ": unknown column '" + cols[c] + "'. Use study, n, min, q1, median, q3, max and optional dist (a, m, b also accepted)." };
      if (seen[k]) return { error: "Line " + (idx[0] + 1) + ": column '" + k + "' appears twice." };
      seen[k] = true; keys.push(k);
    }
    if (!seen.n) return { error: "Line " + (idx[0] + 1) + ": a column n (sample size) is required." };
    if (idx.length - 1 > MAX_ROWS) return { error: "At most " + MAX_ROWS + " studies at a time." };
    var studies = [], rowErrors = [];
    for (var r = 1; r < idx.length; r++) {
      var lineNo = idx[r] + 1, sp = splitLine(lines[idx[r]], delim), cells = sp.cells;
      var label = "Line " + lineNo;
      if (sp.error) { rowErrors.push({ line: lineNo, message: label + ": " + sp.error + "; the numbers cannot be read with certainty." }); continue; }
      if (cells.length !== keys.length) {
        // Never guess which field an extra delimiter belongs to (an unquoted study name with a comma and a decimal comma
        // look the same): the row is refused, so no number is read from the wrong column.
        var why = [];
        if (cells.length > keys.length && seen.study) why.push("a study name containing '" + (delim === "\t" ? "tab" : delim) + "' must be in double quotes, e.g. \"Smith, 2020\"");
        if (delim === ",") why.push("decimal commas are not accepted; use decimal points");
        rowErrors.push({ line: lineNo, message: label + ": " + cells.length + " fields, header has " + keys.length +
          (why.length ? " (" + why.join("; ") + ")." : ".") });
        continue;
      }
      var s = { line: lineNo, study: "", n: NaN, min: NaN, q1: NaN, median: NaN, q3: NaN, max: NaN, dist: "", warnings: [] }, bad = null;
      for (var i = 0; i < keys.length && !bad; i++) {
        var v = cells[i], key = keys[i];
        if (key === "study") { s.study = v; continue; }
        if (key === "dist") {
          var dv = v.toLowerCase();
          if (dv === "" || dv === "na") s.dist = "";
          else if (dv === "norm" || dv === "lnorm") s.dist = dv;
          else bad = label + ": dist must be norm or lnorm (or empty), not '" + v + "'.";
          continue;
        }
        if (v === "" || v.toUpperCase() === "NA") continue;
        if (/^[+-]?\d+,\d+$/.test(v)) { bad = label + ", " + key + ": decimal comma '" + v + "' refused; use a decimal point."; break; }
        if (!NUM.test(v) || !isFinite(Number(v))) { bad = label + ", " + key + ": '" + v + "' is not a number."; break; }
        s[key] = Number(v);
      }
      if (!bad && s.n !== s.n) bad = label + ": n is required.";
      if (!bad && s.n <= 0) bad = label + ": n must be positive.";
      if (bad) { rowErrors.push({ line: lineNo, message: bad }); continue; }
      if (!Number.isInteger(s.n)) s.warnings.push("n is not a whole number; conv.fivenum uses it as given.");
      else if (!Number.isSafeInteger(s.n)) s.warnings.push("n is beyond exact integer precision.");
      if (!s.study) s.study = "Study " + (studies.length + 1);
      studies.push(s);
    }
    return { studies: studies, rowErrors: rowErrors };
  }

  // settings: {meanMethod, sdMethod, dist ("norm"/"lnorm": default for rows without a dist), test, transf}
  function analyse(studies, settings) {
    var dist = settings.dist === "lnorm" ? "lnorm" : "norm";
    var input = studies.map(function (s) {
      return { min: s.min, q1: s.q1, median: s.median, q3: s.q3, max: s.max, n: s.n, dist: s.dist || dist };
    });
    var res = Engine.fivenumRows(input, { method: [settings.meanMethod || "default", settings.sdMethod || "default"],
      test: settings.test !== false, transf: settings.transf !== false });
    var m = res.method;
    // QE and MLN (estmeansd) are numerical fits whose result depends on the size of the numbers, so mean and SD do not
    // scale exactly with the measurement unit. The shown values stay estmeansd's. For comparison each such row is also
    // fitted with its summaries in units of its median (unit-free input) and scaled back; unitCheck holds the result.
    var unitMethods = (UNIT_DEP[m[0]] || UNIT_DEP[m[1]]);
    function unitCheck(o, s, inp) {
      if (!unitMethods || o.error || o.excluded || !(isFinite(o.mean) && isFinite(o.sd))) return null;
      var vals = [s.min, s.q1, s.median, s.q3, s.max].filter(function (x) { return typeof x === "number" && isFinite(x); });
      var sc = s.median > 0 && isFinite(s.median) ? s.median : Math.max.apply(null, vals.map(Math.abs));
      if (!(sc > 0) || !isFinite(sc)) return null;
      var u;
      try {
        u = Engine.fivenumRows([{ min: s.min / sc, q1: s.q1 / sc, median: s.median / sc, q3: s.q3 / sc, max: s.max / sc, n: s.n, dist: inp.dist }],
          { method: [m[0], m[1]], test: settings.test !== false, transf: settings.transf !== false }).rows[0];
      } catch (e) { return null; }
      if (!u || u.error || !(isFinite(u.mean) && isFinite(u.sd)) || !(u.sd > 0)) return null;
      var mean = u.mean * sc, sd = u.sd * sc, gap = Math.max(Math.abs(o.mean - mean), Math.abs(o.sd - sd)) / sd;
      return { mean: mean, sd: sd, gap: gap, threshold: UNIT_GAP, differs: gap > UNIT_GAP, scale: sc };
    }
    var rows = res.rows.map(function (o, i) {
      var s = studies[i], notes = s.warnings.slice();
      if (o.error) notes.push("Refused: " + o.error + ". (R's conv.fivenum stops the whole call here; the other studies are estimated.)");
      notes = notes.concat(o.notes);
      if (o.estmeansd && o.estmeansd.dist) notes.push("qe selected the " + o.estmeansd.dist + " distribution");
      if (o.estmeansd && o.estmeansd.shape !== undefined) notes.push("Box-Cox lambda " + o.estmeansd.shape.toPrecision(4));
      if (o.estmeansd && m[0] === "bc") notes.push("estmeansd bc.mean.sd avoid.mc = TRUE value (exact moments); conv.fivenum uses estmeansd's default, the sample mean/SD of n + 1000 simulated draws, a different approximation that can differ a lot for skewed data");
      if (o.estmeansd && m[0] === "mln") notes.push("expectation of estmeansd's 10,000-draw Monte Carlo back-transform at R's own fit (R's value adds Monte Carlo error)");
      if (EST[m[0]] && o.sig && res.testArg && !o.estmeansd && o.notes.some(function (t) { return /significant skewness/.test(t); }))
        notes.push("qe with a negative value: conv.fivenum applies the skewness test to this row");
      if (!o.error && !o.excluded && o.case && !(o.sig && res.test)) {
        if (o.mean !== o.mean && DEFINED.mean[m[0]].indexOf(o.case) < 0) notes.push("mean: " + LABEL[m[0]] + " is not defined for the " + CASE_TEXT[o.case] + " summary in conv.fivenum");
        if (o.sd !== o.sd && DEFINED.sd[m[1]].indexOf(o.case) < 0) notes.push("SD: " + LABEL[m[1]] + " is not defined for the " + CASE_TEXT[o.case] + " summary in conv.fivenum");
        if ((o.mean === o.mean && !isFinite(o.mean)) || (o.sd === o.sd && !isFinite(o.sd))) notes.push("estimate not finite in double precision");
        if (o.sd !== o.sd && DEFINED.sd[m[1]].indexOf(o.case) >= 0 && o.notes.length === 0 && !EST[m[1]]) notes.push("SD not a number (log-normal variance negative or inputs degenerate)");
      }
      if (o.case && o.tval !== o.tval && !o.excluded && !o.error) notes.push("skewness T is not a number (tied quantiles); not significant, as in R");
      var flag = o.sig === null ? "not assessed" : o.sig ? "significant skewness" : "no significant skewness";
      // QE where only R's qbeta() path (whether it warns) decides between two families: the page cannot tell which R
      // gives, so the mean and SD are withheld rather than shown as R's (Codex #880); both candidates are in the notes.
      var withhold = !!(o.estmeansd && o.estmeansd.qbetaUncertain);
      if (withhold) notes.push("mean and SD withheld: R gives one of the two fits named above (beta or " + o.estmeansd.dist + "), depending on whether its qbeta() warns; the page cannot tell which");
      var uc = unitCheck(o, s, input[i]);
      if (uc && uc.differs && !withhold) notes.push("unit caution: this estmeansd " + (UNIT_DEP[m[0]] ? m[0] : m[1]) + " value depends on the unit of measurement; the same summaries entered in units of the median give mean "
        + sigfig(uc.mean) + ", SD " + sigfig(uc.sd) + " in the entered unit");
      return { study: s.study, line: s.line, n: s.n, case: o.case, dist: o.dist === null ? "NA" : o.dist, mean: withhold ? NaN : o.mean, sd: withhold ? NaN : o.sd, tval: o.tval, crit: o.crit,
        sig: o.sig, flag: flag, excluded: o.excluded, error: o.error, notes: notes, estmeansd: o.estmeansd || null,
        // estmeansd's own answer is unreliable (degenerate MLN fit) or path-dependent (QE Weibull start): shown visibly
        unreliable: !!(o.estmeansd && (o.estmeansd.degenerate || o.estmeansd.weibullStartUncertain || o.estmeansd.pathSensitive || o.estmeansd.qbetaUncertain)),
        failed: !!(EST[m[0]] && o.notes.some(function (t) { return /^estmeansd \w+\.mean\.sd fails here/.test(t); })),
        unitCheck: withhold ? null : uc,
        input: { min: s.min, q1: s.q1, median: s.median, q3: s.q3, max: s.max, dist: input[i].dist } };
    });
    return { unitDependent: rows.filter(function (r) { return r.unitCheck && r.unitCheck.differs; }).length, rows: rows, method: m, test: res.test, testArg: res.testArg, transf: res.transf, dist: dist, warnings: res.warnings,
      reference: "metafor::conv.fivenum (metafor 4.8-0)" };
  }

  var UNIT_DEP = { qe: true, mln: true }, UNIT_GAP = 1e-3;
  function sigfig(x) { return String(+x.toPrecision(5)); }
  function fnum(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d) : "—"; }
  function full(x) { return (typeof x === "number" && x === x) ? String(x) : "NA"; }

  function toCSV(result) {
    var q = function (x) { var s = String(x); if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === "-" && isNaN(Number(s)))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var head = ["study", "n", "min", "q1", "median", "q3", "max", "case", "dist", "mean", "sd", "skew_T", "skew_crit", "skew_sig",
      "mean_method", "sd_method", "test", "transf", "notes"];
    var lines = [head.join(",")];
    result.rows.forEach(function (r) {
      lines.push([q(r.study), full(r.n), full(r.input.min), full(r.input.q1), full(r.input.median), full(r.input.q3), full(r.input.max),
        r.case || "NA", r.dist, full(r.mean), full(r.sd), full(r.tval), full(r.crit), r.sig === null ? "NA" : String(r.sig).toUpperCase(),
        result.method[0], result.method[1], String(result.test).toUpperCase(), String(result.transf).toUpperCase(), q(r.notes.join("; "))].join(","));
    });
    return lines.join("\r\n") + "\r\n";
  }

  // An R script that re-runs metafor::conv.fivenum on the analysed studies and compares every number. conv.fivenum
  // gets each row's INPUT dist (norm/lnorm), never the family qe fitted. For qe/bc/mln it also calls estmeansd
  // directly on every row the page estimated, to check the deterministic parts tightly: qe (all of it), bc with
  // avoid.mc = TRUE, mln's lambda / location / scale. conv.fivenum's own bc mean/SD is estmeansd's default Monte Carlo
  // estimator (a different approximation from avoid.mc = TRUE: printed for information); its mln mean/SD is a
  // 10,000-draw Monte Carlo, compared with the integral of the same truncated normal at R's parameters.
  function rScript(result) {
    var ok = result.rows.filter(function (r) { return !r.error; });
    var v = function (k) { return "c(" + ok.map(function (r) { return full(k === "n" ? r.n : r.input[k]); }).join(", ") + ")"; };
    var page = function (k) { return "c(" + ok.map(function (r) { return full(r[k]); }).join(", ") + ")"; };
    var m = result.method[0], est = !!EST[m], L = [];
    // A QE row whose family depends on R's qbeta() path has its mean and SD withheld (NA) on the page: R returns a
    // number there whichever family it keeps, so the script leaves that row's mean, SD and family unchecked.
    var undecided = function (r) { return !!(r.estmeansd && r.estmeansd.qbetaUncertain); };
    L.push("# median-to-mean: check the 'More methods (metafor conv.fivenum)' panel against metafor::conv.fivenum.");
    if (result.unitDependent) L.push("# Unit caution: for " + result.unitDependent + " of these studies the estmeansd value depends on the unit of measurement (the same summaries",
      "# in units of the median give a mean or SD that differs by more than 1e-3 of the SD). The values checked below are estmeansd's in the entered unit; see the notes column of the CSV.");
    if (est) {
      L.push("# method = \"" + m + "\" calls estmeansd::" + m + ".mean.sd for every study (install.packages(\"estmeansd\")).");
      if (m === "qe") L.push("# qe is deterministic: means, SDs and the selected distribution are compared to 1e-6 (relative); 2e-3 for a gamma fit, where R's optimiser can stop elsewhere.");
      else {
        if (m === "bc") {
          L.push("# The page's value is estmeansd's avoid.mc = TRUE branch: checked directly to 1e-6 (mean, SD, location, scale, lambda).");
          L.push("# conv.fivenum's bc uses estmeansd's default instead (sample mean/SD of n + 1000 simulated draws, seed 1234 below):");
          L.push("# a different approximation from avoid.mc = TRUE, not the same value plus noise, so it is printed for information only.");
        } else {
          L.push("# conv.fivenum's mln back-transforms by a 10,000-draw Monte Carlo (seed 1234 below), so its means and SDs are compared");
          L.push("# with R's integral of the same truncated normal at R's own location/scale/lambda (1e-5), not with the draws.");
          L.push("# The page's lambda, location and scale (R's own Nelder-Mead, ported) are checked to 1e-6.");
        }
      }
      L.push("# Skewness T and the critical value are exact formulas and are compared to 1e-9.");
    } else L.push("# Tolerance: |R - page| <= 1e-9 * max(1, |R|); NA must match NA.");
    if (ok.length < result.rows.length) L.push("# " + (result.rows.length - ok.length) + " refused row(s) left out (conv.fivenum would stop on them).");
    L.push("suppressPackageStartupMessages(library(metafor))");
    if (est) L.push("stopifnot(requireNamespace(\"estmeansd\", quietly = TRUE))");
    L.push("study <- c(" + ok.map(function (r) { return JSON.stringify(String(r.study)); }).join(", ") + ")");
    ["min", "q1", "median", "q3", "max", "n"].forEach(function (k) { L.push(k + " <- " + v(k)); });
    L.push("dist <- c(" + ok.map(function (r) { return '"' + (r.input.dist === "lnorm" ? "lnorm" : "norm") + '"'; }).join(", ") + ")   # input dist, as given to the page");
    L.push("res <- conv.fivenum(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, dist = dist,");
    L.push("  method = c(\"" + result.method[0] + "\", \"" + result.method[1] + "\"), test = " + String(result.testArg === undefined ? result.test : result.testArg).toUpperCase() +
      ", transf = " + String(result.transf).toUpperCase() + (est ? ", seed = 1234" : "") + ")");
    L.push("page <- list(mean = " + page("mean") + ", sd = " + page("sd") + ",");
    L.push("  tval = " + page("tval") + ", crit = " + page("crit") + ")");
    L.push("undecided <- c(" + ok.map(function (r) { return undecided(r) ? "TRUE" : "FALSE"; }).join(", ") + ")   # page withheld mean/SD: R's qbeta() path decides the family");
    L.push("r <- list(mean = as.numeric(res$mean), sd = res$sd, tval = attr(res$mean, \"tval\"), crit = attr(res$mean, \"crit\"))");
    L.push("bad <- 0");
    L.push("same <- function(a, b, tol) (is.na(a) && is.na(b)) || (!is.na(a) && !is.na(b) && abs(a - b) <= tol * max(1, abs(a)))");
    L.push("fld <- function(e, k) if (is.null(e[[k]])) NA_real_ else as.numeric(e[[k]])");
    L.push("report <- function(what, a, b) { bad <<- bad + 1; cat(sprintf(\"DIFFERS %s: R %s page %s\\n\", what, format(a, digits = 17), format(b, digits = 17))) }");
    var checkConvValues = !est || m === "qe";
    L.push("for (k in c(" + (checkConvValues ? "\"mean\", \"sd\", " : "") + "\"tval\", \"crit\")) for (i in seq_along(study)) {");
    L.push("  if (k %in% c(\"mean\", \"sd\") && undecided[i]) next");
    L.push("  tol <- if (k %in% c(\"tval\", \"crit\")) 1e-9 else " + (est ? "1e-6" : "1e-9"));
    L.push("  if (!same(r[[k]][i], page[[k]][i], tol)) report(paste(study[i], k), r[[k]][i], page[[k]][i])");
    L.push("}");
    if (est && !checkConvValues) L.push("for (k in c(\"mean\", \"sd\")) for (i in seq_along(study)) if (is.na(r[[k]][i]) != is.na(page[[k]][i])) report(paste(study[i], k, \"(NA pattern)\"), r[[k]][i], page[[k]][i])");
    if (m === "qe") {
      L.push("page.dist <- c(" + ok.map(function (r) { return r.dist === "NA" || !r.estmeansd || undecided(r) ? "NA" : '"' + r.dist + '"'; }).join(", ") + ")");
      L.push("r.dist <- attr(res$mean, \"dist\")");
      L.push("for (i in seq_along(study)) if (!is.na(page.dist[i]) && !identical(tolower(r.dist[i]), page.dist[i])) report(paste(study[i], \"selected distribution\"), r.dist[i], page.dist[i])");
    }
    if (est) {
      var er = ok.filter(function (r) { return r.estmeansd || r.failed; });
      var arg = function (r) {
        var a = [];
        [["min", "min.val"], ["q1", "q1.val"], ["median", "med.val"], ["q3", "q3.val"], ["max", "max.val"]].forEach(function (p) {
          if (r.input[p[0]] === r.input[p[0]]) a.push(p[1] + " = " + full(r.input[p[0]]));
        });
        return a.join(", ") + ", n = " + full(r.n);
      };
      L.push("# estmeansd called directly on every row the page estimated (or where its estmeansd call failed)");
      L.push("trunc.moments <- function(mu, s, l) {   # mean and SD of the back-transform of N(mu, s^2) truncated as estmeansd does");
      L.push("  if (l == 0) return(c(exp(mu + s^2 / 2), sqrt((exp(s^2) - 1) * exp(2 * mu + s^2))))");
      L.push("  b <- min(abs(mu + 1 / l) / s, 40); g <- function(z) pmax(l * (mu + s * z) + 1, 0)^(1 / l); w <- pnorm(b) - pnorm(-b)");
      L.push("  m <- integrate(function(z) g(z) * dnorm(z), -b, b, rel.tol = 1e-12)$value / w");
      L.push("  c(m, sqrt(integrate(function(z) (g(z) - m)^2 * dnorm(z), -b, b, rel.tol = 1e-12)$value / w)) }");
      L.push("direct <- list(");
      L.push(er.map(function (r) {
        var e = r.estmeansd, pv = r.failed ? "NULL" : "c(mean = " + full(r.mean) + ", sd = " + full(r.sd) +
          (m === "qe" ? "" : ", location = " + full(e.location) + ", scale = " + full(e.scale) + ", shape = " + full(e.shape)) + ")";
        return "  list(study = " + JSON.stringify(String(r.study)) + ", args = list(" + arg(r) + "), page = " + pv +
          (m === "qe" && !r.failed ? ", dist = \"" + e.dist + "\"" : "") + (undecided(r) ? ", undecided = TRUE" : "") + ")";
      }).join(",\n"));
      L.push(")");
      L.push("for (d in direct) {");
      L.push("  set.seed(1234)");
      L.push("  e <- try(suppressWarnings(do.call(estmeansd::" + m + ".mean.sd, c(d$args" + (m === "bc" ? ", list(avoid.mc = TRUE)" : "") + "))), silent = TRUE)");
      L.push("  if (inherits(e, \"try-error\") || is.null(d$page)) { if (inherits(e, \"try-error\") != is.null(d$page)) report(paste(d$study, \"estmeansd fails\"), inherits(e, \"try-error\"), is.null(d$page)); next }");
      if (m === "qe") {
        L.push("  if (isTRUE(d$undecided)) { cat(sprintf(\"NOT CHECKED %s: the page withholds mean/SD (R's qbeta() path decides beta vs %s); R gives %s, mean %.6g, SD %.6g\\n\", d$study, d$dist, e$selected.dist, fld(e, \"est.mean\"), fld(e, \"est.sd\"))); next }");
        L.push("  for (k in c(\"mean\", \"sd\")) if (!same(fld(e, paste0(\"est.\", k)), d$page[[k]], if (identical(d$dist, \"gamma\")) 2e-3 else 1e-6)) report(paste(d$study, \"qe.mean.sd\", k), fld(e, paste0(\"est.\", k)), d$page[[k]])");
        L.push("  if (!identical(tolower(as.character(e$selected.dist)), d$dist)) report(paste(d$study, \"qe.mean.sd selected.dist\"), e$selected.dist, d$dist)");
      } else if (m === "bc") {
        L.push("  for (k in c(\"mean\", \"sd\")) if (!same(fld(e, paste0(\"est.\", k)), d$page[[k]], 1e-6)) report(paste(d$study, \"bc.mean.sd(avoid.mc = TRUE)\", k), fld(e, paste0(\"est.\", k)), d$page[[k]])");
        L.push("  for (k in c(\"location\", \"scale\", \"shape\")) if (!same(fld(e, k), d$page[[k]], 1e-6)) report(paste(d$study, \"bc\", k), fld(e, k), d$page[[k]])");
      } else {
        L.push("  if (!same(fld(e, \"shape\"), d$page[[\"shape\"]], 1e-6)) report(paste(d$study, \"mln lambda\"), fld(e, \"shape\"), d$page[[\"shape\"]])");
        L.push("  for (k in c(\"location\", \"scale\")) if (!same(fld(e, k), d$page[[k]], 1e-6)) report(paste(d$study, \"mln\", k), fld(e, k), d$page[[k]])");
      }
      if (m !== "qe") {
        L.push("  i <- match(d$study, study)   # conv.fivenum's Monte Carlo mean/SD vs the integral at R's own parameters");
        L.push("  mi <- trunc.moments(fld(e, \"location\"), fld(e, \"scale\"), " + (m === "bc" ? "if (fld(e, \"shape\") >= 1e-8) fld(e, \"shape\") else 0" : "fld(e, \"shape\")") + ")");
        L.push("  cat(sprintf(\"%s: conv.fivenum (" + (m === "bc" ? "default MC estimator" : "Monte Carlo") + ") %.6g / %.6g; integral at R's parameters %.6g / %.6g; page %.6g / %.6g\\n\", d$study, r$mean[i], r$sd[i], mi[1], mi[2], d$page[[\"mean\"]], d$page[[\"sd\"]]))");
        if (m === "mln") L.push("  for (k in 1:2) if (!same(mi[k], d$page[[k]], 1e-5)) report(paste(d$study, \"mln integral\", c(\"mean\", \"sd\")[k]), mi[k], d$page[[k]])");
        else L.push("  # bc: the page is the avoid.mc = TRUE value (lognormal moments when lambda <= 0.01), checked above");
      }
      L.push("}");
    }
    L.push("cat(if (bad == 0) sprintf(\"MATCH: %d studies agree with metafor %s conv.fivenum" + (est ? " and estmeansd %s" : "") + "\\n\", length(study), packageVersion(\"metafor\")" +
      (est ? ", packageVersion(\"estmeansd\")" : "") + ") else sprintf(\"MISMATCH: %d values differ\\n\", bad))");
    return L.join("\n") + "\n";
  }

  function wire(doc) {
    doc = doc || root.document;
    var el = function (id) { return doc.getElementById(id); };
    var open = el("fm-open"); if (!open) return;
    var last = null;
    open.addEventListener("click", function () {
      var p = el("fm-panel"), show = p.hidden; p.hidden = !show; open.setAttribute("aria-expanded", String(show));
    });
    el("fm-use-current").addEventListener("click", function () {
      var sc = el("scenario").value, g = function (id) { return el(id).value.trim(); };
      var row = ["Current input", g("n"), sc === "C3" ? "" : g("a"), sc === "C2" ? "" : g("q1"), g("m"), sc === "C2" ? "" : g("q3"), sc === "C3" ? "" : g("b")];
      el("fm-input").value = "study,n,min,q1,median,q3,max\n" + row.join(",");
      // A programmatic change fires no input event: dispatch one, so the panel's own change handling
      // withdraws the results and downloads of the previous studies (Codex review pattern).
      el("fm-input").dispatchEvent(new Event("input", { bubbles: true }));
      el("fm-status").textContent = "Copied the current " + sc + " inputs. Press Estimate with these methods.";
    });
    // Withdraw a result: its table rows and both downloads go, so nothing on screen describes earlier inputs.
    var invalidate = function () { last = null; el("fm-body").innerHTML = ""; el("fm-download-csv").disabled = true; el("fm-download-r").disabled = true; };
    // qe, bc and mln estimate mean and SD together (conv.fivenum needs the same method for both): keep them paired.
    ["fm-mean", "fm-sd"].forEach(function (id, i) {
      el(id).addEventListener("change", function () {
        var other = el(i ? "fm-mean" : "fm-sd"), v = el(id).value;
        if (EST[v]) other.value = v; else if (EST[other.value]) other.value = "default";
      });
    });
    ["fm-input", "fm-mean", "fm-sd", "fm-dist", "fm-test", "fm-transf"].forEach(function (id) {
      el(id).addEventListener(id === "fm-input" ? "input" : "change", function () {
        if (last) { invalidate(); el("fm-status").textContent = "Settings or data changed: press Estimate with these methods again."; }
      });
    });
    el("fm-run").addEventListener("click", function () {
      invalidate();
      var body = el("fm-body"); body.innerHTML = "";
      var msgs = [];
      var p = parseStudies(el("fm-input").value);
      if (p.error) { el("fm-status").textContent = "Not estimated: " + p.error; return; }
      p.rowErrors.forEach(function (e) { msgs.push(e.message + " This row is not estimated."); });
      var res;
      try {
        res = analyse(p.studies, { meanMethod: el("fm-mean").value, sdMethod: el("fm-sd").value, dist: el("fm-dist").value,
          test: el("fm-test").checked, transf: el("fm-transf").checked });
      } catch (e) { el("fm-status").textContent = "Not estimated: " + e.message; return; }
      res.warnings.forEach(function (w) { msgs.unshift("conv.fivenum: " + w); });
      res.rowErrors = p.rowErrors;
      res.rows.forEach(function (r) {
        var tr = doc.createElement("tr");
        var cells = [r.study, String(r.n), r.case ? r.case + " (" + CASE_TEXT[r.case] + ")" : "—", r.dist, fnum(r.mean, 3), fnum(r.sd, 3),
          fnum(r.tval, 3), fnum(r.crit, 3), r.flag, r.notes.join("; ")];
        cells.forEach(function (t, i) {
          var td = doc.createElement("td"); td.textContent = t;
          if (i === 8 && r.sig) td.setAttribute("class", "fm-sig");
          if ((i === 4 || i === 5) && r.unreliable) td.setAttribute("class", "fm-unreliable");
          tr.appendChild(td);
        });
        body.appendChild(tr);
      });
      var nsig = res.rows.filter(function (r) { return r.sig; }).length;
      var nest = res.rows.filter(function (r) { return isFinite(r.mean) && isFinite(r.sd); }).length;
      msgs.unshift(res.rows.length + " studies: " + nest + " with mean and SD, " + nsig + " with significant skewness" +
        (res.test ? " (left without an estimate, as conv.fivenum's default test = TRUE)." : EST[res.method[0]] ?
          " (conv.fivenum does not apply the test with " + res.method[0] + (res.method[0] === "qe" ? ", except to rows with a negative value" : "") + ")." :
          " (estimated anyway: test = FALSE)."));
      var unrel = res.rows.filter(function (r) { return r.unreliable; });
      if (unrel.length) msgs.push("Warning: " + unrel.map(function (r) { return r.study; }).join(", ") + " -- " +
        (unrel.some(function (r) { return r.estmeansd.degenerate; }) ? "degenerate MLN fit (lambda at the edge of estmeansd's search interval or a negligible scale): " : "") +
        "R's own estimate is unreliable or depends on its optimiser's path here; see the row notes.");
      if (res.unitDependent) msgs.push("Unit caution: for " + res.rows.filter(function (r) { return r.unitCheck && r.unitCheck.differs; }).map(function (r) { return r.study; }).join(", ") +
        " the " + (UNIT_DEP[res.method[0]] ? res.method[0] : res.method[1]) + " estimate (as R estmeansd) depends on the unit of measurement: the same summaries in units of the median give a different mean or SD (more than 1e-3 of the SD). Both values are in the row notes; the mean and SD columns are estmeansd's.");
      el("fm-status").textContent = msgs.join(" ");
      last = res;
      root.__almM2MFivenumBatch = function () { return last; };
      el("fm-download-csv").disabled = false; el("fm-download-r").disabled = false;
    });
    var download = function (name, text, type) {
      var a = doc.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
      doc.body.appendChild(a); a.click(); a.remove();
    };
    el("fm-download-csv").addEventListener("click", function () { if (last) download("median-to-mean-conv-fivenum.csv", toCSV(last), "text/csv"); });
    el("fm-download-r").addEventListener("click", function () { if (last) download("median-to-mean-conv-fivenum-check.R", rScript(last), "text/plain"); });
  }

  var api = { parseStudies: parseStudies, analyse: analyse, toCSV: toCSV, rScript: rScript, wire: wire, LABEL: LABEL };
  if (typeof module === "object" && module.exports) module.exports = api;
  else {
    root.M2MFivenumBatch = api;
    if (root.document) {
      if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", function () { wire(); });
      else wire();
    }
  }
})(typeof window !== "undefined" ? window : this);
