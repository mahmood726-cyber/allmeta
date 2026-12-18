/* correlation-ma/mod-ui.js — moderator panel (<section id="alm-mod">). Numbers come from AlmCorrMod
 * (mod-core.js) on the rows the page accepted, matched to moderator values by label, with the
 * estimator chosen above and the CI method chosen in the sensitivity panel.
 */
(function () {
  "use strict";
  var M = window.AlmCorrMod;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  function fp(p) { return !(typeof p === "number" && isFinite(p)) ? "—" : p < 0.001 ? "< 0.001" : p.toFixed(3); }
  function pTxt(p) { var t = fp(p); return t.charAt(0) === "<" ? "p " + t : "p = " + t; }
  var TEST_NAMES = { z: "Wald z", knha: "HKSJ", adhoc: "HKSJ (ad-hoc floor)" };
  var _last = null;
  window._almCorrMod = function () { return _last; };

  function accepted() {
    var last = window._almLastCorrMA && window._almLastCorrMA();
    return last ? last.studies.map(function (s) { return { label: s.label, r: s.r, n: s.n }; }) : null;
  }
  function currentTest() { var r = document.querySelector("input[name='alm-plus-test']:checked"); return r ? r.value : "z"; }

  function render() {
    var host = $("alm-mod-out"), note = $("alm-mod-notice"); if (!host) return;
    var studies = accepted(), text = $("alm-mod-vals").value;
    _last = null;
    if ($("alm-mod-rmsg")) $("alm-mod-rmsg").textContent = "";   // an export message is about the fit it was pressed on
    if (!studies) { host.innerHTML = "<p role='status'>Enter at least 2 studies (label, r, n) first.</p>"; note.hidden = true; return; }
    var pm = M.parseModerator(text), msgs = [];
    pm.rejected.forEach(function (x) { msgs.push("Moderator line " + x.line + " (" + x.text + "): " + x.reason + "."); });
    if (!Object.keys(pm.map).length) { note.hidden = !msgs.length; note.innerHTML = list(msgs); host.innerHTML = "<p role='status'>Enter a moderator value for each study (press List study labels to start).</p>"; return; }
    var labels = Object.create(null), dup = [];
    studies.forEach(function (s) { if (labels[s.label]) dup.push(s.label); labels[s.label] = true; });
    if (dup.length) { msgs.push("Study labels must be unique to match moderator values; repeated: " + dup.join(", ") + "."); note.hidden = false; note.innerHTML = list(msgs); host.innerHTML = ""; return; }
    Object.keys(pm.map).forEach(function (l) { if (!labels[l]) msgs.push("Moderator line for “" + l + "” matches no accepted study."); });
    var used = studies.filter(function (s) { return Object.prototype.hasOwnProperty.call(pm.map, s.label); }).map(function (s) { s.value = pm.map[s.label]; return s; });
    var left = studies.length - used.length;
    if (left) msgs.push(left + " stud" + (left === 1 ? "y has" : "ies have") + " no moderator value and " + (left === 1 ? "is" : "are") + " left out of this analysis (the pooled result above still uses all " + studies.length + ").");
    var method = $("f-method").value, test = currentTest();
    var o = M.analyse(used, { method: method, test: test, categorical: $("alm-mod-cat").checked });
    note.hidden = !msgs.length; note.innerHTML = list(msgs);
    if (o.refused) { host.innerHTML = "<p role='status' class='plus-refusal'>" + esc(o.reason) + "</p>"; return; }
    var name = pm.name || "moderator";
    _last = { _schema: "corr-ma-moderator-v1", moderator: name, studies: used, result: o };
    var g = o.reg, df = g.QMdf[1] == null ? "df = " + g.QMdf[0] : "df = " + g.QMdf[0] + ", " + g.QMdf[1];
    var testLine = (test === "z" ? "QM = " : "F = ") + fmt(g.QM, 2) + " (" + df + "), " + pTxt(g.QMp);
    var html = "<p id='alm-mod-test'><strong>Test of the moderator (" + esc(name) + "): " + testLine + ".</strong> " +
      "Residual heterogeneity: QE = " + fmt(g.QE, 2) + " (df = " + g.QEdf + "), " + pTxt(g.QEp) +
      (method === "FE" ? "" : "; τ²(z) = " + fmt(g.tau2, 4) + ", I² = " + fmt(g.I2, 1) + "%" + (g.R2 == null ? "" : ", R² = " + fmt(g.R2, 1) + "%")) + ".</p>";
    html += "<table class='plus-table' id='alm-mod-coef'><caption>" + (o.type === "numeric" ? "Meta-regression of Fisher z on " + esc(name) : "Mixed-effects model with " + esc(name) + " as categories (reference: " + esc(o.levels[0]) + ")") +
      " — " + esc(method) + ", " + esc(TEST_NAMES[test]) + ", k = " + o.k + ". Coefficients are on the Fisher z scale.</caption>" +
      "<thead><tr><th scope='col'>Term</th><th scope='col'>Estimate (z)</th><th scope='col'>SE</th><th scope='col'>95% CI</th><th scope='col'>p</th></tr></thead><tbody>" +
      g.coef.map(function (c) { return "<tr><th scope='row'>" + esc(c.name === "intrcpt" ? "intercept" : c.name === "x" ? name : c.name) + "</th><td>" + fmt(c.estimate, 4) + "</td><td>" + fmt(c.se, 4) + "</td><td>[" + fmt(c.ci_lb, 4) + ", " + fmt(c.ci_ub, 4) + "]</td><td>" + fp(c.p) + "</td></tr>"; }).join("") +
      "</tbody></table>";
    if (o.subgroups) {
      html += "<table class='plus-table' id='alm-mod-sub'><caption>Each subgroup pooled on its own (" + esc(method) + ", " + esc(TEST_NAMES[test]) + "; separate τ²), back-transformed to r.</caption>" +
        "<thead><tr><th scope='col'>" + esc(name) + "</th><th scope='col'>k</th><th scope='col'>Pooled r [95% CI]</th><th scope='col'>τ² (z)</th></tr></thead><tbody>" +
        o.subgroups.map(function (s) { return "<tr><th scope='row'>" + esc(s.level) + "</th><td>" + s.k + "</td><td>" + fmt(s.r) + " [" + fmt(s.r_lo) + ", " + fmt(s.r_hi) + "]" + (s.single ? " (one study)" : "") + "</td><td>" + (s.tau2 == null ? "—" : fmt(s.tau2, 4)) + "</td></tr>"; }).join("") +
        "</tbody></table>";
    }
    host.innerHTML = html;
  }
  function list(msgs) { return msgs.length ? "<ul>" + msgs.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>" : ""; }
  function download(name, text) {
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" }), url = URL.createObjectURL(blob);
    var a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 0);
  }

  function mount() {
    var sec = $("alm-mod"); if (!sec || !M) return;
    sec.innerHTML = "<h2>Moderator analysis</h2>" +
      "<p class='note'>Meta-regression (numeric moderator) or subgroups (categories) on the Fisher z scale, as metafor <code>rma(yi, vi, mods = ~ moderator)</code>, with the estimator chosen above and the CI method chosen in the sensitivity panel.</p>" +
      "<label>Moderator, one row per study: <code>label, value</code> (a first line <code># label, name</code> names it)" +
      "<textarea id='alm-mod-vals' spellcheck='false' aria-label='Moderator values' style='min-height:6rem'></textarea></label>" +
      "<p><button type='button' id='alm-mod-fill'>List study labels</button> <label class='plus-inline'><input type='checkbox' id='alm-mod-cat'> Treat numbers as categories (codes such as 1 = lab, 2 = field)</label></p>" +
      "<div id='alm-mod-notice' class='note' role='status' hidden></div><div id='alm-mod-out'></div>" +
      "<p><button type='button' id='alm-mod-r'>Download R script (metafor)</button> <span id='alm-mod-rmsg' role='status'></span></p><div id='alm-mod-export'></div>";
    $("alm-mod-vals").addEventListener("input", render);
    $("alm-mod-cat").addEventListener("change", render);
    $("alm-mod-fill").addEventListener("click", function () {
      var st = accepted(); if (!st) return;
      var pm = M.parseModerator($("alm-mod-vals").value);
      $("alm-mod-vals").value = "# label, " + (pm.name || "moderator") + "\n" + st.map(function (s) { return s.label + ", " + (pm.map[s.label] || ""); }).join("\n");
      render();
    });
    $("alm-mod-r").addEventListener("click", function () {
      if (!_last) { $("alm-mod-rmsg").textContent = "Not exported: fit a moderator first."; return; }
      download("correlation-ma-moderator.R", M.rScript(_last.studies, _last.result));
      $("alm-mod-rmsg").textContent = "R script downloaded (" + _last.result.method + ", " + TEST_NAMES[_last.result.test] + ").";
    });
    $("f-data").addEventListener("input", function () { setTimeout(render, 0); });
    $("f-method").addEventListener("change", function () { setTimeout(render, 0); });
    document.addEventListener("change", function (e) { if (e.target && e.target.name === "alm-plus-test") setTimeout(render, 0); });
    if (window.alm && window.alm.resultsExport) {
      window.alm.resultsExport({
        target: "#alm-mod-export", basename: "correlation-ma-moderator",
        getResults: function () { return _last || {}; },
        methods: function () {
          if (!_last) return "No moderator results.";
          var o = _last.result;
          return "Correlations were transformed to Fisher's z (sampling variance 1/(n − 3)). " + (o.type === "numeric" ? "A mixed-effects meta-regression on " + _last.moderator : "A mixed-effects model with " + _last.moderator + " as a categorical moderator") +
            " was fitted with the " + o.method + " estimator of τ² and " + TEST_NAMES[o.test] + " inference (metafor rma, mods = ~ moderator); " + (o.type === "numeric" ? "" : "each subgroup was also pooled on its own with a separate τ², and estimates were back-transformed to r. ") + "Studies without a moderator value were left out of this analysis.";
        }
      });
    }
    render();
  }
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
