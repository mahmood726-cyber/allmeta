/* nma/design-inconsistency-panel.js -- design-based inconsistency: Q decomposition, local contrast tests with a multiplicity
 * correction, and a false-alarm calibration of the whole decision rule on THIS network.
 *
 * Beside the net heat panel (which draws the Q_i-by-detached-design matrix): this panel gives the common- and random-effects
 * decomposition (total / within / between designs, tau^2 within designs, the design-by-treatment interaction Q), Q after
 * detaching each design, residual z-tests of every testable design contrast (p multiplied by the number of distinct tests)
 * and a Monte-Carlo calibration of how often those tests fire on perfectly consistent data of the same shape.
 * R: the global numbers (Q total, within, between, detach, tau^2 within) equal netmeta 3.6.1 decomp.design() / netheat() on
 * 8 networks (hub/shared/tests/unit/nma-design-inconsistency.test.mjs). The local tests and the calibration have no netmeta
 * counterpart: they are checked by theory and simulation, not against R. Uses the data of the page; changes nothing above.
 * Engine: shared/nma-design-inconsistency.js. Treat-effect rows need every pairwise contrast of a multi-arm study.
 */
(function (global) {
  "use strict";
  function mount() {
    var K = global.AlmPanelKit, D = global.AlmNmaDesignInconsistency, host = global.document && document.getElementById("alm-designinc");
    if (!host || host.__almReady || !K || !D || typeof host.replaceChildren !== "function" || typeof document.createTextNode !== "function") return;  // needs a real DOM (offline stub harnesses skip it)
    host.__almReady = true;
    var el = K.el;
    host.appendChild(el("h2", "Design-based inconsistency: decomposition, local tests, calibration", { id: "di-title" }));
    host.appendChild(el("p", "Studies are grouped into designs (the set of treatments compared); only disagreement between designs counts as inconsistency. The global numbers (Q total, within and between designs, Q after detaching each design, τ² within designs) are those of netmeta 3.6.1 decomp.design() and netheat(), reproduced on 8 networks. The local contrast tests (p multiplied by the number of distinct tests) and the calibration of how often they fire on consistent data have no netmeta counterpart and are checked by theory and simulation only. Uses the data above; nothing above changes. A network with no closed loop has nothing to test.", { "class": "note" }));
    var reps = K.field("Calibration replicates", "di-reps", "300", { attrs: { inputmode: "numeric" } });
    var run = el("button", "Run design-inconsistency analysis", { type: "button", id: "di-run", "class": "secondary" });
    var cal = el("button", "Calibrate false-alarm rate", { type: "button", id: "di-cal", "class": "secondary" });
    var rb = el("button", "Download R script", { type: "button", id: "di-r", "class": "secondary" });
    cal.disabled = true; rb.disabled = true;
    var status = el("p", "Not calculated.", { id: "di-status", role: "status", "aria-live": "polite", "class": "note" }), out = el("div", null, { id: "di-out" }), calOut = el("div", null, { id: "di-cal-out" });
    var bar = el("div", null, { "class": "actions", style: "flex-wrap:wrap;gap:.6rem;align-items:flex-end" });
    [reps.label, run, cal, rb].forEach(function (n) { bar.appendChild(n); });
    [bar, status, out, calOut].forEach(function (n) { host.appendChild(n); });
    var last = null;
    function clear(msg) { last = null; out.replaceChildren(); calOut.replaceChildren(); cal.disabled = true; rb.disabled = true; status.textContent = msg || "Inputs changed. Run the analysis again."; }
    var f = function (id) { var e = document.getElementById(id); return e ? e.value : ""; };
    function rowsFromPage() {
      if (typeof global.__almNmaCompute !== "function") throw new Error("the page's analysis is not available.");
      var base = global.__almNmaCompute(f("f-data"), f("f-ref"), { tau: f("f-tau") || "DL", randomCi: f("f-ci") || "classic" });
      if (!base || !base.rows || !base.rows.length) throw new Error((base && base.error) || "the page has no usable data.");
      // the page holds est = t2 - t1; the engine wants TE = treat1 - treat2, so treat1 = t2
      return base.rows.map(function (r) { return { studlab: String(r.study), treat1: String(r.t2), treat2: String(r.t1), TE: r.est, seTE: r.se }; });
    }
    function p(x) { return x == null || !isFinite(x) ? "NA" : x < 1e-4 ? x.toExponential(2) : x.toFixed(4); }
    function rScript(rows, d) {
      var q = function (a) { return "c(" + a.map(K.rstr).join(", ") + ")"; };
      return ["# Design-based inconsistency (allmeta nma page) -- R check with netmeta",
        "library(netmeta)",
        "dat <- data.frame(studlab = " + q(rows.map(function (r) { return r.studlab; })) + ",", "  treat1 = " + q(rows.map(function (r) { return r.treat1; })) + ", treat2 = " + q(rows.map(function (r) { return r.treat2; })) + ",",
        "  TE = " + K.rvec(rows.map(function (r) { return r.TE; })) + ", seTE = " + K.rvec(rows.map(function (r) { return r.seTE; })) + ", stringsAsFactors = FALSE)",
        "net <- netmeta(TE, seTE, treat1, treat2, studlab, data = dat, common = TRUE, random = FALSE)",
        "dd <- decomp.design(net)", "print(dd$Q.decomp)", "print(dd$Q.het.design)", "print(dd$Q.inc.detach)",
        "cat(\"page: Q total \", " + K.r17(d.common.qTotal) + ", \" within \", " + K.r17(d.common.qHet) + ", \" between \", " + K.r17(d.common.qInc) + ", \"\\n\")",
        "cat(\"page: tau2 within designs \", " + K.r17(d.tau2Within) + ", \"\\n\")",
        "# local contrast tests and the calibration have no R counterpart; check the global numbers above"].join("\n") + "\n";
    }
    run.addEventListener("click", function () {
      var rows, d, lt;
      clear("Calculating.");
      try { rows = rowsFromPage(); d = D.decompose(rows); lt = D.localTests(rows, {}); } catch (e) { status.textContent = "Design-inconsistency analysis refused: " + (e.message || e); return; }
      last = { rows: rows, d: d, lt: lt };
      var c = d.common, trs = [
        ["Total", K.fmt(c.qTotal, 4), String(c.dfTotal), c.dfTotal > 0 ? p(c.pTotal) : "not applicable"],
        ["Within designs", K.fmt(c.qHet, 4), String(d.dfHet), d.dfHet > 0 ? p(c.pHet) : "not applicable"],
        ["Between designs (design-by-treatment interaction)", K.fmt(c.qInc, 4), String(d.dfInc), d.dfInc > 0 ? p(c.pInc) : "not applicable"]];
      if (d.random) trs.push(["Between designs, random effects (τ² within = " + K.fmt(d.tau2Within, 5) + ")", K.fmt(d.random.qInc, 4), String(d.random.dfInc), p(d.random.pInc)]);
      var parts = [K.table("Q decomposition (common-effects design-based model, as netmeta decomp.design)", ["Source", "Q", "df", "p"], trs, { id: "di-decomp" })];
      if (d.detach.length) parts.push(K.table("Between-designs Q after detaching one design", ["Design detached", "Q", "df"], d.detach.map(function (x) { return [x.design, K.fmt(x.q, 4), String(x.df)]; }), { id: "di-detach" }));
      if (lt.contrasts.length) {
        parts.push(K.table("Local tests of design contrasts (residual from the consistency model; p multiplied by " + lt.nDistinct + " distinct test" + (lt.nDistinct === 1 ? "" : "s") + ")", ["Design", "Contrast", "z", "p", "Adjusted p", "Flag"],
          lt.contrasts.map(function (x) { return [x.design, x.treat1 + " vs " + x.treat2, K.fmt(x.z, 3), p(x.p), p(x.pAdjusted), x.flagged ? "flagged" : ""]; }), { id: "di-local" }));
        parts.push(el("p", "Scale for the tests: τ² = " + K.fmt(lt.tau2, 5) + " (" + lt.mode + "). " + (lt.mode === "within" && lt.dfHet > 0 ? "p-values refer z to a t distribution with " + lt.dfHet + " degree" + (lt.dfHet === 1 ? "" : "s") + " of freedom (the within-design df)" + (lt.dfHet < 5 ? "; with so few, even a large z is rarely flagged, so no flag is not evidence of consistency" : "") + "." : "p-values are normal.") + " Flags are screening, not proof: use the calibration below to see how often this rule fires on a consistent network of this shape.", { "class": "note" }));
      } else parts.push(el("p", lt.note || "No testable design contrast.", { "class": "note", id: "di-noloop" }));
      if (d.excluded && d.excluded.length) parts.push(el("p", "Not used (not connected to the network or single-arm): " + d.excluded.join(", ") + ".", { "class": "note" }));
      out.replaceChildren.apply(out, parts);
      cal.disabled = d.dfInc < 1; rb.disabled = false;
      status.textContent = d.dfInc < 1 ? "Calculated. The network has no closed loop of designs, so there is no inconsistency to measure." : "Calculated for " + d.nStudies + " studies in " + d.nDesigns + " designs and " + d.nTreatments + " treatments.";
    });
    cal.addEventListener("click", function () {
      if (!last) return;
      var n;
      try { n = K.num(reps.input.value, "Replicates"); if (!(n >= 50 && n <= 2000 && Math.floor(n) === n)) throw new Error("Replicates must be a whole number from 50 to 2000."); } catch (e) { status.textContent = e.message; return; }
      status.textContent = "Calibrating…";
      setTimeout(function () {
        var r;
        try { r = D.calibrate(last.rows, { reps: n, seed: 20261230 }); } catch (e) { status.textContent = "Calibration failed: " + (e.message || e); return; }
        var pc = function (x) { return (100 * x.rate).toFixed(1) + "% (" + (100 * x.lo).toFixed(1) + "–" + (100 * x.hi).toFixed(1) + "%)"; };
        calOut.replaceChildren(K.table("False-alarm rate on simulated consistent data with this network's designs, τ² = " + K.fmt(r.tau2Used, 5) + " (" + r.reps + " replicates, α = " + r.alpha + ")", ["Rule", "Fires on consistent data"],
          [["Any local contrast flagged (adjusted p)", pc(r.localAnyFlag)], ["Global Q test (chi-square)", pc(r.globalChi2)], ["Global test, F with within-design df", pc(r.globalF)]], { id: "di-cal-table" }));
        status.textContent = "Calibration done: a rate far above " + (100 * r.alpha).toFixed(0) + "% means a flag on this network is weaker evidence than its p-value suggests.";
        last.cal = r;
      }, 0);
    });
    rb.addEventListener("click", function () { if (last) K.download("design-inconsistency-check.R", rScript(last.rows, last.d), "text/plain"); });
    ["input", "change"].forEach(function (t) { document.addEventListener(t, function (e) { if (e.target && /^f-/.test(e.target.id || "")) clear(); }, true); });
    // these buttons fill the page's fields from code, which sends no input event
    document.addEventListener("click", function (e) { if (last && e.target && e.target.closest && e.target.closest("#btn-example,#btn-reset,#btn-bus")) clear(); }, true);
    document.addEventListener("change", function (e) { if (last && e.target && e.target.id === "file-import") clear(); }, true);
    global.__almDesignIncLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
