/* multivariate-ma/estimators-ui.js — renders the "Estimators, study-specific estimates and residuals" panel from
 * multivariate-ma/estimators.js. Values are read from the page's existing studies and REML fit; nothing displayed
 * elsewhere on the page changes. window._almLastMvEstimators() returns the values behind the tables. */
(function () {
  "use strict";
  function el(id) { return document.getElementById(id); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  function fmtP(p) { return (typeof p === "number" && isFinite(p)) ? (p < 1e-4 ? "< 0.0001" : p.toFixed(4)) : "—"; }
  var NAMES = { REML: "REML (page fit)", ML: "Maximum likelihood (ML)", MM: "Method of moments (multivariate DerSimonian-Laird)", VC: "Variance components (VC)" };
  var state = { parsed: null, fit: null, result: null };
  window._almLastMvEstimators = function () { return state.result; };

  function row(body, cells, header) {
    var tr = document.createElement("tr");
    cells.forEach(function (c, j) { var td = document.createElement(j === 0 && header ? "th" : "td"); if (j === 0 && header) td.setAttribute("scope", "row"); td.textContent = c; tr.appendChild(td); });
    body.appendChild(tr);
  }
  function clear() { ["est-g-body", "est-mu-body", "est-blup-body", "est-res-body"].forEach(function (id) { el(id).innerHTML = ""; }); }
  function note(m, e) {
    if (m === "REML") return e.logLik != null ? "logLik " + fmt(e.logLik, 4) : "";
    if (m === "ML") return "logLik " + fmt(e.logLik, 4);
    var s = "negative eigenvalues set to sqrt(eps): " + e.negeigen;
    if (m === "VC") s += "; iterations " + e.niter + (e.converged ? ", converged" : ", NOT converged (maximum 100 reached)");
    return s;
  }
  function render() {
    var status = el("est-status"); clear(); state.result = null;
    var parsed = state.parsed, f = state.fit;
    if (!parsed || !f) { status.textContent = "No fitted model (enter at least two complete studies)."; el("est-level").removeAttribute("aria-invalid"); return; }
    var inp = el("est-level"), r = window.AlmMvEstimators.compute(parsed.rows, f, inp.value);
    if (r.status !== "ok") { status.textContent = "Refused: " + r.reason; if (/^Confidence level/.test(r.reason)) inp.setAttribute("aria-invalid", "true"); else inp.removeAttribute("aria-invalid"); return; }
    inp.removeAttribute("aria-invalid");
    state.result = r;
    var o = parsed.outcomes, lv = String(r.level);
    status.textContent = "k = " + r.k + " studies; level " + lv + "%.";
    Array.prototype.forEach.call(document.querySelectorAll(".est-lv"), function (s) { s.textContent = lv; });
    var gb = el("est-g-body"), mb = el("est-mu-body");
    ["REML", "ML", "MM", "VC"].forEach(function (m) {
      var e = r.estimators[m];
      if (e.status !== "ok") { row(gb, [NAMES[m], "Refused: " + e.reason, "", "", "", ""], true); return; }
      row(gb, [NAMES[m], fmt(e.G[0][0], 6), fmt(e.G[1][1], 6), fmt(e.G[0][1], 6), fmt(e.rho, 4), note(m, e)], true);
      [0, 1].forEach(function (j) { row(mb, [NAMES[m] + ": " + o[j], fmt(e.mu[j], 4) + " [" + fmt(e.lo[j], 4) + ", " + fmt(e.hi[j], 4) + "]", fmt(e.se[j], 4), fmt(e.z[j], 3), fmtP(e.p[j])], true); });
    });
    var sel = el("est-blup-method").value, e = r.estimators[sel], bb = el("est-blup-body");
    if (e && e.status === "ok") parsed.rows.forEach(function (s, i) {
      var b = e.blup[i], d = e.ranef[i];
      row(bb, [s.label, fmt(b.blup[0], 4) + " (" + fmt(b.se[0], 4) + ")", "[" + fmt(b.lo[0], 4) + ", " + fmt(b.hi[0], 4) + "]", fmt(d.dev[0], 4) + " (" + fmt(d.se[0], 4) + ")",
        fmt(b.blup[1], 4) + " (" + fmt(b.se[1], 4) + ")", "[" + fmt(b.lo[1], 4) + ", " + fmt(b.hi[1], 4) + "]", fmt(d.dev[1], 4) + " (" + fmt(d.se[1], 4) + ")", fmt(b.cov, 6)], true);
    });
    else row(bb, ["Estimator refused: " + (e ? e.reason : ""), "", "", "", "", "", "", ""], true);
    var rb = el("est-res-body"), q = r.resid;
    parsed.rows.forEach(function (s, i) {
      row(rb, [s.label, fmt(q.raw[i][0], 4), fmt(q.pearson[i][0], 3), fmt(q.std[i][0], 3), fmt(q.raw[i][1], 4), fmt(q.pearson[i][1], 3), fmt(q.std[i][1], 3), fmt(q.X2[i], 3)], true);
    });
  }
  function update(parsed, fit) { state.parsed = parsed || null; state.fit = fit || null; render(); }
  el("est-level").addEventListener("input", render);
  el("est-blup-method").addEventListener("change", render);
  el("est-dl-r").addEventListener("click", function () {
    if (!state.result || !state.parsed || !window.AlmMvPage) return;
    window.AlmMvPage.download("multivariate-ma-estimators.R", new Blob([window.AlmMvEstimators.rScript(state.parsed.rows, state.result.level, state.result)], { type: "text/plain" }));
  });
  el("est-dl-json").addEventListener("click", function () {
    if (!state.result || !window.AlmMvPage) return;
    window.AlmMvPage.download("multivariate-ma-estimators.json", new Blob([JSON.stringify(Object.assign({ _schema: "multivariate-ma-estimators-v1", outcomes: state.parsed.outcomes, labels: state.parsed.rows.map(function (s) { return s.label; }) }, state.result), null, 2)], { type: "application/json" }));
  });
  window.AlmMvEstimatorsUI = { update: update, render: render, fmt: fmt, fmtP: fmtP };
  if (window.AlmMvPage) { var c = window.AlmMvPage.current(); update(c.parsed, c.fit); }
})();
