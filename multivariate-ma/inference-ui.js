/* multivariate-ma/inference-ui.js — renders the "Heterogeneity, fit statistics and further inference" panel
 * from multivariate-ma/inference.js. Values are read from the page's existing fit; nothing already displayed
 * elsewhere on the page changes. window._almLastMvInference() returns the values behind the tables. */
(function () {
  "use strict";
  function el(id) { return document.getElementById(id); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  // Location and scale numbers: plus.js locs (fixed decimals, or 4 significant digits when fixed would show (nearly) nothing).
  function L(xs, d) { return window.AlmMvPlus && window.AlmMvPlus.fmt && window.AlmMvPlus.fmt.locs ? window.AlmMvPlus.fmt.locs(xs, d) : xs.map(function (x) { return fmt(x, d); }); }
  function one(x, d) { return L([x], d)[0]; }
  function ciT(m, lo, hi, d) { var v = L([m, lo, hi], d); return v[0] + " [" + v[1] + ", " + v[2] + "]"; }
  function pair(lo, hi, d) { var v = L([lo, hi], d); return "[" + v[0] + ", " + v[1] + "]"; }
  function fmtP(p) { return (typeof p === "number" && isFinite(p)) ? (p < 1e-4 ? "< 0.0001" : p.toFixed(4)) : "—"; }
  var state = { parsed: null, fit: null, result: null };
  window._almLastMvInference = function () { return state.result; };

  function row(body, cells, header) {
    var tr = document.createElement("tr");
    cells.forEach(function (c, j) { var td = document.createElement(j === 0 && header ? "th" : "td"); if (j === 0 && header) td.setAttribute("scope", "row"); td.textContent = c; tr.appendChild(td); });
    body.appendChild(tr);
  }
  function clear() {
    ["inf-het-body", "inf-fe-body", "inf-re-body", "inf-joint-body", "inf-fit-body"].forEach(function (id) { el(id).innerHTML = ""; });
  }
  function render() {
    var status = el("inf-status"); clear(); state.result = null;
    var parsed = state.parsed, f = state.fit;
    if (!parsed || !f) { status.textContent = "No fitted model (enter at least two complete studies)."; el("inf-level").removeAttribute("aria-invalid"); return; }
    var inp = el("inf-level"), L = inp.value, r;
    // A numerical failure inside compute must not leave the previous results on show (Codex #810): it is a refusal.
    try { r = window.AlmMvInference.compute(parsed.rows, f, L); } catch (err) { r = { status: "refused", reason: "numerical failure (" + (err && err.message || err) + ")" }; }
    if (r.status !== "ok") { status.textContent = "Refused: " + r.reason; if (/^Confidence level/.test(r.reason)) inp.setAttribute("aria-invalid", "true"); else inp.removeAttribute("aria-invalid"); return; }
    inp.removeAttribute("aria-invalid");
    state.result = r;
    var o = parsed.outcomes, lv = String(r.level);
    status.textContent = "k = " + r.k + " studies; confidence level " + lv + "%.";
    Array.prototype.forEach.call(document.querySelectorAll(".inf-lv"), function (s) { s.textContent = lv; });
    var hb = el("inf-het-body");
    ["Overall (both outcomes)", o[0], o[1]].forEach(function (name, j) { row(hb, [name, fmt(r.het.Q[j], 3), String(r.het.df[j]), fmtP(r.het.p[j]), fmt(r.het.I2[j], 1) + "%"], true); });
    var fb = el("inf-fe-body");
    [0, 1].forEach(function (j) { row(fb, [o[j], ciT(r.fe.mu[j], r.fe.lo[j], r.fe.hi[j], 4), one(r.fe.se[j], 4), fmt(r.fe.z[j], 3), fmtP(r.fe.p[j])], true); });
    var rb = el("inf-re-body");
    [0, 1].forEach(function (j) { row(rb, [o[j], ciT(r.re.mu[j], r.re.lo[j], r.re.hi[j], 4), pair(r.pi.lo[j], r.pi.hi[j], 4)], true); });
    var jb = el("inf-joint-body");
    row(jb, ["Omnibus Wald test (both means = 0)", "QM = " + fmt(r.omnibus.QM, 3) + ", df = " + r.omnibus.df + ", p = " + fmtP(r.omnibus.p)], true);
    row(jb, ["Contrast " + o[0] + " − " + o[1], ciT(r.contrast.est, r.contrast.lo, r.contrast.hi, 4) + ", SE " + one(r.contrast.se, 4) + ", z = " + fmt(r.contrast.z, 3) + ", p = " + fmtP(r.contrast.p)], true);
    row(jb, ["Correlation of pooled means (random effects)", fmt(r.re.cor, 4)], true);
    row(jb, ["Correlation of pooled means (common effect)", fmt(r.fe.cor, 4)], true);
    var sb = el("inf-fit-body"), s = r.fitstats;
    row(sb, [fmt(s.logLik, 4), fmt(s.deviance, 4), fmt(s.AIC, 4), fmt(s.BIC, 4), fmt(s.AICc, 4), String(s.parms), String(s.dfRes)]);
  }
  function update(parsed, fit) { state.parsed = parsed || null; state.fit = fit || null; render(); }
  el("inf-level").addEventListener("input", render);
  el("inf-dl-r").addEventListener("click", function () {
    if (!state.result || !state.parsed || !window.AlmMvPage) return;
    window.AlmMvPage.download("multivariate-ma-inference.R", new Blob([window.AlmMvInference.rScript(state.parsed.rows, state.result.level, state.fit)], { type: "text/plain" }));
  });
  el("inf-dl-json").addEventListener("click", function () {
    if (!state.result || !window.AlmMvPage) return;
    window.AlmMvPage.download("multivariate-ma-inference.json", new Blob([JSON.stringify(Object.assign({ _schema: "multivariate-ma-inference-v1", outcomes: state.parsed.outcomes }, state.result), null, 2)], { type: "application/json" }));
  });
  window.AlmMvInferenceUI = { update: update, render: render, fmt: fmt, fmtP: fmtP };
  if (window.AlmMvPage) { var c = window.AlmMvPage.current(); update(c.parsed, c.fit); }
})();
