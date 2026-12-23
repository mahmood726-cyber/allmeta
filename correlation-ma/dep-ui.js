/* correlation-ma/dep-ui.js — dependent samples panel (<section id="alm-dep">). Several correlations from
 * one study are pooled with the three-level model (AlmCorrDep, dep-core.js; metafor rma.mv with
 * random = ~ 1 | study/es). Studies are named either by repeated labels or by a "label, study" list.
 */
(function () {
  "use strict";
  var D = window.AlmCorrDep;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  function fp(p) { return !(typeof p === "number" && isFinite(p)) ? "—" : p < 0.001 ? "p < 0.001" : "p = " + p.toFixed(3); }
  function list(msgs) { return msgs.length ? "<ul>" + msgs.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>" : ""; }
  var _last = null;
  window._almCorrDep = function () { return _last; };

  function accepted() {
    var last = window._almLastCorrMA && window._almLastCorrMA();
    return last ? last.studies.map(function (s) { return { label: s.label, r: s.r, n: s.n }; }) : null;
  }

  function render() {
    var host = $("alm-dep-out"), note = $("alm-dep-notice"); if (!host) return;
    _last = null;
    if ($("alm-dep-rmsg")) $("alm-dep-rmsg").textContent = "";   // an export message is about the fit it was pressed on
    var studies = accepted(), msgs = [], used;
    if (!studies) { host.innerHTML = "<p role='status'>Enter at least 2 studies (label, r, n) first.</p>"; note.hidden = true; return; }
    var same = $("alm-dep-same").checked;
    $("alm-dep-idbox").hidden = same;
    if (same) used = studies.map(function (s) { s.study = s.label; return s; });
    else {
      var pm = D.parseStudyIds($("alm-dep-ids").value);
      pm.rejected.forEach(function (x) { msgs.push("Study line " + x.line + " (" + x.text + "): " + x.reason + "."); });
      if (!Object.keys(pm.map).length) { note.hidden = !msgs.length; note.innerHTML = list(msgs); host.innerHTML = "<p role='status'>Say which study each correlation comes from (press List correlation labels to start), or tick the box above if repeated labels already mark the study.</p>"; return; }
      var labels = Object.create(null), dup = [];
      studies.forEach(function (s) { if (labels[s.label]) dup.push(s.label); labels[s.label] = true; });
      if (dup.length) { msgs.push("Correlation labels must be unique to match the study list; repeated: " + dup.join(", ") + ". If repeated labels mean the same study, tick the box above."); note.hidden = false; note.innerHTML = list(msgs); host.innerHTML = ""; return; }
      Object.keys(pm.map).forEach(function (l) { if (!labels[l]) msgs.push("Study line for “" + l + "” matches no accepted correlation."); });
      used = studies.filter(function (s) { return Object.prototype.hasOwnProperty.call(pm.map, s.label); }).map(function (s) { s.study = pm.map[s.label]; return s; });
      var left = studies.length - used.length;
      if (left) msgs.push(left + " correlation" + (left === 1 ? " has" : "s have") + " no study and " + (left === 1 ? "is" : "are") + " left out of this analysis.");
    }
    var test = $("alm-dep-test").value, o;
    try { o = D.analyse(used, { test: test }); }
    catch (e) { o = { refused: true, reason: "Model could not be fitted: " + e.message }; }
    note.hidden = !msgs.length; note.innerHTML = list(msgs);
    if (o.refused) { host.innerHTML = "<p role='status' class='plus-refusal'>" + esc(o.reason) + "</p>"; return; }
    _last = { _schema: "corr-ma-dependent-v1", studies: used, result: o };
    var ci = test === "t" ? "t(" + o.df + ")" : "z";
    var html = "<p id='alm-dep-head' class='stat'>k = " + o.k + " correlations from " + o.clusters + " studies · pooled r = " + fmt(o.r) + " [" + fmt(o.r_lo) + ", " + fmt(o.r_hi) + "] · 95% PI [" + fmt(o.r_pi_lo) + ", " + fmt(o.r_pi_hi) + "]</p>" +
      "<p id='alm-dep-test-line'>Pooled z = " + fmt(o.mu, 4) + " (SE " + fmt(o.se, 4) + "), " + (test === "t" ? "t" : "z") + " = " + fmt(o.stat, 2) + ", " + fp(o.p) + " (" + ci + "). Heterogeneity: QE = " + fmt(o.QE, 2) + " (df = " + o.QEdf + "), " + fp(o.QEp) + ".</p>" +
      "<table class='plus-table' id='alm-dep-table'><caption>Variance components (Fisher z scale), REML, as metafor <code>rma.mv(yi, vi, random = ~ 1 | study/es)</code></caption>" +
      "<thead><tr><th scope='col'>Level</th><th scope='col'>σ²</th><th scope='col'>Share of total variance (I²)</th></tr></thead><tbody>" +
      "<tr><th scope='row'>Between studies</th><td>" + fmt(o.sigma2[0], 4) + "</td><td>" + fmt(o.I2[0], 1) + "%</td></tr>" +
      "<tr><th scope='row'>Between correlations within a study</th><td>" + fmt(o.sigma2[1], 4) + "</td><td>" + fmt(o.I2[1], 1) + "%</td></tr>" +
      "<tr><th scope='row'>Sampling error</th><td>" + fmt(o.typical_v, 4) + " (typical)</td><td>" + fmt(100 - o.I2[0] - o.I2[1], 1) + "%</td></tr></tbody></table>" +
      "<p id='alm-dep-naive' class='note'>Treating all " + o.k + " correlations as independent studies would give r = " + fmt(o.naive.r) + " [" + fmt(o.naive.r_lo) + ", " + fmt(o.naive.r_hi) + "]" +
      (o.naive.se < o.se ? ", a confidence interval narrower than the three-level one under the independent sampling-error assumption." : ".") + "</p>";
    host.innerHTML = html;
  }
  function download(name, text) {
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" }), url = URL.createObjectURL(blob);
    var a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 0);
  }

  function mount() {
    var sec = $("alm-dep"); if (!sec || !D) return;
    sec.innerHTML = "<h2>Dependent correlations (several from one study)</h2>" +
      "<p class='note'>This panel supports correlations nested within studies only with independent sampling errors (for example, disjoint participant samples). Correlations from the same participants are not supported: sampling covariances are not modelled, and study random effects do not replace them. This fits the three-level model of metafor <code>rma.mv(yi, vi, random = ~ 1 | study/es)</code> on the Fisher z scale with REML.</p>" +
      "<p><label class='plus-inline'><input type='checkbox' id='alm-dep-same'> Rows with the same label come from the same study</label> " +
      "<label class='plus-inline'>Test and intervals <select id='alm-dep-test' aria-label='Test for the dependent-samples model'><option value='z' selected>z (metafor default)</option><option value='t'>t (df = k − 1)</option></select></label></p>" +
      "<div id='alm-dep-idbox'><label>Study of each correlation, one row per correlation: <code>label, study</code>" +
      "<textarea id='alm-dep-ids' spellcheck='false' aria-label='Study of each correlation' style='min-height:6rem'></textarea></label>" +
      "<p><button type='button' id='alm-dep-fill'>List correlation labels</button></p></div>" +
      "<div id='alm-dep-notice' class='note' role='status' hidden></div><div id='alm-dep-out'></div>" +
      "<p><button type='button' id='alm-dep-r'>Download R script (metafor rma.mv)</button> <span id='alm-dep-rmsg' role='status'></span></p><div id='alm-dep-export'></div>";
    $("alm-dep-ids").addEventListener("input", render);
    $("alm-dep-same").addEventListener("change", render);
    $("alm-dep-test").addEventListener("change", render);
    $("alm-dep-fill").addEventListener("click", function () {
      var st = accepted(); if (!st) return;
      var pm = D.parseStudyIds($("alm-dep-ids").value);
      $("alm-dep-ids").value = "# label, study\n" + st.map(function (s) { return s.label + ", " + (pm.map[s.label] || ""); }).join("\n");
      render();
    });
    $("alm-dep-r").addEventListener("click", function () {
      if (!_last) { $("alm-dep-rmsg").textContent = "Not exported: fit the model first."; return; }
      download("correlation-ma-dependent.R", D.rScript(_last.studies, _last.result));
      $("alm-dep-rmsg").textContent = "R script downloaded.";
    });
    $("f-data").addEventListener("input", function () { setTimeout(render, 0); });
    if (window.alm && window.alm.resultsExport) {
      window.alm.resultsExport({
        target: "#alm-dep-export", basename: "correlation-ma-dependent",
        getResults: function () { return _last || {}; },
        methods: function () {
          if (!_last) return "No dependent-samples results.";
          var o = _last.result;
          return "The model assumes independent sampling errors (diagonal sampling covariance). Correlations from the same participants are not supported; study random effects do not model sampling covariance. Correlations were transformed to Fisher's z (sampling variance 1/(n − 3)). Because " + o.clusters + " studies contributed " + o.k + " correlations, a three-level random-effects model (correlations nested in studies) was fitted by REML (metafor rma.mv, random = ~ 1 | study/es) with " +
            (o.test === "t" ? "t-based (df = k − 1)" : "Wald z") + " tests and intervals; the variance was split between and within studies (multilevel I², Cheung 2014), and estimates were back-transformed to r.";
        }
      });
    }
    render();
  }
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
