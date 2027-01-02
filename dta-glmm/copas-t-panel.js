/* Panel "Publication bias: what if studies are missing?" for the dta-glmm page (copas-t.js, Hu et al. 2026).
 * Uses the studies and the fit of the last analysis (window.__almDtaGlmm). Self-mounting; its inputs are
 * kept out of the page's saved state (data-alm-noautosave). The work runs in copas-t-worker.js. */
(function () {
  "use strict";
  var C = window.DtaCopasT, K = window.AlmPageKit;
  if (!C || !K) return;
  var workerURL = new URL("copas-t-worker.js", document.currentScript.src), LIMIT = 180000;
  var STAT = { dor: { c0: 1, c1: 1, label: "diagnostic odds ratio" }, sens: { c0: 0, c1: 1, label: "sensitivity" }, spec: { c0: 1, c1: 0, label: "specificity" } };
  var DASH = ["", "10 4", "6 4", "3 3", "1 4", "12 3 2 3"];
  function f3(x) { return x == null || !isFinite(x) ? "not defined" : x.toFixed(3); }
  function withCI(x, ci) { return f3(x) + (x == null ? "" : ci && isFinite(ci.lower) ? " (" + f3(ci.lower) + " to " + f3(ci.upper) + ")" : " (no interval)"); }
  function readPs(text) {
    var parts = String(text).split(/[\s,;]+/).filter(Boolean), ps = [];
    if (!parts.length) throw new Error("Enter at least one selection probability, for example 0.8, 0.6, 0.4, 0.2.");
    parts.forEach(function (s) { var v = /^(0?\.\d+|1(\.0+)?|0)$/.test(s) ? +s : NaN; if (!(v >= 0.1 && v <= 1)) throw new Error('"' + s + '" is not a selection probability between 0.1 and 1 (use a decimal point).'); if (v < 1 && ps.indexOf(v) < 0) ps.push(v); });
    if (!ps.length) throw new Error("Enter at least one selection probability below 1. The row for p = 1 is always shown.");
    if (ps.length > 5) throw new Error("Enter at most 5 selection probabilities below 1.");
    return ps.sort(function (a, b) { return b - a; });
  }
  function plot(rows) {
    var W = 520, H = 440, L = 56, T = 14, w = 440, h = 370, X = function (v) { return L + v * w; }, Y = function (v) { return T + (1 - v) * h; }, s, i;
    s = '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-labelledby="cpt-svg-title"><title id="cpt-svg-title">Summary ROC curve and summary point for each selection probability; the numbers are in the table above.</title>';
    s += '<rect x="' + L + '" y="' + T + '" width="' + w + '" height="' + h + '" fill="none" stroke="currentColor"/>';
    for (i = 0; i <= 5; i++) s += '<text x="' + X(i / 5) + '" y="' + (Y(0) + 17) + '" font-size="11" text-anchor="middle">' + (i / 5).toFixed(1) + '</text><text x="' + (L - 7) + '" y="' + (Y(i / 5) + 4) + '" font-size="11" text-anchor="end">' + (i / 5).toFixed(1) + "</text>";
    s += '<text x="' + X(0.5) + '" y="' + (H - 12) + '" font-size="12" text-anchor="middle">1 − specificity</text><text x="14" y="' + Y(0.5) + '" font-size="12" text-anchor="middle" transform="rotate(-90 14 ' + Y(0.5) + ')">Sensitivity</text>';
    rows.forEach(function (r, k) {
      var o = r.summary, dash = DASH[k % DASH.length] ? ' stroke-dasharray="' + DASH[k % DASH.length] + '"' : "", y = T + h - 18 * (rows.length - k) + 4;
      if (o.sauc != null) s += '<path fill="none" stroke="currentColor" stroke-width="' + (k ? 1.4 : 2.2) + '"' + dash + ' d="' + C.srocPoints(o.a, o.slope).map(function (p, j) { return (j ? "L" : "M") + X(p.fpr).toFixed(1) + " " + Y(p.sens).toFixed(1); }).join(" ") + '"/>';
      s += '<circle cx="' + X(1 - o.spec).toFixed(1) + '" cy="' + Y(o.sens).toFixed(1) + '" r="' + (k ? 3.5 : 5) + '" fill="currentColor"><title>p = ' + r.p + ": sensitivity " + f3(o.sens) + ", specificity " + f3(o.spec) + "</title></circle>";
      s += '<line x1="' + X(0.72) + '" x2="' + X(0.82) + '" y1="' + (y - 4) + '" y2="' + (y - 4) + '" stroke="currentColor" stroke-width="' + (k ? 1.4 : 2.2) + '"' + dash + '/><text x="' + X(0.84) + '" y="' + y + '" font-size="11">p = ' + r.p + "</text>";
    });
    return s + "</svg>";
  }
  function build() {
    var main = document.querySelector("main") || document.body, sec = document.createElement("section");
    sec.id = "copas-t-panel"; sec.setAttribute("aria-label", "Publication bias sensitivity analysis"); sec.setAttribute("data-alm-noautosave", "");
    sec.innerHTML = '<style>#cpt-table td{white-space:normal}#cpt-table caption{white-space:normal}</style><div class="panel"><h2>Publication bias: what if studies are missing?</h2>' +
      '<p class="hint">Shows how the summary accuracy would change if only a share p of all studies had been published, and studies with stronger results were more likely to be among them. Uses the studies and the model of the analysis above. The share p cannot be estimated from the data: you choose it.</p>' +
      '<div class="field"><label for="cpt-stat">Publication depends on the significance of</label><select id="cpt-stat"><option value="dor">Diagnostic odds ratio</option><option value="sens">Sensitivity</option><option value="spec">Specificity</option></select></div>' +
      '<div class="field"><label for="cpt-ps">Shares published (p), below 1</label><input type="text" id="cpt-ps" value="0.8, 0.6, 0.4, 0.2" autocomplete="off"></div>' +
      '<button type="button" id="cpt-run">Run sensitivity analysis</button> <button type="button" id="cpt-cancel" disabled>Cancel</button>' +
      '<p id="cpt-status" class="hint" role="status"></p><div id="cpt-result"></div>' +
      '<p class="hint" id="cpt-note">Selection function: probability of publication = Φ(γ0 + γ1 t), where t is the chosen logit (for the odds ratio, logit sensitivity plus logit specificity) divided by its standard error, and γ1 is between 0 and 2. A zero cell adds 0.5 to that study only for t; the likelihood uses the counts as they are. This is a what-if analysis: it does not test for publication bias and does not find the true p. If publication worked in another way, the adjusted numbers can be further from the truth than the unadjusted ones. In our simulations the adjustment removed most of the bias when the settings were right, but made the estimates more variable, and it added bias when no studies were missing. Method: Hu, Zhou, Zhou and Hattori, Statistics in Medicine 2026, <a href="https://doi.org/10.1002/sim.70465" rel="noopener">doi:10.1002/sim.70465</a>. Normal-model column: Zhou, Huang and Hattori, Statistics in Medicine 2023, <a href="https://doi.org/10.1002/sim.9643" rel="noopener">doi:10.1002/sim.9643</a>.</p></div>';
    main.appendChild(sec);
    var $ = function (id) { return sec.querySelector("#" + id); }, out = $("cpt-result"), status = $("cpt-status"), run = $("cpt-run"), cancel = $("cpt-cancel"), job = null, shown = false;
    function stop() { if (job) { job.worker.terminate(); clearTimeout(job.timer); job = null; } run.disabled = false; cancel.disabled = true; }
    function clear(message) { var active = shown || job; stop(); shown = false; window.__almDtaCopasT = null; out.textContent = ""; if (active || message === "") status.textContent = message; }
    function refuse(message) { stop(); shown = true; window.__almDtaCopasT = null; status.textContent = ""; out.innerHTML = '<p class="msg err" id="cpt-error">No result: ' + K.esc(message) + "</p>"; }
    function current() {
      var L = window.__almDtaGlmm;
      if (!L || !L.studies || !L.fit) throw new Error("run the analysis above first; this panel uses the same studies.");
      if (L.rawInput !== document.getElementById("f-data").value || L.opts.nAGQ !== +document.getElementById("f-nagq").value || L.opts.level !== +document.getElementById("f-level").value) throw new Error("the inputs changed. Run the analysis above again first.");
      return L;
    }
    function show(rows, j) {
      var pct = Math.round(j.level * 100) + "%", h = K.table("Summary accuracy if publication depends on the significance of the " + j.stat.label + " (" + pct + " intervals)",
        ["Share published, p", "Studies missing (about)", "Sensitivity", "Specificity", "Area under summary ROC curve", "Slope γ1", "Area, normal model"],
        rows.map(function (r) { return [r.p === 1 ? "1 (no adjustment)" : String(r.p), r.p === 1 ? "0" : String(r.unpublished), withCI(r.summary.sens, r.ci && r.ci.sens), withCI(r.summary.spec, r.ci && r.ci.spec), withCI(r.summary.sauc, r.ci && r.ci.sauc), r.p === 1 ? "none" : r.atUpper ? "2 (limit)" : K.fmt(r.g1, 3), f3(r.normalSauc)]; }), { id: "cpt-table" });
      var w = [], same = [];
      rows.forEach(function (r) {
        if (!r.converged) w.push("p = " + r.p + ": the optimiser did not settle; treat this row with caution.");
        if (r.p === 1) return;
        if (r.g1 === 0) w.push("p = " + r.p + ": the best fit has no link between results and publication (γ1 = 0), so the row equals the unadjusted one. This does not show that there is no publication bias.");
        if (r.atUpper) w.push("p = " + r.p + ": the selection slope is at its limit of 2; the intervals hold it there.");
        if (r.onBoundary) w.push("p = " + r.p + ": a between-study variance is 0 or the correlation is ±1, so no intervals are given.");
        var alt = (r.others || []).filter(function (k) { return k.sauc != null && (r.summary.sauc == null || Math.abs(k.sauc - r.summary.sauc) >= 0.005); })[0];
        if (alt && r.g1 !== 0 && alt.none) same.push(r.p + " (" + (Math.max(r.value - alt.value, 0) < 0.01 ? "less than 0.01" : (r.value - alt.value).toFixed(2)) + ")");
        else if (alt) w.push("p = " + r.p + ": the likelihood has another peak that fits almost as well (log-likelihood lower by " + (Math.max(r.value - alt.value, 0) < 0.01 ? "less than 0.01" : (r.value - alt.value).toFixed(2)) + "), with sensitivity " + f3(alt.sens) + ", specificity " + f3(alt.spec) + " and area " + f3(alt.sauc) + ".");
      });
      if (same.length) w.push("The unadjusted result fits almost as well as the adjusted one at p = " + same.join(", ") + ". In brackets: how much lower its log-likelihood is. The data say little about selection here.");
      if (w.length) h += '<div class="msg warn" id="cpt-warn"><ul>' + w.map(function (m) { return "<li>" + K.esc(m) + "</li>"; }).join("") + "</ul></div>";
      out.innerHTML = h + '<div class="tablewrap" id="cpt-plot" tabindex="0" role="region" aria-label="Summary ROC curves by selection probability">' + plot(rows) + "</div>"; shown = true;
    }
    run.addEventListener("click", function () {
      clear("");
      try {
        var L = current(), st = STAT[$("cpt-stat").value], ps = readPs($("cpt-ps").value), rows = [], j;
        C.check(L.studies);                                       // refusals come before the worker starts
        j = job = { worker: new Worker(workerURL), level: L.opts.level, stat: st, timer: null }; run.disabled = true; cancel.disabled = false;
        status.textContent = "Working (this can take from a few seconds to a minute)…";
        var partial = function (why) { stop(); if (rows.length) status.textContent = why + " Only the finished rows are shown."; else refuse(why); };
        j.timer = setTimeout(function () { if (job === j) partial("Stopped at the 3-minute limit."); }, LIMIT);
        j.worker.onerror = function (e) { e.preventDefault(); if (job === j) partial("The calculation failed."); };
        j.worker.onmessage = function (e) {
          if (job !== j) return;
          if (e.data.error) return partial(e.data.error);
          if (e.data.row) { rows.push(e.data.row); show(rows, j); status.textContent = "Finished " + rows.length + " of " + (ps.length + 1) + " rows…"; return; }
          stop(); status.textContent = "Results are up to date with the analysis above."; window.__almDtaCopasT = { rows: rows, c0: st.c0, c1: st.c1, studies: L.studies };
        };
        j.worker.postMessage({ studies: L.studies.map(function (s) { return { label: s.label, tp: s.tp, fn: s.fn, fp: s.fp, tn: s.tn }; }), ps: ps, c0: st.c0, c1: st.c1, nAGQ: L.opts.nAGQ, level: L.opts.level, base: L.fit });
      } catch (e) { refuse(e.message); }
    });
    cancel.addEventListener("click", function () { clear("Cancelled. No results are shown."); });
    ["input", "change"].forEach(function (ev) {
      sec.addEventListener(ev, function () { clear("The settings changed. Run the sensitivity analysis again."); });
      document.addEventListener(ev, function (e) { if (e.target && e.target.closest && e.target.closest("[aria-label=Inputs]")) clear("The inputs changed. Run the analysis above, then this one again."); });
    });
    document.addEventListener("dta-glmm-analysis", function () { clear("The analysis above was run again. Run the sensitivity analysis again."); });
  }
  if (document.readyState !== "loading") build(); else document.addEventListener("DOMContentLoaded", build);
})();
