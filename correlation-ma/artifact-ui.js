/* correlation-ma/artifact-ui.js — panel "Range restriction and measurement error" (<section id="alm-artifact">).
 * Numbers come from AlmArtifact (artifact-core.js). The panel has its own data box and does not touch the
 * Fisher-z analysis of the page. The section is created here and placed before the page footer.
 */
(function () {
  "use strict";
  if (typeof document === "undefined" || typeof document.createElement !== "function") return;
  var A = window.AlmArtifact;
  if (!A) return;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  function cell(key, x, d) { return "<td data-key='" + key + "' data-value='" + (typeof x === "number" && isFinite(x) ? x : "") + "'>" + fmt(x, d) + "</td>"; }
  var last = null;
  window._almArtifact = function () { return last; };

  var CLABEL = {
    rxy: "Observed", rxp: "Y free of measurement error", rty: "X free of measurement error", rtp: "Both free of measurement error",
    rxyi: "Observed (restricted group)", rxpi: "Restricted group, Y free of measurement error", rtyi: "Restricted group, X free of measurement error",
    rtpi: "Restricted group, both free of measurement error", rxya: "Unrestricted group, both as measured",
    rxpa: "Unrestricted group, Y free of measurement error", rtya: "Unrestricted group, X free of measurement error",
    rtpa: "Unrestricted group, both free of measurement error"
  };
  var EX_LABEL = { meas: "Measurement error only (psychmeta data_r_meas, first 12 studies)", uvdrr: "Direct range restriction in X (data_r_uvdrr, first 12 studies)",
    uvirr: "Indirect range restriction in X (data_r_uvirr)", bvdrr: "Direct range restriction in X and Y (data_r_bvdrr, first 8 studies with r ≠ 0)",
    bvirr: "Indirect range restriction in X and Y (data_r_bvirr, first 12 studies)", gonzalez: "Intelligence and citizenship behaviour (Gonzalez-Mulé et al. 2014, 43 studies)" };

  function opt(v, t, sel) { return "<option value='" + v + "'" + (sel ? " selected" : "") + ">" + t + "</option>"; }
  function html() {
    var ex = Object.keys(A.EXAMPLES).map(function (k) { return opt(k, esc(EX_LABEL[k] || k)); }).join("");
    var wt = [["sample_size", "Sample size (Hunter–Schmidt; psychmeta default)"], ["inv_var_mean", "Inverse variance at the mean r (n − 1)"], ["inv_var_sample", "Inverse variance at each study's r"],
      ["REML", "Random effects, REML"], ["DL", "Random effects, DerSimonian–Laird"], ["PM", "Random effects, Paule–Mandel"], ["ML", "Random effects, ML"],
      ["HE", "Random effects, Hedges"], ["HS", "Random effects, Hunter–Schmidt"], ["SJ", "Random effects, Sidik–Jonkman"], ["EB", "Random effects, empirical Bayes"]]
      .map(function (w) { return opt(w[0], w[1]); }).join("");
    var rel = opt("alpha", "Internal consistency (alpha, omega, split-half)") + opt("retest", "Retest, parallel or alternate forms");
    return "" +
      "<h2 id='art-title'>Range restriction and measurement error (Hunter–Schmidt corrections)</h2>" +
      "<p class='note' id='art-intro'>Correlations are weakened when the measures are unreliable and when the studied group is more alike than the group of interest (for example job holders instead of applicants). This panel corrects every study for both, then pools the corrected correlations as <code>psychmeta::ma_r_ic()</code> does. It has its own data box and leaves the analysis above unchanged.</p>" +
      "<label for='art-example'>Example data<select id='art-example'>" + ex + "</select></label>" +
      "<label for='art-data' style='margin-top:.5rem'>Studies: a heading line that names the columns, then one line per study</label>" +
      "<textarea id='art-data' spellcheck='false' aria-describedby='art-data-hint'></textarea>" +
      "<p class='note' id='art-data-hint'>Columns: <code>label, r, n</code>, and where known <code>rxx, ryy</code> (reliabilities of X and Y), <code>ux, uy</code> (u ratio = SD in the studied group ÷ SD in the group of interest), <code>kx, ky</code> (number of items; used only for indirect restriction in both variables; at least 2; item counts apply to alpha only, omega is treated as alpha). Leave out a column that is not known for every study.</p>" +
      "<fieldset><legend>Corrections</legend>" +
      "<label><input type='checkbox' id='art-crxx' checked> Measurement error in X (needs rxx)</label>" +
      "<label><input type='checkbox' id='art-cryy' checked> Measurement error in Y (needs ryy)</label>" +
      "<label for='art-rrx'>Range restriction in X (needs ux)<select id='art-rrx'>" + opt("none", "Not corrected") + opt("direct", "Direct: people were selected on X itself") + opt("indirect", "Indirect: selected on something related to X", true) + "</select></label>" +
      "<label for='art-rry'>Range restriction in Y (needs uy)<select id='art-rry'>" + opt("none", "Not corrected") + opt("direct", "Direct: people were selected on Y itself") + opt("indirect", "Indirect: selected on something related to Y", true) + "</select></label>" +
      "</fieldset>" +
      "<details id='art-where'><summary>Where the reliabilities and u ratios come from</summary>" +
      "<label for='art-rxxres'>rxx was measured in<select id='art-rxxres'>" + opt("1", "the studied (restricted) group") + opt("0", "the group of interest (unrestricted)") + "</select></label>" +
      "<label for='art-ryyres'>ryy was measured in<select id='art-ryyres'>" + opt("1", "the studied (restricted) group") + opt("0", "the group of interest (unrestricted)") + "</select></label>" +
      "<label for='art-uxobs'>ux is a ratio of<select id='art-uxobs'>" + opt("1", "observed-score SDs") + opt("0", "true-score SDs") + "</select></label>" +
      "<label for='art-uyobs'>uy is a ratio of<select id='art-uyobs'>" + opt("1", "observed-score SDs") + opt("0", "true-score SDs") + "</select></label>" +
      "<label for='art-rxxtype'>Kind of reliability, X<select id='art-rxxtype'>" + rel + "</select></label>" +
      "<label for='art-ryytype'>Kind of reliability, Y<select id='art-ryytype'>" + rel + "</select></label>" +
      "<label for='art-sxz'>Sign of the relation between X and the selection variable<select id='art-sxz'>" + opt("1", "positive") + opt("-1", "negative") + "</select></label>" +
      "<label for='art-syz'>Sign of the relation between Y and the selection variable<select id='art-syz'>" + opt("1", "positive") + opt("-1", "negative") + "</select></label>" +
      "<p class='note'>The two signs matter only when both variables are corrected and at least one indirectly (Case V).</p></details>" +
      "<details id='art-more'><summary>Weights and intervals</summary>" +
      "<label for='art-wt'>Weights<select id='art-wt'>" + wt + "</select></label>" +
      "<label for='art-err'>Sampling error variance from<select id='art-err'>" + opt("mean", "the mean correlation (default)") + opt("sample", "each study's own correlation") + "</select></label>" +
      "<label><input type='checkbox' id='art-bias' checked> Correct r for small-sample bias</label>" +
      "<label><input type='checkbox' id='art-unb' checked> Unbiased variance (k ÷ (k − 1))</label>" +
      "<label for='art-conf'>Confidence level<input type='text' id='art-conf' value='0.95' inputmode='decimal' autocomplete='off'></label>" +
      "<label for='art-cred'>Credibility level<input type='text' id='art-cred' value='0.80' inputmode='decimal' autocomplete='off'></label>" +
      "<label for='art-cmeth'>Intervals from<select id='art-cmeth'>" + opt("t", "the t distribution, k − 1 degrees of freedom (default)") + opt("norm", "the normal distribution") + "</select></label>" +
      "<label><input type='checkbox' id='art-hs'> Hunter and Schmidt (2004) conventions: sample-size weights, normal intervals, variance divided by k</label>" +
      "<label for='art-asr'>Numbers<select id='art-asr'>" + opt("0", "Formulas as documented (default)") + opt("1", "Exactly as psychmeta 2.7.0 prints them, except iterative weights (ML, REML, PM, EB)") + "</select></label>" +
      "</details>" +
      "<div id='art-tools'><button type='button' id='art-run'>Correct and pool</button> <button type='button' id='art-csv' disabled>Download CSV</button></div>" +
      "<p id='art-status' role='status' aria-live='polite' class='note'>Not calculated.</p>" +
      "<div id='art-notice' class='note' hidden></div>" +
      "<div id='art-out' hidden>" +
      "<div id='art-tablewrap'></div><p id='art-summary'></p><div id='art-notes' class='note'></div>" +
      "<h3 id='art-h-studies'>Study by study</h3><div id='art-studieswrap'></div>" +
      "<h3 id='art-h-single'>One study in detail</h3><label for='art-study'>Study<select id='art-study'></select></label><div id='art-singlewrap'></div>" +
      "<details id='art-rdetails'><summary>R code (psychmeta); it prints the package's values, see the note above</summary><pre id='art-rcode'></pre></details>" +
      "</div>";
  }
  var CSS = "#alm-artifact{margin:0 clamp(1rem,3vw,3rem) 1.5rem;overflow-x:auto}" +
    "#alm-artifact fieldset{border:1px solid var(--border);border-radius:6px;margin:.6rem 0;padding:.5rem .7rem}" +
    "#alm-artifact label{margin:.35rem 0}#alm-artifact details{margin:.5rem 0}#alm-artifact summary{cursor:pointer;font-size:.9rem}" +
    "#alm-artifact select,#alm-artifact input[type=text]{display:block;max-width:100%;background:var(--input-bg);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:.35rem .5rem;margin-top:.2rem}" +
    "#alm-artifact h3{font-size:.95rem;margin:1rem 0 .3rem}#alm-artifact caption{text-align:left;color:var(--muted);font-size:.8rem;caption-side:top;padding-bottom:.3rem}" +
    "#alm-artifact tr.art-main{background:var(--accent-soft);font-weight:600}#alm-artifact pre{overflow-x:auto;font-size:.78rem;background:var(--input-bg);padding:.6rem;border-radius:6px}" +
    "#alm-artifact #art-tools{margin-top:.6rem;display:flex;gap:.4rem;flex-wrap:wrap}#alm-artifact .art-scroll{overflow-x:auto;max-height:26rem;overflow-y:auto}" +
    "#alm-artifact #art-notice ul,#alm-artifact #art-notes ul{margin:.2rem 0 0;padding-left:1.2rem}";

  function readOpts() {
    function lv(id, dflt) { var t = $(id).value.trim().replace(",", "."), x = Number(t); if (x > 1 && x < 100) x = x / 100; return (t !== "" && x > 0 && x < 1) ? x : NaN; }
    return {
      correctRxx: $("art-crxx").checked, correctRyy: $("art-cryy").checked, rrX: $("art-rrx").value, rrY: $("art-rry").value,
      rxxRestricted: $("art-rxxres").value === "1", ryyRestricted: $("art-ryyres").value === "1",
      uxObserved: $("art-uxobs").value === "1", uyObserved: $("art-uyobs").value === "1",
      rxxType: $("art-rxxtype").value, ryyType: $("art-ryytype").value, signRxz: Number($("art-sxz").value), signRyz: Number($("art-syz").value),
      wtType: $("art-wt").value, errorType: $("art-err").value, correctBias: $("art-bias").checked, varUnbiased: $("art-unb").checked,
      confLevel: lv("art-conf"), credLevel: lv("art-cred"), confMethod: $("art-cmeth").value, credMethod: $("art-cmeth").value,
      hsOverride: $("art-hs").checked, asR: $("art-asr").value === "1"
    };
  }
  function clear(msg) {
    last = null;
    $("art-out").hidden = true; $("art-csv").disabled = true; $("art-notice").hidden = true; $("art-notice").innerHTML = "";
    $("art-status").textContent = msg || "Not calculated.";
  }
  function pct(x) { return Math.round(x * 1000) / 10; }

  function tableHtml(res) {
    var o = res.settings, cl = pct(o.confLevel) + "%", cr = pct(o.credLevel) + "%";
    function row(key, name, t, cls) {
      var share = t.var_obs > 0 ? 100 * t.var_e / t.var_obs : NaN;
      return "<tr" + (cls ? " class='" + cls + "'" : "") + " data-row='" + key + "'><th scope='row'>" + name + "</th>" + cell(key + ".mean", t.mean) + cell(key + ".sd_obs", t.sd_obs) + cell(key + ".sd_true", t.sd_true) +
        "<td data-key='" + key + ".share' data-value='" + (isFinite(share) ? share : "") + "'>" + (isFinite(share) ? fmt(Math.min(share, 100), 1) + "%" : "—") + "</td>" +
        "<td><span data-key='" + key + ".ci_lo' data-value='" + t.ci_lo + "'>" + fmt(t.ci_lo) + "</span> to <span data-key='" + key + ".ci_hi' data-value='" + t.ci_hi + "'>" + fmt(t.ci_hi) + "</span></td>" +
        "<td><span data-key='" + key + ".cr_lo' data-value='" + (isFinite(t.cr_lo) ? t.cr_lo : "") + "'>" + fmt(t.cr_lo) + "</span> to <span data-key='" + key + ".cr_hi' data-value='" + (isFinite(t.cr_hi) ? t.cr_hi : "") + "'>" + fmt(t.cr_hi) + "</span></td></tr>";
    }
    return "<div class='art-scroll' tabindex='0' role='region' aria-label='Pooled correlations'><table id='art-table'><caption>Correction: <span data-key='type'>" + esc(res.typeLabel) + "</span>. k = <span data-key='k' data-value='" + res.k + "'>" + res.k + "</span> studies, N = <span data-key='N' data-value='" + res.N + "'>" + res.N +
      "</span>. SD between studies is what remains after the expected sampling error is taken away (0 when sampling error explains everything).</caption>" +
      "<thead><tr><th scope='col'>Correlation</th><th scope='col'>Mean</th><th scope='col'>SD of the study values</th><th scope='col'>SD between studies</th><th scope='col'>Share of variance from sampling error</th><th scope='col'>" + cl +
      " confidence interval</th><th scope='col'>" + cr + " credibility interval</th></tr></thead><tbody>" +
      row("bb", "Observed (bare-bones)", res.barebones) + row("ts", "Corrected: both variables free of measurement error (ρ)", res.true_score, "art-main") +
      row("vgx", "Corrected, X as it is measured", res.vgx) + row("vgy", "Corrected, Y as it is measured", res.vgy) + "</tbody></table></div>";
  }
  function studiesHtml(res) {
    var sw = res.studies.reduce(function (s, x) { return s + x.weight; }, 0);
    return "<div class='art-scroll' tabindex='0' role='region' aria-label='Study by study'><table id='art-studies'><caption>A = compound attenuation factor (observed ÷ corrected). Effective n = the sample size at which an uncorrected correlation would be as precise.</caption>" +
      "<thead><tr><th scope='col'>Study</th><th scope='col'>r</th><th scope='col'>n</th><th scope='col'>Corrected r</th><th scope='col'>Sampling variance</th><th scope='col'>Weight</th><th scope='col'>A</th><th scope='col'>Effective n</th></tr></thead><tbody>" +
      res.studies.map(function (s, i) {
        return "<tr data-study='" + i + "'><th scope='row'>" + esc(s.label) + "</th><td>" + fmt(s.r) + "</td><td>" + s.n + "</td>" + cell("st.rtpa", s.rtpa) + cell("st.vi", s.vi, 5) +
          "<td data-key='st.w' data-value='" + s.weight / sw + "'>" + fmt(100 * s.weight / sw, 1) + "%</td>" + cell("st.A", s.A) + cell("st.n_adj", s.n_adj, 1) + "</tr>";
      }).join("") + "</tbody></table></div>";
  }
  function singleHtml(sg, level) {
    if (!sg || !sg.result) return "";
    if (sg.result.refused) return "<p class='note'>" + esc(sg.result.reason) + "</p>";
    var c = sg.result.correlations, hasN = Object.keys(c).some(function (k) { return c[k].n_effective != null; });
    return "<table id='art-single'><caption>The correlations of " + esc(sg.label) + " as <code>psychmeta::correct_r()</code> lists them, with " + pct(level) + "% limits.</caption>" +
      "<thead><tr><th scope='col'>Correlation</th><th scope='col'>Value</th>" + (hasN ? "<th scope='col'>Limits</th><th scope='col'>Effective n</th>" : "") + "</tr></thead><tbody>" +
      Object.keys(c).map(function (k) {
        var e = c[k];
        return "<tr><th scope='row'>" + esc(CLABEL[k] || k) + " <code>" + k + "</code></th>" + cell("one." + k, e.value) +
          (hasN ? "<td><span data-key='one." + k + ".lo' data-value='" + e.lo + "'>" + fmt(e.lo) + "</span> to <span data-key='one." + k + ".hi' data-value='" + e.hi + "'>" + fmt(e.hi) + "</span></td>" + cell("one." + k + ".ne", e.n_effective, 1) : "") + "</tr>";
      }).join("") + "</tbody></table>";
  }
  function summary(res) {
    var o = res.settings, b = res.barebones, t = res.true_score, cl = pct(o.confLevel) + "%", cr = pct(o.credLevel) + "%";
    var s = "Across k = " + res.k + " studies (N = " + res.N + ") the mean observed correlation was " + fmt(b.mean) + " (" + cl + " confidence interval " + fmt(b.ci_lo) + " to " + fmt(b.ci_hi) + "). ";
    s += "After correction (" + res.typeLabel.replace(/^Direct RR/, "direct range restriction").replace(/^Indirect RR/, "indirect range restriction").replace(/^Measurement error only/, "measurement error only") +
      ") the mean true-score correlation was ρ = " + fmt(t.mean) + " (" + cl + " confidence interval " + fmt(t.ci_lo) + " to " + fmt(t.ci_hi);
    if (isFinite(t.cr_lo)) s += "; " + cr + " credibility interval " + fmt(t.cr_lo) + " to " + fmt(t.cr_hi);
    s += "). ";
    if (res.k > 1) s += t.var_true > 0 ? "The SD of ρ between studies was " + fmt(t.sd_true) + "." : "Sampling error and the corrections account for all of the variation between studies.";
    return s;
  }
  function notes(res, alt, studies) {
    var n = [], o = res.settings;
    if (res.n_beyond_1) n.push(res.n_beyond_1 + " corrected correlation" + (res.n_beyond_1 === 1 ? " lies" : "s lie") + " beyond ±1. Sampling error can do that; check the reliabilities and u ratios of those studies.");
    if (res.k === 1) n.push("With one study there is no variance between studies: the interval rests on the sampling error alone and no credibility interval is given.");
    if (alt && !alt.refused) {
      var d = Math.abs(alt.true_score.mean - res.true_score.mean), d2 = Math.abs(alt.true_score.var_e - res.true_score.var_e);
      var what = o.asR ? "the formulas as documented give" : "psychmeta 2.7.0 prints";
      if (d > 5e-7 || d2 > 5e-9) {
        var why = res.type === "bvirr" ? "its variance of the reliability of Y uses the u ratio of X" : "it treats the reliability of Y as the same kind as that of X";
        n.push("For these inputs " + what + " ρ = " + fmt(alt.true_score.mean, 4) + " (interval " + fmt(alt.true_score.ci_lo, 4) + " to " + fmt(alt.true_score.ci_hi, 4) + "), this table " + fmt(res.true_score.mean, 4) + " (" + fmt(res.true_score.ci_lo, 4) + " to " + fmt(res.true_score.ci_hi, 4) + "). The package differs because " + why + " (see the validation notes).");
      }
    }
    if (studies.some(function (s) { return s.r === 0; })) n.push("A correlation of exactly 0 is replaced by 2.2e-16, as psychmeta does, so that the variance of its corrected value can be worked out.");
    if (!o.hsOverride && /^(ML|REML|EB|PM)$/.test(o.wtType)) n.push("These weights come from an iterative estimate of the variance between studies. The page carries the iterations to convergence; psychmeta 2.7.0 stops metafor early (halved steps, default stopping rule), so its printed values can differ from these in the third or fourth digit" + (o.asR ? ", also with the package setting" : "") + ".");
    if (o.hsOverride) n.push("Hunter and Schmidt (2004) conventions are on: the weight, error-variance, bias, interval and variance settings above are overridden.");
    return n.length ? "<ul>" + n.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : "";
  }

  function run() {
    var p = A.parse($("art-data").value), msgs = [];
    if (p.error) { clear(p.error); return; }
    p.rejected.forEach(function (x) { msgs.push("Line " + x.line + " (" + x.text + "): " + x.reason + "."); });
    if (!p.studies.length) { clear("No study could be read."); showNotice(msgs); return; }
    var o = readOpts();
    if (!(o.confLevel > 0) || !(o.credLevel > 0)) { clear("The confidence and credibility levels must lie between 0 and 1 (for example 0.95)."); return; }
    var res = A.ma(p.studies, o);
    if (res.refused) { clear(res.reason); showNotice(msgs); return; }
    var altOpts = {}; Object.keys(o).forEach(function (k) { altOpts[k] = o[k]; }); altOpts.asR = !o.asR;
    var alt = A.ma(p.studies, altOpts);
    var singles = p.studies.map(function (s) { return { label: s.label, result: A.correctR(res.type, s, o) }; });
    last = { _schema: "corr-ma-artifact-v1", studies: p.studies, result: res, singles: singles, rCode: A.rCode(p.studies, res) };
    $("art-tablewrap").innerHTML = tableHtml(res);
    $("art-summary").textContent = summary(res);
    $("art-notes").innerHTML = notes(res, alt, p.studies);
    $("art-studieswrap").innerHTML = studiesHtml(res);
    $("art-study").innerHTML = singles.map(function (s, i) { return "<option value='" + i + "'>" + esc(s.label) + "</option>"; }).join("");
    $("art-singlewrap").innerHTML = singleHtml(singles[0], o.confLevel);
    $("art-rcode").textContent = last.rCode;
    $("art-out").hidden = false; $("art-csv").disabled = false;
    $("art-status").textContent = "Calculated: " + res.typeLabel + ", k = " + res.k + ", mean corrected correlation " + fmt(res.true_score.mean) + ".";
    showNotice(msgs);
  }
  function showNotice(msgs) {
    var el = $("art-notice");
    el.hidden = !msgs.length;
    el.innerHTML = msgs.length ? "<ul>" + msgs.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>" : "";
  }
  function exampleText(key) {
    var e = A.EXAMPLES[key]; if (!e) return "";
    var cols = ["rxx", "ryy", "ux", "uy"].filter(function (c) { return e[c]; });
    var L = ["label, r, n" + (cols.length ? ", " + cols.join(", ") : "")];
    e.r.forEach(function (r, i) { L.push([e.label ? e.label[i] : "Study " + (i + 1), r, e.n[i]].concat(cols.map(function (c) { return e[c][i]; })).join(", ")); });
    return L.join("\n");
  }
  var EX_SET = { meas: ["none", "none"], uvdrr: ["direct", "none"], uvirr: ["indirect", "none"], bvdrr: ["direct", "direct"], bvirr: ["indirect", "indirect"], gonzalez: ["indirect", "none"] };
  function loadExample() {
    var key = $("art-example").value;
    $("art-data").value = exampleText(key);
    var s = EX_SET[key] || ["indirect", "indirect"];
    $("art-rrx").value = s[0]; $("art-rry").value = s[1];
    clear("Example loaded. Press “Correct and pool”.");
  }

  function mount() {
    if ($("alm-artifact")) return;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    var sec = document.createElement("section");
    sec.id = "alm-artifact"; sec.className = "panel"; sec.setAttribute("aria-labelledby", "art-title"); sec.setAttribute("data-alm-noautosave", "");
    sec.innerHTML = html();
    var foot = document.querySelector("body > footer");
    if (foot && foot.parentNode) foot.parentNode.insertBefore(sec, foot); else document.body.appendChild(sec);
    $("art-run").addEventListener("click", run);
    $("art-example").addEventListener("change", loadExample);
    $("art-study").addEventListener("change", function () { if (last) $("art-singlewrap").innerHTML = singleHtml(last.singles[Number($("art-study").value)], last.result.settings.confLevel); });
    $("art-csv").addEventListener("click", function () {
      if (!last) return;
      var url = URL.createObjectURL(new Blob([A.csv(last.result, last.singles)], { type: "text/csv" })), a = document.createElement("a");
      a.href = url; a.download = "artifact-corrections.csv"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    var stale = function () { if (last) clear("Inputs changed. Press “Correct and pool” to recalculate."); };
    $("art-data").addEventListener("input", stale);
    ["art-crxx", "art-cryy", "art-rrx", "art-rry", "art-rxxres", "art-ryyres", "art-uxobs", "art-uyobs", "art-rxxtype", "art-ryytype", "art-sxz", "art-syz", "art-wt", "art-err", "art-bias", "art-unb", "art-cmeth", "art-hs", "art-asr"]
      .forEach(function (id) { $(id).addEventListener("change", stale); });
    ["art-conf", "art-cred"].forEach(function (id) { $(id).addEventListener("input", stale); });
    if (Object.keys(A.EXAMPLES).length) { $("art-example").value = A.EXAMPLES.uvirr ? "uvirr" : Object.keys(A.EXAMPLES)[0]; loadExample(); $("art-status").textContent = "Not calculated."; }
  }
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
