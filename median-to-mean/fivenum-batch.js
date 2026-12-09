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

  function splitLine(line, delim) {
    return line.split(delim).map(function (s) { s = s.trim(); return /^"[^"\r\n]*"$/.test(s) ? s.slice(1, -1).trim() : s; });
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
    var cols = splitLine(head, delim).map(function (h) { return h.toLowerCase(); });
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
      var lineNo = idx[r] + 1, cells = splitLine(lines[idx[r]], delim);
      var label = "Line " + lineNo;
      if (cells.length !== keys.length) {
        rowErrors.push({ line: lineNo, message: label + ": " + cells.length + " fields, header has " + keys.length +
          (delim === "," ? " (decimal commas are not accepted; use decimal points)." : ".") });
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
    var rows = res.rows.map(function (o, i) {
      var s = studies[i], notes = s.warnings.slice();
      if (o.error) notes.push("Refused: " + o.error + ". (R's conv.fivenum stops the whole call here; the other studies are estimated.)");
      notes = notes.concat(o.notes);
      if (o.estmeansd && o.estmeansd.dist) notes.push("qe selected the " + o.estmeansd.dist + " distribution");
      if (o.estmeansd && o.estmeansd.shape !== undefined) notes.push("Box-Cox lambda " + o.estmeansd.shape.toPrecision(4));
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
      return { study: s.study, line: s.line, n: s.n, case: o.case, dist: o.dist === null ? "NA" : o.dist, mean: o.mean, sd: o.sd, tval: o.tval, crit: o.crit,
        sig: o.sig, flag: flag, excluded: o.excluded, error: o.error, notes: notes,
        input: { min: s.min, q1: s.q1, median: s.median, q3: s.q3, max: s.max } };
    });
    return { rows: rows, method: m, test: res.test, testArg: res.testArg, transf: res.transf, dist: dist, warnings: res.warnings,
      reference: "metafor::conv.fivenum (metafor 4.8-0)" };
  }

  function fnum(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d) : "—"; }
  function full(x) { return (typeof x === "number" && x === x) ? String(x) : "NA"; }

  function toCSV(result) {
    var q = function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; };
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

  // An R script that re-runs metafor::conv.fivenum on the analysed studies and compares every number.
  function rScript(result) {
    var ok = result.rows.filter(function (r) { return !r.error; });
    var v = function (k) { return "c(" + ok.map(function (r) { return full(k === "n" ? r.n : r.input[k]); }).join(", ") + ")"; };
    var page = function (k) { return "c(" + ok.map(function (r) { return full(r[k]); }).join(", ") + ")"; };
    var L = [];
    L.push("# median-to-mean: check the 'More methods (metafor conv.fivenum)' panel against metafor::conv.fivenum.");
    var est = EST[result.method[0]];
    if (est) {
      L.push("# method = \"" + result.method[0] + "\" calls estmeansd::" + result.method[0] + ".mean.sd for every study (install.packages(\"estmeansd\")).");
      L.push("# The page fits with its own optimiser and back-transforms by numerical integration; estmeansd's bc/mln use Monte");
      L.push("# Carlo by default (seeded below), so means and SDs are compared to a relative tolerance: qe 1e-4, bc and mln 5e-2.");
      L.push("# Skewness T and the critical value are exact formulas and are compared to 1e-9.");
    } else L.push("# Tolerance: |R - page| <= 1e-9 * max(1, |R|); NA must match NA.");
    if (ok.length < result.rows.length) L.push("# " + (result.rows.length - ok.length) + " refused row(s) left out (conv.fivenum would stop on them).");
    L.push("suppressPackageStartupMessages(library(metafor))");
    L.push("study <- c(" + ok.map(function (r) { return JSON.stringify(String(r.study)); }).join(", ") + ")");
    ["min", "q1", "median", "q3", "max", "n"].forEach(function (k) { L.push(k + " <- " + v(k)); });
    L.push("dist <- c(" + ok.map(function (r) { return '"' + r.dist + '"'; }).join(", ") + ")");
    L.push("res <- conv.fivenum(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, dist = dist,");
    L.push("  method = c(\"" + result.method[0] + "\", \"" + result.method[1] + "\"), test = " + String(result.testArg === undefined ? result.test : result.testArg).toUpperCase() +
      ", transf = " + String(result.transf).toUpperCase() + (est ? ", seed = 1234" : "") + ")");
    L.push("page <- list(mean = " + page("mean") + ", sd = " + page("sd") + ",");
    L.push("  tval = " + page("tval") + ", crit = " + page("crit") + ")");
    L.push("r <- list(mean = as.numeric(res$mean), sd = res$sd, tval = attr(res$mean, \"tval\"), crit = attr(res$mean, \"crit\"))");
    L.push("tol <- c(mean = " + (est ? (result.method[0] === "qe" ? "1e-4" : "5e-2") : "1e-9") + ", sd = " + (est ? (result.method[0] === "qe" ? "1e-4" : "5e-2") : "1e-9") + ", tval = 1e-9, crit = 1e-9)");
    L.push("bad <- 0");
    L.push("for (k in names(page)) for (i in seq_along(study)) {");
    L.push("  a <- r[[k]][i]; b <- page[[k]][i]");
    L.push("  same <- (is.na(a) && is.na(b)) || (!is.na(a) && !is.na(b) && abs(a - b) <= tol[[k]] * max(1, abs(a)))");
    L.push("  if (!same) { bad <- bad + 1; cat(sprintf(\"DIFFERS %s %s: R %s page %s\\n\", study[i], k, format(a, digits = 17), format(b, digits = 17))) }");
    L.push("}");
    L.push("cat(if (bad == 0) sprintf(\"MATCH: %d studies x 4 quantities agree with metafor %s conv.fivenum\\n\", length(study), packageVersion(\"metafor\")) else sprintf(\"MISMATCH: %d values differ\\n\", bad))");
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
      el("fm-status").textContent = "Copied the current " + sc + " inputs. Press Estimate with these methods.";
    });
    var invalidate = function () { last = null; el("fm-download-csv").disabled = true; el("fm-download-r").disabled = true; };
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
