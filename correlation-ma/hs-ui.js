/* correlation-ma/hs-ui.js — Hunter–Schmidt panel (<section id="alm-hs">). Numbers come from AlmCorrHS
 * (hs-core.js) on the rows the page itself accepted (window._almLastCorrMA().studies); reliabilities
 * are matched to those rows by label. The Fisher-z analysis above is untouched.
 */
(function () {
  "use strict";
  var H = window.AlmCorrHS;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  var _last = null;
  window._almCorrHS = function () { return _last; };
  function replaying() { return window.__almCorrValidationBusy && window.__almCorrValidationBusy(); }

  function accepted() {
    if (replaying()) return null;
    var last = window._almLastCorrMA && window._almLastCorrMA();
    return last ? last.studies.map(function (s) { return { label: s.label, r: s.r, n: s.n }; }) : null;
  }

  function render() {
    if (replaying()) return;
    var host = $("alm-hs-out"), note = $("alm-hs-notice"); if (!host) return;
    var studies = accepted();
    if (!studies) { _last = null; host.innerHTML = "<p role='status'>Enter at least 2 studies (label, r, n) to see the Hunter–Schmidt analysis.</p>"; note.hidden = true; return; }
    var rel = H.parseReliabilities($("alm-hs-rel").value), msgs = [];
    rel.rejected.forEach(function (x) { msgs.push("Reliability line " + x.line + " (" + x.text + "): " + x.reason + "."); });
    var labels = Object.create(null), dup = [];
    studies.forEach(function (s) { if (labels[s.label]) dup.push(s.label); labels[s.label] = true; });
    var given = Object.keys(rel.map).length;
    if (given) {
      Object.keys(rel.map).forEach(function (l) { if (!labels[l]) msgs.push("Reliability line for “" + l + "” matches no accepted study."); });
      if (dup.length) msgs.push("Study labels must be unique to match reliabilities; repeated: " + dup.join(", ") + ". Only the bare-bones analysis is shown.");
      else studies.forEach(function (s) { var m = rel.map[s.label]; if (m) { s.rxx = m.rxx; s.ryy = m.ryy; } });
    }
    var o = H.analyse(studies);
    if (given && !dup.length && o.missing.length) msgs.push("No reliabilities for " + o.missing.length + " stud" + (o.missing.length === 1 ? "y" : "ies") + " (" + o.missing.slice(0, 10).join(", ") + (o.missing.length > 10 ? ", …" : "") + "). Every study needs rxx and ryy for the correction; use 1 for a measure not corrected.");
    if (o.corrected && o.corrected.n_beyond_1) msgs.push(o.corrected.n_beyond_1 + " individually corrected correlation" + (o.corrected.n_beyond_1 === 1 ? " is" : "s are") + " beyond ±1. This can happen through sampling error, but check those reliabilities.");
    note.hidden = !msgs.length;
    note.innerHTML = msgs.length ? "<ul>" + msgs.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>" : "";
    _last = { _schema: "corr-ma-hunter-schmidt-v1", settings: "psychmeta ma_r defaults: bias-corrected r, sample-size weights, sampling error from mean r, t-based 95% CI and 80% CR", studies: studies, result: o };
    var bb = o.barebones, c = o.corrected;
    var row = function (name, mean, sdObs, sdRes, pct, ci0, ci1, cr0, cr1, cls) {
      return "<tr" + (cls ? " class='" + cls + "'" : "") + "><th scope='row'>" + name + "</th><td>" + bb.k + "</td><td>" + bb.N + "</td><td>" + fmt(mean) + "</td><td>" + fmt(sdObs) + "</td><td>" + fmt(sdRes) +
        "</td><td>" + (pct == null ? "—" : fmt(pct, 1) + "%") + "</td><td>[" + fmt(ci0) + ", " + fmt(ci1) + "]</td><td>[" + fmt(cr0) + ", " + fmt(cr1) + "]</td></tr>";
    };
    host.innerHTML = "<table class='plus-table' id='alm-hs-table'><caption>Hunter–Schmidt meta-analysis (psychmeta ma_r defaults). SD res = residual SD after removing sampling error (bare-bones) or SD of true correlations ρ (corrected).</caption>" +
      "<thead><tr><th scope='col'>Analysis</th><th scope='col'>k</th><th scope='col'>N</th><th scope='col'>Mean</th><th scope='col'>SD observed</th><th scope='col'>SD res / SD ρ</th><th scope='col'>% variance from sampling error</th><th scope='col'>95% CI</th><th scope='col'>80% CR</th></tr></thead><tbody>" +
      row("Bare-bones r̄", bb.mean_r, bb.sd_r, bb.sd_res, bb.pct_var_e, bb.ci_lo, bb.ci_hi, bb.cr_lo, bb.cr_hi) +
      (c ? row("Corrected ρ̄ (measurement error)", c.mean_rho, c.sd_r_c, c.sd_rho, c.pct_var_e, c.ci_lo, c.ci_hi, c.cr_lo, c.cr_hi, "plus-current") : "") +
      "</tbody></table>" +
      "<p id='alm-hs-summary'>" + esc(summary(o)) + "</p>";
  }
  function summary(o) {
    var bb = o.barebones, c = o.corrected;
    var s = "Across k = " + bb.k + " studies (N = " + bb.N + "), the sample-size-weighted mean correlation was r̄ = " + fmt(bb.mean_r) + " (95% CI " + fmt(bb.ci_lo) + " to " + fmt(bb.ci_hi) + ")";
    s += bb.pct_var_e == null ? "." : "; sampling error accounts for " + fmt(Math.min(bb.pct_var_e, 100), 1) + "% of the observed variance" + (bb.pct_var_e > 100 ? " (all of it: the observed variance is smaller than expected from sampling error alone)" : "") + ".";
    if (c) s += " Corrected for measurement error in both variables, the mean true-score correlation was ρ̄ = " + fmt(c.mean_rho) + " (95% CI " + fmt(c.ci_lo) + " to " + fmt(c.ci_hi) + "; 80% credibility interval " + fmt(c.cr_lo) + " to " + fmt(c.cr_hi) + ", SD ρ = " + fmt(c.sd_rho) + ").";
    else s += " Enter reliabilities (rxx, ryy) for every study to correct for measurement error.";
    return s;
  }

  function download(name, text) {
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" }), url = URL.createObjectURL(blob);
    var a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 0);
  }

  function mount() {
    var sec = $("alm-hs"); if (!sec || !H) return;
    sec.innerHTML = "<h2>Hunter–Schmidt (psychometric) meta-analysis</h2>" +
      "<p class='note'>Bare-bones pooling of r weighted by sample size, and correction for unreliability of both measures (Hunter &amp; Schmidt 2015), reproducing the R package psychmeta (ma_r, individual correction). Uses the studies accepted above.</p>" +
      "<label>Reliabilities, one row per study: <code>label, rxx, ryy</code> (labels as in the data box; 1 = not corrected)" +
      "<textarea id='alm-hs-rel' spellcheck='false' aria-label='Reliabilities' style='min-height:6rem'></textarea></label>" +
      "<p><button type='button' id='alm-hs-fill'>List study labels</button> " +
      "<label class='plus-inline'>Same for all: rxx <input id='alm-hs-rxx' type='number' min='0.01' max='1' step='0.01' style='width:5rem'></label> " +
      "<label class='plus-inline'>ryy <input id='alm-hs-ryy' type='number' min='0.01' max='1' step='0.01' style='width:5rem'></label> " +
      "<button type='button' id='alm-hs-same'>Apply to all studies</button></p>" +
      "<div id='alm-hs-notice' class='note' role='status' hidden></div><div id='alm-hs-out'></div>" +
      "<p><button type='button' id='alm-hs-r'>Download R script (psychmeta)</button> <span id='alm-hs-rmsg' role='status'></span></p><div id='alm-hs-export'></div>";
    $("alm-hs-rel").addEventListener("input", render);
    $("alm-hs-fill").addEventListener("click", function () {
      var st = accepted(); if (!st) return;
      var rel = H.parseReliabilities($("alm-hs-rel").value).map;
      $("alm-hs-rel").value = "# label, rxx, ryy\n" + st.map(function (s) { var m = rel[s.label]; return s.label + ", " + (m ? m.rxx : "") + ", " + (m ? m.ryy : ""); }).join("\n");
      render();
    });
    $("alm-hs-same").addEventListener("click", function () {
      var st = accepted(), a = $("alm-hs-rxx").value.trim(), b = $("alm-hs-ryy").value.trim(); if (!st) return;
      $("alm-hs-rel").value = "# label, rxx, ryy\n" + st.map(function (s) { return s.label + ", " + a + ", " + b; }).join("\n");
      render();
    });
    $("alm-hs-r").addEventListener("click", function () {
      if (!_last) { $("alm-hs-rmsg").textContent = "Not exported: enter at least 2 studies first."; return; }
      var corr = !!_last.result.corrected;
      download("correlation-ma-hunter-schmidt.R", H.rScript(_last.studies.map(function (s) { return corr ? s : { label: s.label, r: s.r, n: s.n }; })));
      $("alm-hs-rmsg").textContent = "R script downloaded (" + (corr ? "individual correction" : "bare-bones") + ").";
    });
    $("f-data").addEventListener("input", function () { setTimeout(render, 0); });
    if (window.alm && window.alm.resultsExport) {
      window.alm.resultsExport({
        target: "#alm-hs-export", basename: "correlation-ma-hunter-schmidt",
        getResults: function () { return _last || {}; },
        methods: function () {
          if (!_last) return "No Hunter–Schmidt results. Enter at least 2 studies (label, r, n).";
          return "Correlations were meta-analysed by the Hunter–Schmidt method as implemented in psychmeta's ma_r: each r was corrected for small-sample bias and weighted by sample size; sampling-error variance used the mean r; confidence (95%) and credibility (80%) intervals used t on k − 1 degrees of freedom." +
            (_last.result.corrected ? " Each correlation was individually corrected for measurement error in both variables, ρ = r / √(rxx·ryy), with weights n·rxx·ryy." : "");
        }
      });
    }
    render();
  }
  window.AlmCorrHSUI = { refresh: render };
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
