/* multivariate-ma/metareg-ui.js — "Multivariate meta-regression" panel, engine multivariate-ma/metareg.js.
 * Reads the studies the page currently uses (window.AlmMvPage.current().parsed.rows) and a moderator table matched
 * to them by study label. Nothing displayed elsewhere on the page changes. Any change to the study data or to this
 * panel's inputs clears the panel's results until it is refitted, so the panel never shows a stale fit.
 * window._almLastMvMetareg() returns the values behind the tables. */
(function () {
  "use strict";
  function el(id) { return document.getElementById(id); }
  function sig(x, s) { if (!(typeof x === "number" && isFinite(x))) return "—"; if (x === 0) return "0"; var a = Math.abs(x); return (a >= 1e-3 && a < 1e6) ? String(+x.toPrecision(s || 4)) : x.toExponential((s || 4) - 1); }
  function fmtP(p) { return (typeof p === "number" && isFinite(p)) ? (p < 1e-4 ? "< 0.0001" : p.toFixed(4)) : "—"; }
  var BERKEY = "# label, publication year\nlabel, pubyear\nTrial 1, 1983\nTrial 2, 1982\nTrial 3, 1979\nTrial 4, 1987\nTrial 5, 1988";
  var HYP = "# label, isolated systolic hypertension (1 = yes)\nlabel, ish\nStudy 1, 0\nStudy 2, 0\nStudy 3, 0\nStudy 4, 0\nStudy 5, 0\nStudy 6, 0\nStudy 7, 0\nStudy 8, 1\nStudy 9, 1\nStudy 10, 1";
  var state = { result: null, data: null, outcomes: null };
  window._almLastMvMetareg = function () { return state.result; };

  function csvFields(line) {
    var fields = [], field = "", quoted = false, closed = false;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (quoted) { if (c === '"' && line.charAt(i + 1) === '"') { field += '"'; i++; } else if (c === '"') { quoted = false; closed = true; } else field += c; }
      else if (c === ",") { fields.push(field.trim()); field = ""; closed = false; }
      else if (closed) { if (!/\s/.test(c)) return null; }
      else if (c === '"') { if (field.trim()) return null; field = ""; quoted = true; }
      else field += c;
    }
    if (quoted) return null;
    fields.push(field.trim()); return fields;
  }
  function num(s) { return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(s).trim()) ? Number(s) : NaN; }
  // Moderator table: "label, x1[, x2 ...]"; an optional first line whose values are all non-numeric names the moderators.
  function parseModerators(text) {
    var names = null, rows = [], m = null, err = null;
    String(text || "").split(/\r?\n/).some(function (line, idx) {
      var t = line.trim(); if (!t || t.charAt(0) === "#") return false;
      var p = csvFields(t), where = "Moderators, line " + (idx + 1);
      if (!p) { err = where + ": malformed CSV quoting."; return true; }
      if (p.length < 2) { err = where + ": needs a study label and at least one moderator value."; return true; }
      if (m === null) m = p.length - 1;
      if (p.length - 1 !== m) { err = where + ": has " + (p.length - 1) + " moderator value(s); earlier lines have " + m + "."; return true; }
      var vals = p.slice(1).map(num);
      if (!rows.length && names === null && vals.every(function (v) { return isNaN(v); })) { names = p.slice(1); return false; }
      if (!vals.every(isFinite)) { err = where + " (" + p[0] + "): every moderator value must be a number."; return true; }
      rows.push({ line: idx + 1, label: p[0], x: vals });
      return false;
    });
    if (err) return { error: err };
    if (!rows.length) return { error: "Enter one moderator row per study: label, value[, value ...]." };
    var seen = Object.create(null), dup = null;
    rows.forEach(function (r) { if (seen[r.label]) dup = dup || r.label; seen[r.label] = true; });
    if (dup !== null) return { error: "Moderators: study label \"" + dup + "\" appears more than once." };
    var unnamed = !names;
    if (!names) names = rows[0].x.map(function (_, j) { return "x" + (j + 1); });
    return { names: names.map(function (s, j) { return s || "x" + (j + 1); }), rows: rows, unnamed: unnamed };
  }
  // Match the moderator rows to the page's used studies, in the page's order.
  function build(parsed, mods) {
    var labels = parsed.rows.map(function (r) { return r.label; }), seen = Object.create(null), dup = null;
    labels.forEach(function (l) { if (seen[l]) dup = dup || l; seen[l] = true; });
    if (dup !== null) return { error: "Study labels must be unique to match moderators; \"" + dup + "\" appears more than once in the study data." };
    var byLabel = Object.create(null); mods.rows.forEach(function (r) { byLabel[r.label] = r; });
    var missing = labels.filter(function (l) { return !byLabel[l]; });
    if (missing.length) return { error: "No moderator row for stud" + (missing.length > 1 ? "ies " : "y ") + missing.map(function (l) { return "\"" + l + "\""; }).join(", ") + ". Every study used in the fit needs moderator values." };
    var unused = mods.rows.filter(function (r) { return !seen[r.label]; }).map(function (r) { return r.label; });
    return {
      data: { y: parsed.rows.map(function (r) { return r.y.slice(); }), S: parsed.rows.map(function (r) { return [r.v[0], r.cov, r.v[1]]; }), X: parsed.rows.map(function (r) { return byLabel[r.label].x.slice(); }), names: mods.names.slice() },
      unused: unused
    };
  }
  function row(body, cells) {
    var tr = document.createElement("tr");
    cells.forEach(function (c, j) { var td = document.createElement(j === 0 ? "th" : "td"); if (j === 0) td.setAttribute("scope", "row"); td.textContent = c; tr.appendChild(td); });
    body.appendChild(tr);
  }
  var BODIES = ["mr-coef-body", "mr-psi-body", "mr-tests-body", "mr-fit-body"];
  function clear(msg) {
    BODIES.forEach(function (id) { el(id).innerHTML = ""; });
    el("mr-warn").textContent = ""; state.result = null; state.data = null; el("mr-dl-r").disabled = true;
    if (msg != null) el("mr-status").textContent = msg;
  }
  function fitNow() {
    clear("");
    var page = window.AlmMvPage, status = el("mr-status");
    if (!page || !window.AlmMvMetareg) { status.textContent = "The meta-regression engine is not loaded."; return; }
    page.flush();
    var parsed = page.current().parsed;
    if (!parsed || parsed.invalid || !parsed.rows || parsed.rows.length < 2) { status.textContent = "Refused: enter at least two complete studies above."; return; }
    var mods = parseModerators(el("mr-data").value);
    if (mods.error) { status.textContent = "Refused: " + mods.error; return; }
    var b = build(parsed, mods);
    if (b.error) { status.textContent = "Refused: " + b.error; return; }
    var lvInput = el("mr-level"), method = el("mr-method").value || "REML";
    var r = window.AlmMvMetareg.fit(b.data, { method: method, level: Number(lvInput.value) });
    if (r.status !== "ok") { status.textContent = "Refused: " + r.reason; if (/^Confidence level/.test(r.reason)) lvInput.setAttribute("aria-invalid", "true"); return; }
    lvInput.removeAttribute("aria-invalid");
    var o = parsed.outcomes || ["Outcome 1", "Outcome 2"], lv = String(r.level);
    state.result = Object.assign({ outcomes: o, labels: parsed.rows.map(function (s) { return s.label; }), unusedModeratorRows: b.unused }, r);
    state.data = b.data; state.outcomes = o; el("mr-dl-r").disabled = false;
    Array.prototype.forEach.call(document.querySelectorAll(".mr-lv"), function (s) { s.textContent = lv; });
    var mname = { REML: "REML", ML: "maximum likelihood", FIXED: "fixed effects (between-study covariance 0)" }[r.method];
    status.textContent = "k = " + r.k + " studies, " + r.n + " observations, " + r.p + " coefficients (" + (r.q - 1) + " moderator" + (r.q > 2 ? "s" : "") + " per outcome); " + mname + "; level " + lv + "%.";
    var warns = r.warnings.slice();
    // "Trial 1, 0,5" without a header row is two values (0 and 5), not 0.5: say how the rows were read.
    if (mods.unnamed && mods.names.length > 1) warns.push("No header row names the moderators, so each row was read as " + mods.names.length + " moderators (" + mods.names.join(", ") + "). A comma always separates values: write a decimal point (0.5, not 0,5).");
    if (b.unused.length) warns.push("Moderator rows not matched to any study used above were ignored: " + b.unused.join(", ") + ".");
    el("mr-warn").textContent = warns.join(" ");
    var cb = el("mr-coef-body");
    r.coef.forEach(function (c) { row(cb, [o[c.outcome] + ": " + c.term, sig(c.est, 5), sig(c.se, 4), sig(c.z, 4), fmtP(c.p), "[" + sig(c.lo, 5) + ", " + sig(c.hi, 5) + "]"]); });
    var pb = el("mr-psi-body");
    if (r.method === "FIXED") row(pb, ["Fixed effects", "0", "0", "—", "0"]);
    else row(pb, [r.method, sig(r.Psi[0][0], 5) + " (SD " + sig(r.tau[0], 4) + ")", sig(r.Psi[1][1], 5) + " (SD " + sig(r.tau[1], 4) + ")", r.rho == null || (window.AlmMvPlus && window.AlmMvPlus.rhoUndefined(r.Psi, window.AlmMvPlus.meanWithin(parsed.rows))) ? "not estimable" : sig(r.rho, 4), sig(r.Psi[0][1], 5)]);
    var tb = el("mr-tests-body"), h = r.het, w = r.wald;
    row(tb, ["Residual heterogeneity, both outcomes (Cochran Q)", "Q = " + sig(h.Q, 5) + ", df = " + h.df + ", p " + (h.p < 1e-4 ? "< 0.0001" : "= " + fmtP(h.p)) + "; I² = " + sig(h.I2, 3) + "%"]);
    [0, 1].forEach(function (j) { var e = h.perOutcome[j]; row(tb, ["Residual heterogeneity, " + o[j], "Q = " + sig(e.Q, 5) + ", df = " + e.df + ", p " + (e.p < 1e-4 ? "< 0.0001" : "= " + fmtP(e.p))]); });
    row(tb, ["Moderators, both outcomes (Wald, all slopes = 0)", "χ² = " + sig(w.all.chi2, 5) + ", df = " + w.all.df + ", p " + (w.all.p < 1e-4 ? "< 0.0001" : "= " + fmtP(w.all.p))]);
    [w.outcome1, w.outcome2].forEach(function (e, j) { row(tb, ["Moderators, " + o[j] + " (Wald)", "χ² = " + sig(e.chi2, 5) + ", df = " + e.df + ", p " + (e.p < 1e-4 ? "< 0.0001" : "= " + fmtP(e.p))]); });
    row(el("mr-fit-body"), [sig(r.logLik, 6), r.method === "REML" ? sig(r.logLikMixmeta, 6) : sig(r.logLik, 6), sig(r.AIC, 6), sig(r.BIC, 6), String(r.npar)]);
  }
  function invalidate() { if (state.result || /^Refused/.test(el("mr-status").textContent)) clear("Inputs changed: press Fit meta-regression."); }
  ["f-data", "f-o1", "f-o2", "f-rhow", "mr-data", "mr-level"].forEach(function (id) { el(id).addEventListener("input", invalidate); });
  ["f-mode", "mr-method", "f-csv"].forEach(function (id) { el(id).addEventListener("change", invalidate); });
  ["btn-ex-berkey", "btn-ex-hyp", "btn-clear"].forEach(function (id) { el(id).addEventListener("click", invalidate); });
  el("mr-run").addEventListener("click", fitNow);
  el("mr-ex-berkey").addEventListener("click", function () { if (window.AlmMvPage) window.AlmMvPage.load(window.AlmMvPage.EXAMPLE, "cov", "PD", "AL"); el("mr-data").value = BERKEY; fitNow(); });
  el("mr-ex-hyp").addEventListener("click", function () { if (window.AlmMvPage) window.AlmMvPage.load(window.AlmMvPage.EXAMPLE_HYP, "r", "SBP", "DBP"); el("mr-data").value = HYP; fitNow(); });
  el("mr-dl-r").addEventListener("click", function () {
    if (!state.result || !window.AlmMvPage) return;
    window.AlmMvPage.download("multivariate-ma-metaregression.R", new Blob([window.AlmMvMetareg.rScript(state.data, { method: state.result.method, level: state.result.level, Psi: state.result.Psi, logLik: state.result.logLik, beta: state.result.beta }, state.outcomes)], { type: "text/plain" }));
  });
  window.AlmMvMetaregUI = { fit: fitNow, parseModerators: parseModerators, build: build, BERKEY: BERKEY, HYP: HYP };
  el("mr-status").textContent = "Enter moderators and press Fit meta-regression.";
})();
