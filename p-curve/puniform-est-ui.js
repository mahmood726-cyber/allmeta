/* puniform-est-ui.js: the panel "p-uniform: all six estimators" of the p-curve page.
 * Engine: puniform-est.js (AlmPuniformEst). The panel mounts itself before the R cross-check panel (or last in <main>). */
(function () {
  "use strict";
  if (typeof document === "undefined" || !document.querySelector) return;
  function mount() {
    var U = window.AlmPuniformEst, main = document.querySelector("main");
    if (!U || !main || typeof main.appendChild !== "function" || document.getElementById("alm-puest")) return;

    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function fmt(x, d) {
      if (x === null || x === undefined || (typeof x === "number" && isNaN(x))) return "–";
      if (!isFinite(x)) return x > 0 ? "∞" : "−∞";
      var a = Math.abs(x), s;
      if (a !== 0 && (a < 1e-4 || a >= 1e6)) s = x.toExponential(3); else s = x.toFixed(d === undefined ? 4 : d);
      return s.replace("-", "−");
    }
    function fmtP(p) {
      if (p === null || p === undefined || isNaN(p)) return "–";
      if (p < 1e-4) return p === 0 ? "< 1e-300" : p.toExponential(2);
      return p.toFixed(4);
    }
    function cell(key, value, text) { return '<td data-key="' + key + '" data-value="' + (value === null || value === undefined ? "" : value) + '">' + text + "</td>"; }

    var NAME = { P: "P (sum of the conditional p-values; default of puniform)", LNP: "LNP (Fisher: sum of −log q)", LN1MINP: "LN1MINP (sum of −log(1 − q))",
      KS: "KS (Kolmogorov-Smirnov distance)", AD: "AD (Anderson-Darling statistic)", ML: "ML (maximum likelihood)" };
    var examples = U.EXAMPLES || {}, exNames = Object.keys(examples);

    var sec = document.createElement("section");
    sec.id = "alm-puest"; sec.className = "panel";
    sec.setAttribute("aria-labelledby", "pue-title");
    sec.innerHTML =
      "<style>#alm-puest{grid-column:1/-1;min-width:0;max-width:100%;box-sizing:border-box}#alm-puest select,#alm-puest label,#alm-puest textarea{max-width:100%;box-sizing:border-box}#alm-puest label{min-width:0}" +
      "#alm-puest p,#alm-puest .hint,#alm-puest li{overflow-wrap:anywhere}#alm-puest textarea{width:100%;min-height:10rem;font-family:ui-monospace,monospace;font-size:.85rem}" +
      "#alm-puest table{font-size:.85rem;border-collapse:collapse}#alm-puest th,#alm-puest td{padding:.25rem .5rem;text-align:right;border-bottom:1px solid var(--line,#ddd)}#alm-puest th[scope=row],#alm-puest thead th:first-child{text-align:left;text-transform:none;letter-spacing:0}" +
      "#alm-puest button{padding:.45rem .85rem;border-radius:6px;border:1px solid var(--accent,#2563eb);background:var(--panel,#fff);color:var(--ink,#111);font-weight:600;cursor:pointer}#alm-puest button.primary{background:var(--accent,#2563eb);color:#fff}" +
      "#alm-puest button:disabled{opacity:.55;cursor:not-allowed}#alm-puest button:focus-visible,#alm-puest select:focus-visible,#alm-puest textarea:focus-visible,#alm-puest [tabindex]:focus-visible,#alm-puest summary:focus-visible{outline:3px solid var(--accent,#2563eb);outline-offset:2px}" +
      "#alm-puest .pue-note{background:var(--warn-soft,#fff7ed);border-left:4px solid var(--warn,#c2410c);padding:.4rem .6rem;border-radius:4px;margin:.5rem 0}#alm-puest pre{overflow-x:auto;font-size:.8rem;white-space:pre}#alm-puest [hidden]{display:none!important}</style>" +
      '<h2 id="pue-title">p-uniform: all six estimators (<code>puniform::puniform</code>)</h2>' +
      "<p class=\"hint\">Separate from the p-curve above, with its own data. p-uniform uses only the studies that are statistically significant in one direction and asks: for which effect would their p-values, given that they had to be significant, look uniform? " +
      "The six methods measure “uniform” differently. All are computed at once so that they can be compared; where they disagree strongly, the significant studies do not pin the effect down. p-uniform assumes one common effect; with heterogeneity use p-uniform*.</p>" +
      '<div style="display:flex;gap:.4rem 1rem;align-items:center;flex-wrap:wrap">' +
        (exNames.length ? '<label class="hint">Example <select id="pue-example">' + exNames.map(function (n) { return '<option value="' + esc(n) + '">' + esc(examples[n].title) + "</option>"; }).join("") + "</select></label>" : "") +
      "</div>" +
      '<label><span class="lbl">One study per line: <code>label, effect, variance</code></span>' +
        '<textarea id="pue-data" spellcheck="false" rows="9" aria-describedby="pue-data-hint"></textarea>' +
        '<span class="hint" id="pue-data-hint">Or start with a heading line naming the columns: <code>label</code>, <code>yi</code>, and <code>vi</code> or <code>sei</code> (standard error). Values separated by comma, semicolon or tab; decimal point. ' +
        "Effects must be on a scale where the test is a z-test: standardised mean differences, Fisher z correlations, log odds or risk ratios.</span>" +
      "</label>" +
      '<div style="display:flex;gap:.4rem 1rem;align-items:center;margin-top:.5rem;flex-wrap:wrap">' +
        '<label class="hint">Direction of the significant studies <select id="pue-side"><option value="right">positive effects (right)</option><option value="left">negative effects (left)</option></select></label>' +
        '<label class="hint">Two-sided significance level of the studies <select id="pue-alpha"><option value="0.05" selected>0.05</option><option value="0.1">0.10</option><option value="0.01">0.01</option></select></label>' +
      "</div>" +
      '<div style="display:flex;gap:.5rem;align-items:center;margin-top:.5rem;flex-wrap:wrap">' +
        '<button type="button" id="pue-run" class="primary">Estimate</button>' +
        '<button type="button" id="pue-csv" disabled>Download CSV</button>' +
        '<span id="pue-status" role="status" aria-live="polite" class="hint"></span>' +
      "</div>" +
      '<div id="pue-notice" role="alert"></div>' +
      '<div id="pue-out" hidden>' +
        '<div id="pue-table" tabindex="0" role="region" aria-label="p-uniform estimates by method" style="overflow-x:auto"></div>' +
        '<p id="pue-summary"></p>' +
        '<ul id="pue-notes" class="hint"></ul>' +
        '<details><summary>Conditional p-values of the significant studies at each estimate</summary><div id="pue-studies" tabindex="0" role="region" aria-label="Conditional p-values" style="overflow-x:auto;max-height:22rem;overflow-y:auto"></div></details>' +
        '<details><summary>R code (puniform) for this analysis</summary><pre id="pue-rcode" tabindex="0"></pre></details>' +
      "</div>" +
      '<p class="hint">Checked against puniform 0.2.8 in R and against an independent exact solution: see <code>validate/README-puniform-est.md</code>. The page solves every equation to full precision; puniform stops its searches at 1e-4, on the scale of the data.</p>';
    var before = document.getElementById("rcheck-panel");
    if (before && before.parentNode === main) main.insertBefore(sec, before); else main.appendChild(sec);

    function $(id) { return document.getElementById(id); }
    var last = null;
    function exampleText(name) {
      var e = examples[name]; if (!e) return "";
      var L = ["label; yi; vi"];
      for (var i = 0; i < e.yi.length; i++) L.push([e.labels ? e.labels[i] : "Study " + (i + 1), e.yi[i], e.vi[i]].join("; "));
      return L.join("\n");
    }
    function clearOut(msg) { last = null; $("pue-out").hidden = true; $("pue-csv").disabled = true; $("pue-status").textContent = msg || ""; }
    function notice(html) { $("pue-notice").innerHTML = html ? '<div class="pue-note">' + html + "</div>" : ""; }

    function run() {
      notice("");
      var parsed = U.parse($("pue-data").value);
      if (parsed.error) { clearOut(""); notice(esc(parsed.error)); return; }
      var rows = parsed.rows;
      var rej = parsed.rejected.length ? "<strong>" + parsed.rejected.length + " line" + (parsed.rejected.length === 1 ? "" : "s") + " left out:</strong> " +
        parsed.rejected.slice(0, 5).map(function (r) { return "line " + r.line + " (" + esc(r.reason) + ")"; }).join("; ") + (parsed.rejected.length > 5 ? "; …" : "") : "";
      if (!rows.length) { clearOut(""); notice("No studies could be read. " + rej); return; }
      var side = $("pue-side").value, alpha = Number($("pue-alpha").value), res;
      try { res = U.analyse(rows, { side: side, alpha: alpha }); }
      catch (e) { clearOut(""); notice("Could not compute: " + esc(e.message) + (rej ? "<br>" + rej : "")); return; }
      if (res.refused) { clearOut("Not calculated."); notice(esc(res.reason) + (rej ? "<br>" + rej : "")); return; }
      notice(rej);
      last = { rows: rows, res: res };
      var h = '<table><thead><tr><th scope="col">Method</th><th scope="col">Estimate</th><th scope="col">95% CI</th><th scope="col">Test of no effect</th><th scope="col">p</th><th scope="col">Publication bias test</th><th scope="col">p</th></tr></thead><tbody>';
      U.METHODS.forEach(function (m) {
        var r = res.methods[m], hasCi = m !== "KS" && m !== "AD";
        h += '<tr><th scope="row">' + NAME[m] + "</th>" + cell(m + ".est", r.est, fmt(r.est)) +
          (hasCi ? cell(m + ".ci", r.ci_lb + "," + r.ci_ub, fmt(r.ci_lb) + " to " + fmt(r.ci_ub)) + cell(m + ".L0", r.L0, fmt(r.L0, 3)) +
            cell(m + ".p0", m === "P" && r.pval0_exact !== null ? r.pval0_exact : r.pval0, fmtP(m === "P" && r.pval0_exact !== null ? r.pval0_exact : r.pval0)) + cell(m + ".Lpb", r.Lpb, fmt(r.Lpb, 3)) +
            cell(m + ".ppb", m === "P" && r.pvalpb_exact !== null ? r.pvalpb_exact : r.pvalpb, fmtP(m === "P" && r.pvalpb_exact !== null ? r.pvalpb_exact : r.pvalpb))
            : '<td colspan="5" style="text-align:left">smallest ' + (m === "KS" ? "distance" : "statistic") + " " + '<span data-key="' + m + '.stat" data-value="' + r.stat + '">' + fmt(r.stat) + "</span>; no interval or test exists for this method</td>") + "</tr>";
      });
      var fe = res.fe;
      h += '<tr><th scope="row">Fixed effect, all ' + res.k + " studies (no correction)</th>" + cell("fe.est", fe.est, fmt(fe.est)) + cell("fe.ci", fe.ci_lb + "," + fe.ci_ub, fmt(fe.ci_lb) + " to " + fmt(fe.ci_ub)) +
        cell("fe.z", fe.zval, "z = " + fmt(fe.zval, 3)) + cell("fe.p", fe.pval_one, fmtP(fe.pval_one)) + "<td>–</td><td>–</td></tr></tbody></table>";
      $("pue-table").innerHTML = h;
      var P = res.methods.P;
      var s = '<span data-key="ksig" data-value="' + res.ksig + '">' + res.ksig + "</span> of " + res.k + " studies are significant in the stated direction (z above " + fmt(res.zcv, 3) + "). " +
        "A small p for “no effect” speaks for an effect; a small p for publication bias says the significant studies do not fit the fixed-effect estimate of all studies. For P, LNP and LN1MINP both tests are one-sided (effect in the stated direction; fixed-effect estimate too high); ML uses likelihood-ratio tests. ";
      if (P.pval0_exact !== null) s += "Method P: the p-values in the table are exact (Irwin-Hall); puniform prints the normal approximation, " +
        '<span data-key="P.p0n" data-value="' + P.pval0 + '">' + fmtP(P.pval0) + '</span> and <span data-key="P.ppbn" data-value="' + P.pvalpb + '">' + fmtP(P.pvalpb) + "</span>. ";
      s += "Heterogeneity of all studies: Q = " + fmt(fe.Q, 2) + " on " + fe.Q_df + " df" + (fe.Q_df > 0 ? " (p = " + fmtP(fe.Q_p) + ")" : "") + ".";
      $("pue-summary").innerHTML = s;
      var notes = res.notes.slice();
      var ests = U.METHODS.map(function (m) { return res.methods[m].est; }).filter(function (v) { return v !== null; });
      if (ests.length > 1) notes.push("The six estimates range from " + fmt(Math.min.apply(null, ests)) + " to " + fmt(Math.max.apply(null, ests)) + ".");
      $("pue-notes").innerHTML = notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
      var t = '<table><thead><tr><th scope="col">Study</th><th scope="col">Effect</th><th scope="col">z</th>' + U.METHODS.map(function (m) { return '<th scope="col">q at ' + m + "</th>"; }).join("") + "</tr></thead><tbody>";
      res.studies.forEach(function (st, j) {
        t += '<tr><th scope="row">' + esc(st.label) + "</th><td>" + fmt(st.yi) + "</td><td>" + fmt(st.z, 3) + "</td>" +
          U.METHODS.map(function (m) { return res.q[m] ? cell("q." + m + "." + j, res.q[m][j], fmt(res.q[m][j], 4)) : "<td>–</td>"; }).join("") + "</tr>";
      });
      $("pue-studies").innerHTML = t + "</tbody></table>";
      $("pue-rcode").textContent = U.rCode(rows, { side: side, alpha: alpha });
      $("pue-out").hidden = false; $("pue-csv").disabled = false;
      $("pue-status").textContent = "Estimated from " + res.ksig + " significant stud" + (res.ksig === 1 ? "y" : "ies") + ".";
    }

    function stale() { if (last || $("pue-status").textContent) clearOut(last ? "Inputs changed: press the button to estimate again." : ""); }
    $("pue-run").addEventListener("click", run);
    ["pue-side", "pue-alpha"].forEach(function (id) { $(id).addEventListener("change", stale); });
    $("pue-data").addEventListener("input", stale);
    if ($("pue-example")) $("pue-example").addEventListener("change", function () {
      var e = examples[this.value]; $("pue-data").value = exampleText(this.value);
      if (e && e.side) $("pue-side").value = e.side;
      $("pue-alpha").value = "0.05"; stale(); notice("");
    });
    $("pue-csv").addEventListener("click", function () {
      if (!last) return;
      var blob = new Blob([U.csv(last.res)], { type: "text/csv" }), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "p-uniform-estimators.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    if (exNames.length) { $("pue-data").value = exampleText(exNames[0]); if (examples[exNames[0]].side) $("pue-side").value = examples[exNames[0]].side; }
    window._almPuniformEst = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
