/* Panel "Copula mixed model" for the dta-glmm page (CopulaREMADA, Nikoloulopoulos 2015).
 * Reads the current main input through the main analysis's validated parser. Self-mounting;
 * the panel's own inputs are kept out of the page's saved state (data-alm-noautosave). */
(function () {
  "use strict";
  var C = window.DtaCopula;
  if (!C) return;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function f4(x) { return x == null || !isFinite(x) ? "n/a" : String(Number(x.toPrecision(5))); }
  function build() {
    var main = document.querySelector("main") || document.body, sec = document.createElement("section");
    sec.id = "copula-panel"; sec.setAttribute("aria-label", "Copula mixed model"); sec.setAttribute("data-alm-noautosave", "");
    var fam = Object.keys(C.FAMILIES).map(function (k) { return '<option value="' + k + '">' + esc(C.FAMILIES[k].label) + "</option>"; }).join("");
    sec.innerHTML = '<div class="panel"><h2>Copula mixed model (CopulaREMADA)</h2>' +
      '<p class="hint">Models sensitivity and specificity of each study as a bivariate distribution with a copula, instead of a bivariate normal on the logit scale. Uses the current studies in the input above. Fits the same 15 x 15 Gauss-Legendre approximation as the R package, then checks likelihood and curvature with finer rules. Failed checks withhold uncertainty and information criteria and flag the estimates as approximate.</p>' +
      '<label>Margins <select id="cop-margin"><option value="beta">Beta</option><option value="norm">Logit-normal</option></select></label> ' +
      '<label>Copula <select id="cop-family">' + fam + "</select></label> " +
      '<button type="button" id="cop-run">Fit copula model</button> <button type="button" id="cop-r" disabled>Download R script</button>' +
      '<div id="cop-result" aria-live="polite"></div></div>';
    main.appendChild(sec);
    var out = sec.querySelector("#cop-result"), last = null, rbtn = sec.querySelector("#cop-r");
    function data() {
      if (!window.__almDtaGlmmReadInputs) throw new Error("The main input parser is unavailable.");
      var L = window.__almDtaGlmmReadInputs();
      if (L.issues.length) throw new Error(L.issues.join('\n'));
      var d = { TP: [], FN: [], FP: [], TN: [] };
      L.studies.forEach(function (s) { d.TP.push(s.tp); d.FN.push(s.fn); d.FP.push(s.fp); d.TN.push(s.tn); });
      return d;
    }
    sec.querySelector("#cop-run").addEventListener("click", function () {
      out.textContent = ""; last = null; rbtn.disabled = true;
      try {
        var d = data(), m = sec.querySelector("#cop-margin").value, fm = sec.querySelector("#cop-family").value;
        var fam = C.FAMILIES[fm];
        var fit = C.fit(d, m, fm), rows = fit.names.map(function (n, i) { return "<tr><th scope=\"row\">" + esc(n) + "</th><td>" + f4(fit.par[i]) + "</td><td>" + (fit.se && fit.se[i] != null ? f4(fit.se[i]) : "n/a") + "</td></tr>"; }).join("");
        out.innerHTML = (fit.warning ? '<p class="msg warn" id="cop-quadrature">' + esc(fit.warning) + '</p>' : '') +
          '<table id="cop-table"><caption>' + (fit.warning ? 'Approximate fit: ' : '') + esc(fam.label) + " copula, " + (m === "beta" ? "beta" : "logit-normal") + " margins, " + fit.k + " studies</caption><thead><tr><th scope=\"col\">Parameter</th><th scope=\"col\">Estimate</th><th scope=\"col\">SE (Hessian)</th></tr></thead><tbody>" + rows +
          "<tr><th scope=\"row\">Copula parameter</th><td>" + f4(fit.copulaParameter) + "</td><td></td></tr></tbody></table>" +
          '<p class="hint" id="cop-fit">' + (fit.warning ? 'Approximate log-likelihood ' : 'Log-likelihood ') + f4(fit.logLik) + "; AIC " + f4(fit.AIC) + "; BIC " + f4(fit.BIC) + ". " + (m === "norm" ? "With logit-normal margins the first two rows are medians of the study sensitivity and specificity. " : "") + (fit.quadrature.converged ? "Local quadrature check passed through " + fit.quadrature.checkedNodes + " x " + fit.quadrature.checkedNodes + " nodes. A different copula can be compared by AIC." : "") + "</p>" +
          (fit.signMismatch ? '<p class="msg warn" id="cop-warn">The fitted Kendall tau (' + f4(fit.par[4]) + ') has the opposite sign to the dependence this copula is built for (' + esc(fam.label) + '). R allows it and so does this page, but the fit is not a Clayton-type fit in the usual sense: choose a copula of matching sign.</p>' : "") +
          (fit.atLimit ? '<p class="msg warn" id="cop-limit">An estimate is at the limit of its range (a probability or variance factor near 0 or 1, or Kendall tau near plus or minus 0.95), so standard errors are not given.</p>' : "");
        last = { fit: fit, data: d }; window.__almDtaCopula = last; rbtn.disabled = false;
      } catch (e) { window.__almDtaCopula = null; out.textContent = e.message; }
    });
    rbtn.addEventListener("click", function () {
      if (!last) return;
      var d = last.data, m = last.fit.margin, fm = last.fit.family, q = { bvn: "qcondbvn", cln: "qcondcln", cln90: "qcondcln90", cln180: "qcondcln180", cln270: "qcondcln270", frk: "qcondfrk" }[fm];
      var t = { bvn: "tau2par.bvn", cln: "tau2par.cln", cln90: "tau2par.cln90", cln180: "tau2par.cln180", cln270: "tau2par.cln270", frk: "tau2par.frk" }[fm];
      var v = function (a) { return "c(" + a.join(", ") + ")"; };
      var txt = ["# Copula mixed model for diagnostic test accuracy (Nikoloulopoulos 2015), as run on the allmeta page dta-glmm.",
        last.fit.warning ? 'warning(' + JSON.stringify(last.fit.warning) + ')' : '# Local quadrature check passed through ' + last.fit.quadrature.checkedNodes + ' x ' + last.fit.quadrature.checkedNodes + ' nodes on the page.',
        "library(CopulaREMADA)", "gl <- gauss.quad.prob(15, \"uniform\"); mgrid <- meshgrid(gl$n, gl$n)",
        "TP <- " + v(d.TP), "FN <- " + v(d.FN), "FP <- " + v(d.FP), "TN <- " + v(d.TN),
        "est <- CopulaREMADA." + m + "(TP, FN, FP, TN, gl, mgrid, " + q + ", " + t + ")", "est$estimate; est$minimum   # page: " + last.fit.par.join(", ") + "; " + last.fit.negLogLik,
        "# nlm can stop before the optimum (check est$code); the page's optimiser is Nelder-Mead with restarts."].join("\n") + "\n";
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain;charset=utf-8" })); a.download = "dta-copula-CopulaREMADA.R";
      document.body.appendChild(a); a.click(); a.remove();
    });
    ["#cop-margin", "#cop-family"].forEach(function (sel) { sec.querySelector(sel).addEventListener("change", function () { if (last) { last = null; window.__almDtaCopula = null; rbtn.disabled = true; out.textContent = "Margins or copula changed. Fit the copula model again."; } }); });
    function invalidate() {
      if (last) { last = null; window.__almDtaCopula = null; rbtn.disabled = true; out.textContent = "Inputs changed. Fit the copula model again."; }
    }
    document.addEventListener('dta-inputs-changed', invalidate);
    ["input", "change"].forEach(function (ev) { document.addEventListener(ev, function (e) { if (e.target && e.target.closest && (e.target.closest("[aria-label=Inputs]") || e.target.id === 'f-example')) invalidate(); }); });
  }
  if (document.readyState !== "loading") build(); else document.addEventListener("DOMContentLoaded", build);
})();
