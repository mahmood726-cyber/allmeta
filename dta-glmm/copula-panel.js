/* Panel "Copula mixed model" for the dta-glmm page (CopulaREMADA, Nikoloulopoulos 2015).
 * Uses the studies of the last analysis shown on the page (window.__almDtaGlmm). Self-mounting;
 * the panel's own inputs are kept out of the page's saved state (data-alm-noautosave). */
(function () {
  "use strict";
  var C = window.DtaCopula;
  if (!C) return;
  var workerURL = new URL('copula-worker.js', document.currentScript.src);
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function f4(x) { return x == null || !isFinite(x) ? "n/a" : String(Number(x.toPrecision(5))); }
  function build() {
    var main = document.querySelector("main") || document.body, sec = document.createElement("section");
    sec.id = "copula-panel"; sec.setAttribute("aria-label", "Copula mixed model"); sec.setAttribute("data-alm-noautosave", "");
    var fam = Object.keys(C.FAMILIES).map(function (k) { return '<option value="' + k + '">' + esc(C.FAMILIES[k].label) + "</option>"; }).join("");
    sec.innerHTML = '<div class="panel"><h2>Copula mixed model (CopulaREMADA)</h2>' +
      '<p class="hint">Models sensitivity and specificity of each study as a bivariate distribution with a copula, instead of a bivariate normal on the logit scale. Uses the studies of the analysis above. Fitted by maximum likelihood with the same 15 x 15 Gauss-Legendre rule as the R package for paired outcomes and corrected marginal integration for one-outcome studies.</p>' +
      '<label>Margins <select id="cop-margin"><option value="beta">Beta</option><option value="norm">Logit-normal</option></select></label> ' +
      '<label>Copula <select id="cop-family">' + fam + "</select></label> " +
      '<button type="button" id="cop-run">Fit copula model</button> <button type="button" id="cop-cancel" disabled>Cancel fit</button> <button type="button" id="cop-r" disabled>Download R comparator</button>' +
      '<p class="hint" id="cop-export-note">The R download runs the original CopulaREMADA package as a comparator. It omits this panel’s one-outcome marginal-integration correction and Frank stabilization, so it can evaluate a different likelihood even at the same parameters.</p>' +
      '<div id="cop-result" aria-live="polite"></div></div>';
    main.appendChild(sec);
    var out = sec.querySelector("#cop-result"), last = null, rbtn = sec.querySelector("#cop-r");
    var run = sec.querySelector("#cop-run"), cancel = sec.querySelector("#cop-cancel"), pending = null;
    function stop() {
      if (pending) { pending.worker.terminate(); clearTimeout(pending.timer); pending = null; }
      run.disabled = false; cancel.disabled = true;
    }
    function invalidate(message) {
      if (!last && !pending) return;
      stop();
      last = null; window.__almDtaCopula = null; rbtn.disabled = true; out.textContent = message;
    }
    function data() {
      var L = window.__almDtaGlmm;
      if (!L || !L.studies) throw new Error("Run the analysis above first; the copula model uses the same studies.");
      if (L.rawInput !== document.getElementById("f-data").value ||
          L.opts.nAGQ !== +document.getElementById("f-nagq").value || L.opts.level !== +document.getElementById("f-level").value)
        throw new Error("Inputs changed. Run the analysis and fit the copula model again.");
      var d = { TP: [], FN: [], FP: [], TN: [] };
      L.studies.forEach(function (s) { d.TP.push(s.tp); d.FN.push(s.fn); d.FP.push(s.fp); d.TN.push(s.tn); });
      return d;
    }
    cancel.addEventListener("click", function () { invalidate("Copula fit cancelled. No estimates were returned."); });
    run.addEventListener("click", function () {
      stop();
      out.textContent = ""; last = null; window.__almDtaCopula = null; rbtn.disabled = true;
      try {
        var d = data(), m = sec.querySelector("#cop-margin").value, fm = sec.querySelector("#cop-family").value;
        var fam = C.FAMILIES[fm];
        var analysis = window.__almDtaGlmm;
        var job = { worker: new Worker(workerURL), timer: null };
        pending = job; run.disabled = true; cancel.disabled = false;
        out.textContent = "Fitting copula model (30-second time limit)...";
        job.timer = setTimeout(function () {
          if (pending === job) invalidate("Copula fit exceeded its time limit. No estimates were returned.");
        }, 30000);
        job.worker.onerror = function (event) {
          event.preventDefault();
          if (pending === job) invalidate("Copula worker failed. No estimates were returned; retry the fit.");
        };
        job.worker.onmessage = function (event) {
          if (pending !== job) return;
          try {
            data();
            if (analysis !== window.__almDtaGlmm || m !== sec.querySelector("#cop-margin").value || fm !== sec.querySelector("#cop-family").value)
              throw new Error("Inputs or analysis changed. Fit the copula model again.");
            if (event.data.error) throw new Error(event.data.error);
            var fit = event.data.fit, rows = fit.names.map(function (n, i) { return "<tr><th scope=\"row\">" + esc(n) + "</th><td>" + f4(fit.par[i]) + "</td><td>" + (fit.se && fit.se[i] != null ? f4(fit.se[i]) : "n/a") + "</td></tr>"; }).join("");
            out.innerHTML = '<table id="cop-table"><caption>' + esc(fam.label) + " copula, " + (m === "beta" ? "beta" : "logit-normal") + " margins, " + fit.k + " studies</caption><thead><tr><th scope=\"col\">Parameter</th><th scope=\"col\">Estimate</th><th scope=\"col\">SE (Hessian)</th></tr></thead><tbody>" + rows +
              "<tr><th scope=\"row\">Copula parameter</th><td>" + f4(fit.copulaParameter) + "</td><td></td></tr></tbody></table>" +
              '<p class="hint" id="cop-fit">Log-likelihood ' + f4(fit.logLik) + "; AIC " + f4(fit.AIC) + "; BIC " + f4(fit.BIC) + " (BIC with n = " + fit.k + " studies; the BIC of the binomial-normal model at the top of this page counts rows, as R lme4, so the two are not comparable). " + (m === "norm" ? "With logit-normal margins the first two rows are medians of the study sensitivity and specificity. " : "") + "A different copula can be compared by AIC.</p>" +
              (fit.quadratureCheck && fit.quadratureCheck.flagged ? '<p class="msg warn" id="cop-quad">Quadrature check: the 15-point rule (the one R CopulaREMADA uses) is not accurate for these data. At the estimates above, ' + fit.quadratureCheck.nodes + ' points per dimension give a log-likelihood of ' + f4(fit.quadratureCheck.logLik) + ', against ' + f4(fit.logLik) + ' reported (difference ' + f4(fit.quadratureCheck.difference) + '). This happens with large studies. The estimates, the AIC and a comparison of copulas by AIC can be off by a similar amount; the binomial-normal model at the top of this page uses adaptive quadrature and is not affected.</p>' : "") +
              (fit.signMismatch ? '<p class="msg warn" id="cop-warn">The fitted Kendall tau (' + f4(fit.par[4]) + ') has the opposite sign to the dependence this copula is built for (' + esc(fam.label) + '). R allows it and so does this page, but the fit is not a Clayton-type fit in the usual sense: choose a copula of matching sign.</p>' : "") +
              (fit.atLimit ? '<p class="msg warn" id="cop-limit">An estimate is at the limit of its range (a probability or variance factor near 0 or 1, or Kendall tau near plus or minus 0.95), so standard errors are not given.</p>' : "");
            last = { fit: fit, data: d }; window.__almDtaCopula = last; rbtn.disabled = false;
          } catch (e) { last = null; window.__almDtaCopula = null; rbtn.disabled = true; out.textContent = e.message; }
          stop();
        };
        job.worker.postMessage({ data: d, margin: m, family: fm });
      } catch (e) { stop(); window.__almDtaCopula = null; out.textContent = e.message; }
    });
    rbtn.addEventListener("click", function () {
      if (!last) return;
      try { data(); } catch (e) { invalidate(e.message); return; }
      var d = last.data, m = last.fit.margin, fm = last.fit.family, q = { bvn: "qcondbvn", cln: "qcondcln", cln90: "qcondcln90", cln180: "qcondcln180", cln270: "qcondcln270", frk: "qcondfrk" }[fm];
      var t = { bvn: "tau2par.bvn", cln: "tau2par.cln", cln90: "tau2par.cln90", cln180: "tau2par.cln180", cln270: "tau2par.cln270", frk: "tau2par.frk" }[fm];
      var v = function (a) { return "c(" + a.join(", ") + ")"; };
      var txt = ["# Original CopulaREMADA comparator (Nikoloulopoulos 2015); not a reproduction of the page analysis.",
        "# Omits the page's one-outcome marginal-integration correction and Frank conditional-quantile stabilization.",
        "# The likelihood can differ even at identical parameters, before optimization.",
        "# Page estimates and NLL below are for context only, not expected matching output.", "library(CopulaREMADA)", "gl <- gauss.quad.prob(15, \"uniform\"); mgrid <- meshgrid(gl$n, gl$n)",
        "TP <- " + v(d.TP), "FN <- " + v(d.FN), "FP <- " + v(d.FP), "TN <- " + v(d.TN),
        "est <- CopulaREMADA." + m + "(TP, FN, FP, TN, gl, mgrid, " + q + ", " + t + ")", "est$estimate; est$minimum   # corrected page estimates and NLL (context only): " + last.fit.par.join(", ") + "; " + last.fit.negLogLik,
        "# nlm can stop before the optimum (check est$code); the page's optimiser is Nelder-Mead with restarts."].join("\n") + "\n";
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain;charset=utf-8" })); a.download = "dta-copula-CopulaREMADA-comparator.R";
      document.body.appendChild(a); a.click(); a.remove();
    });
    ["#cop-margin", "#cop-family"].forEach(function (sel) { sec.querySelector(sel).addEventListener("change", function () { invalidate("Margins or copula changed. Fit the copula model again."); }); });
    ["input", "change"].forEach(function (ev) { document.addEventListener(ev, function (e) { if (e.target && e.target.closest && e.target.closest("[aria-label=Inputs]")) invalidate("Inputs changed. Run the analysis and fit the copula model again."); }); });
    document.addEventListener("dta-glmm-analysis", function () { invalidate("Analysis changed. Fit the copula model again."); });
  }
  if (document.readyState !== "loading") build(); else document.addEventListener("DOMContentLoaded", build);
})();
