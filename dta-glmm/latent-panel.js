/* Panel "Latent class meta-analysis without a gold standard" for the dta-glmm page
 * (CopulaREMADA imperfectREMADA, Nikoloulopoulos 2025). Own input box: one study per line,
 * label, y11, y10, y01, y00 (test 1 / test 2 results + / -). Self-mounting; out of the page's saved state. */
(function () {
  "use strict";
  var L = window.DtaLatent;
  if (!L) return;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var f4 = function (x) { return x == null || !isFinite(x) ? "n/a" : String(Number(x.toPrecision(4))); };
  function parse(text) {
    var d = { y11: [], y10: [], y01: [], y00: [] }, labels = [], lines = String(text).split(/\r?\n/), n = 0;
    var columns = ['y11', 'y10', 'y01', 'y00'], headerSeen = false;
    var aliases = { y11: 'y11', y10: 'y10', y01: 'y01', y00: 'y00', '11': 'y11', '10': 'y10', '01': 'y01', '00': 'y00', tp: 'y11', fp: 'y10', fn: 'y01', tn: 'y00' };
    lines.forEach(function (line, i) {
      if (!line.trim()) return;
      var parts = line.split(/[,;\t]/).map(function (s) { return s.trim(); });
      if (parts.length !== 5) throw new Error("line " + (i + 1) + ": expected label, y11, y10, y01, y00 (5 fields), found " + parts.length);
      if (parts.slice(1).some(function (x) { return x === ""; })) { throw new Error("line " + (i + 1) + ": an empty count; enter 0 if no subjects fall in that cell"); }
      // Numeric aliases need a label/study heading so a headerless count row remains data.
      if (n === 0 && !headerSeen && parts.slice(1).every(function (x) { return aliases[x.toLowerCase()]; }) &&
          (/^(label|study)$/i.test(parts[0]) || parts.slice(1).some(function (x) { return isNaN(Number(x)); }))) {
        columns = parts.slice(1).map(function (x) { return aliases[x.toLowerCase()]; });
        if (new Set(columns).size !== 4) throw new Error('line ' + (i + 1) + ': header must name each count column exactly once');
        headerSeen = true; return;
      }
      var v = parts.slice(1).map(Number), bad = v.map(function (x) { return !isFinite(x); });
      if (bad.some(Boolean)) throw new Error("line " + (i + 1) + ": \"" + parts[1 + bad.indexOf(true)] + "\" is not a number");
      if (v.some(function (x) { return !(x >= 0) || Math.floor(x) !== x; })) throw new Error("line " + (i + 1) + ": counts must be whole numbers of 0 or more");
      if (v[0] + v[1] + v[2] + v[3] === 0) throw new Error("line " + (i + 1) + ": all four counts are 0; a study with no subjects carries no information");
      labels.push(parts[0]); columns.forEach(function (c, j) { d[c].push(v[j]); }); n++;
    });
    return { d: d, labels: labels };
  }
  function build() {
    var main = document.querySelector("main") || document.body, sec = document.createElement("section");
    sec.id = "latent-panel"; sec.setAttribute("aria-label", "Latent class meta-analysis"); sec.setAttribute("data-alm-noautosave", "");
    sec.innerHTML = '<div class="panel"><h2>Two tests without a gold standard (latent class, CopulaREMADA)</h2>' +
      '<p class="hint">Each study cross-classifies the results of two tests (<code>label, y11, y10, y01, y00</code>: both positive, test 1 only, test 2 only, both negative). Disease status is latent; the tests are independent given disease. One of prevalence, the two sensitivities or the two specificities varies between studies, the others are common.</p>' +
      '<label for="lc-data">Studies</label><textarea id="lc-data" rows="6" spellcheck="false" style="width:100%;font-family:monospace"></textarea>' +
      '<label>Random parameter <select id="lc-sel"><option value="1">Prevalence</option><option value="2">Sensitivity of test 1</option><option value="3">Sensitivity of test 2</option><option value="4">Specificity of test 1</option><option value="5">Specificity of test 2</option></select></label> ' +
      '<label>Distribution <select id="lc-margin"><option value="norm">Logit-normal</option><option value="beta">Beta</option></select></label> ' +
      '<label>Likelihood <select id="lc-mode"><option value="stable">All studies (log-sum-exp)</option><option value="r">As CopulaREMADA (drops studies whose probability underflows to 0)</option></select></label> <button type="button" id="lc-run">Fit latent class model</button><div id="lc-result" aria-live="polite"></div></div>';
    main.appendChild(sec);
    var ta = sec.querySelector("#lc-data"), out = sec.querySelector("#lc-result");
    sec.querySelector("#lc-run").addEventListener("click", function () {
      out.textContent = "";
      try {
        var p = parse(ta.value), fit = L.fit(p.d, sec.querySelector("#lc-margin").value, +sec.querySelector("#lc-sel").value, { mode: sec.querySelector("#lc-mode").value });
        var rows = fit.names.map(function (nm, i) { return '<tr><th scope="row">' + esc(nm) + "</th><td>" + f4(fit.estimates[i]) + "</td><td>" + (fit.se && fit.se[i] != null ? f4(fit.se[i]) : "n/a") + "</td></tr>"; }).join("");
        out.innerHTML = '<table id="lc-table"><caption>' + fit.k + " studies; random parameter: " + esc(fit.names[fit.select - 1]) + '</caption><thead><tr><th scope="col">Parameter</th><th scope="col">Estimate</th><th scope="col">SE</th></tr></thead><tbody>' + rows + "</tbody></table>" +
          '<p class="hint" id="lc-fit">Log-likelihood ' + f4(fit.logLik) + '. Quadrature: ' + fit.quadrature.nodes + (fit.quadrature.converged ? ' nodes; convergence checked.' : ' nodes; R compatibility mode, quadrature convergence not checked.') + "</p>" +
          (fit.rDropped && fit.rDropped.length ? '<p class="msg warn" id="lc-dropped">' + (fit.mode === "r" ? "As in CopulaREMADA, " : "CopulaREMADA would drop ") + fit.rDropped.length + " stud" + (fit.rDropped.length === 1 ? "y" : "ies") + " (" + fit.rDropped.map(function (i) { return esc(p.labels[i]) + ", " + (p.d.y11[i] + p.d.y10[i] + p.d.y01[i] + p.d.y00[i]) + " subjects"; }).join("; ") + ") from the likelihood at these estimates, because their probability underflows to 0 in double precision" + (fit.mode === "r" ? ", so these studies do not influence the estimates. Switch to all studies for a likelihood that uses every study." : "; this fit uses them, so its estimates differ from R's.") + "</p>" : "") +
          (fit.boundary ? '<p class="msg warn" id="lc-boundary">An estimate is at the edge of its range (a probability near 0 or 1, random-effect variation near zero, beta variance factor near 1, test 2 sensitivity plus specificity at 1, or a vanishing standard error). Regular Hessian inference is invalid at a boundary; all standard errors are withheld.</p>' : "") +
          (!fit.covarianceValid ? '<p class="msg warn" id="lc-covariance">The Hessian covariance is invalid or numerically rank deficient; these data do not support identified uncertainty estimates. All standard errors are withheld. Quadrature convergence does not establish identification.</p>' : "");
        window.__almDtaLatent = fit;
      } catch (e) { window.__almDtaLatent = null; out.textContent = e.message; }
    });
    ["#lc-sel", "#lc-margin", "#lc-mode"].forEach(function (q) { sec.querySelector(q).addEventListener("change", function () { if (out.innerHTML || out.textContent) { window.__almDtaLatent = null; out.textContent = "Settings changed. Fit again."; } }); });
    ta.addEventListener("input", function () { if (out.innerHTML || out.textContent) { window.__almDtaLatent = null; out.textContent = "Inputs changed. Fit again."; } });
  }
  if (document.readyState !== "loading") build(); else document.addEventListener("DOMContentLoaded", build);
})();
