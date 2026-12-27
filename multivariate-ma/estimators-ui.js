/* multivariate-ma/estimators-ui.js — renders the "Estimators, study-specific estimates and residuals" panel from
 * multivariate-ma/estimators.js. Values are read from the page's existing studies and REML fit; nothing displayed
 * elsewhere on the page changes. window._almLastMvEstimators() returns the values behind the tables. */
(function () {
  "use strict";
  function el(id) { return document.getElementById(id); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  // Location and scale numbers: plus.js locs (fixed decimals, or 4 significant digits when fixed would show (nearly) nothing).
  function L(xs, d) { return window.AlmMvPlus && window.AlmMvPlus.fmt && window.AlmMvPlus.fmt.locs ? window.AlmMvPlus.fmt.locs(xs, d) : xs.map(function (x) { return fmt(x, d); }); }
  function one(x, d) { return L([x], d)[0]; }
  function ciT(m, lo, hi, d) { var v = L([m, lo, hi], d); return v[0] + " [" + v[1] + ", " + v[2] + "]"; }
  function fmtP(p) { return (typeof p === "number" && isFinite(p)) ? (p < 1e-4 ? "< 0.0001" : p.toFixed(4)) : "—"; }
  var NAMES = { REML: "REML (page fit)", ML: "Maximum likelihood (ML)", MM: "Method of moments (multivariate DerSimonian-Laird)", VC: "Variance components (VC)" };
  var state = { parsed: null, fit: null, result: null };
  window._almLastMvEstimators = function () { return state.result; };

  function row(body, cells, header) {
    var tr = document.createElement("tr");
    cells.forEach(function (c, j) { var td = document.createElement(j === 0 && header ? "th" : "td"); if (j === 0 && header) td.setAttribute("scope", "row"); td.textContent = c; tr.appendChild(td); });
    body.appendChild(tr);
  }
  function clear() { ["est-g-body", "est-mu-body", "est-blup-body", "est-res-body"].forEach(function (id) { el(id).innerHTML = ""; }); var q = el("est-blup-se-ratio"); if (q) q.textContent = ""; }
  function note(m, e) { return window.AlmMvEstimators.describe(m, e); }
  function render() {
    var status = el("est-status"), fnote = el("est-floor-note"); clear(); state.result = null; fnote.textContent = ""; fnote.hidden = true;
    var parsed = state.parsed, f = state.fit;
    if (!parsed || !f) { status.textContent = "No fitted model (enter at least two complete studies)."; el("est-level").removeAttribute("aria-invalid"); return; }
    var inp = el("est-level"), r;
    // A numerical failure inside compute must not leave the previous results on show (Codex #810): it is a refusal.
    try { r = window.AlmMvEstimators.compute(parsed.rows, f, inp.value); } catch (err) { r = { status: "refused", reason: "numerical failure (" + (err && err.message || err) + ")" }; }
    if (r.status !== "ok") { status.textContent = "Refused: " + r.reason; if (/^Confidence level/.test(r.reason)) inp.setAttribute("aria-invalid", "true"); else inp.removeAttribute("aria-invalid"); return; }
    inp.removeAttribute("aria-invalid");
    state.result = r;
    var o = parsed.outcomes, lv = String(r.level);
    status.textContent = "k = " + r.k + " studies; level " + lv + "%.";
    fnote.textContent = window.AlmMvEstimators.floorNote(r); fnote.hidden = fnote.textContent === "";
    Array.prototype.forEach.call(document.querySelectorAll(".est-lv"), function (s) { s.textContent = lv; });
    var gb = el("est-g-body"), mb = el("est-mu-body");
    var FLOOR = Math.sqrt(Number.EPSILON); // moments and VC raise a zero variance to this (as mvmeta)
    ["REML", "ML", "MM", "VC"].forEach(function (m) {
      var e = r.estimators[m];
      if (e.status !== "ok") { row(gb, [NAMES[m], "Refused: " + e.reason, "", "", "", ""], true); return; }
      // No correlation beside a between-study variance that is zero to rounding (REML: the page fit's own verdict).
      var noRho = (m === "REML" && f.rho === null) || (e.floored > 0 && [0, 1].some(function (j) { return e.G[j][j] <= FLOOR * (1 + 1e-6); })) || (window.AlmMvPlus && window.AlmMvPlus.rhoUndefined(e.G, window.AlmMvPlus.meanWithin(parsed.rows)));
      row(gb, [NAMES[m], one(e.G[0][0], 6), one(e.G[1][1], 6), e.G[0][1] === 0 ? "0" : one(e.G[0][1], 6), noRho ? "—" : fmt(e.rho, 4), note(m, e)], true);
      [0, 1].forEach(function (j) { row(mb, [NAMES[m] + ": " + o[j], ciT(e.mu[j], e.lo[j], e.hi[j], 4), one(e.se[j], 4), fmt(e.z[j], 3), fmtP(e.p[j])], true); });
    });
    var sel = el("est-blup-method").value, e = r.estimators[sel], bb = el("est-blup-body");
    // Each column is formatted as one group, so a column keeps one notation.
    var col = function (get, d) { return L(parsed.rows.map(function (_, i) { return get(i); }), d); };
    var ratioEl = el("est-blup-se-ratio");
    if (e && e.status === "ok") {
      // mvmeta/mixmeta's BLUP standard errors relative to those shown, for these data (smallest and largest ratio).
      var rr = []; e.blup.forEach(function (b) { [0, 1].forEach(function (j) { if (b.seR && b.se[j] > 0 && isFinite(b.seR[j] / b.se[j])) rr.push(b.seR[j] / b.se[j]); }); });
      if (ratioEl && rr.length) {
        var rmin = Math.min.apply(null, rr), rmax = Math.max.apply(null, rr), f2 = function (x) { return x.toFixed(2); };
        // The R packages' value is usually the wider one, not always: count the values for which it is the narrower one.
        var below = rr.filter(function (x) { return x < 0.995; }).length;
        ratioEl.textContent = "For these data and this estimator, the mvmeta and mixmeta standard errors would be " + (f2(rmin) === f2(rmax) ? f2(rmax) : f2(rmin) + " to " + f2(rmax)) + " times those shown" +
          (below ? " (below 1, that is narrower than shown, for " + below + " of the " + rr.length + " values)." : ".");
      }
      var C = [0, 1].map(function (j) {
        var pi = L(e.blup.map(function (b) { return b.lo[j]; }).concat(e.blup.map(function (b) { return b.hi[j]; })), 4), k = e.blup.length;
        return { b: col(function (i) { return e.blup[i].blup[j]; }, 4), bs: col(function (i) { return e.blup[i].se[j]; }, 4), lo: pi.slice(0, k), hi: pi.slice(k),
          d: col(function (i) { return e.ranef[i].dev[j]; }, 4), ds: col(function (i) { return e.ranef[i].se[j]; }, 4) };
      }), cov = col(function (i) { return e.blup[i].cov; }, 6);
      parsed.rows.forEach(function (s, i) {
        var cells = [s.label];
        [0, 1].forEach(function (j) { var c = C[j]; cells.push(c.b[i] + " (" + c.bs[i] + ")", "[" + c.lo[i] + ", " + c.hi[i] + "]", c.d[i] + " (" + c.ds[i] + ")"); });
        cells.push(cov[i]); row(bb, cells, true);
      });
    }
    else row(bb, ["Estimator refused: " + (e ? e.reason : ""), "", "", "", "", "", "", ""], true);
    var rb = el("est-res-body"), q = r.resid, raw = [0, 1].map(function (j) { return col(function (i) { return q.raw[i][j]; }, 4); });
    parsed.rows.forEach(function (s, i) {
      row(rb, [s.label, raw[0][i], fmt(q.pearson[i][0], 3), fmt(q.std[i][0], 3), raw[1][i], fmt(q.pearson[i][1], 3), fmt(q.std[i][1], 3), fmt(q.X2[i], 3)], true);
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
