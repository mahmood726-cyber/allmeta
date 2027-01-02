/* multivariate-ma/translate-ui.js — renders the panel "If a treatment changes outcome 1 by x, what happens to outcome 2?" from
 * multivariate-ma/translate.js. Reads the page's current studies and REML fit; changes no other result on the page.
 * window._almLastMvTranslate() returns the values behind the table (null when nothing is shown). */
(function () {
  "use strict";
  function el(id) { return document.getElementById(id); }
  function loc(xs) { return window.AlmMvPlus.fmt.locs(xs, 3); }
  function iv(a) { var v = loc(a); return v[0] + " to " + v[1]; }
  var state = { parsed: null, fit: null, result: null }, own = false;      // own: the reader has typed a value of x
  window._almLastMvTranslate = function () { return state.result; };

  function row(body, cells) {
    var tr = document.createElement("tr");
    cells.forEach(function (c, j) { var td = document.createElement(j ? "td" : "th"); if (!j) td.setAttribute("scope", "row"); td.textContent = c; tr.appendChild(td); });
    body.appendChild(tr);
  }
  // The same question with one within-study correlation for all studies (the paper asks for this check when correlations are not reported).
  function sensitivity(parsed, x, level) {
    return [0, 0.3, 0.5, 0.7].map(function (r) {
      var rows = parsed.rows.map(function (s) { return { y: s.y, v: s.v, cov: r * Math.sqrt(s.v[0]) * Math.sqrt(s.v[1]) }; }), q;
      try { q = window.AlmMvTranslate.compute(rows, window.AlmMultivariate.fit(rows.map(function (s) { return { y: s.y, S: [[s.v[0], s.cov], [s.cov, s.v[1]]] }; })), { x: x, level: level, check: false }); }
      catch (e) { q = { status: "refused", reason: String(e && e.message || e) }; }
      q.rw = r; return q;
    });
  }
  function render() {
    var ans = el("tr-answer"), warn = el("tr-warn"), body = el("tr-body"), sens = el("tr-sens-body"), inX = el("tr-x"), inL = el("tr-level");
    ans.textContent = ""; warn.textContent = ""; body.innerHTML = ""; sens.innerHTML = ""; state.result = null;
    inX.removeAttribute("aria-invalid"); inL.removeAttribute("aria-invalid");
    var parsed = state.parsed, f = state.fit;
    if (!parsed || !f) { ans.textContent = "No fitted model for the current data."; return; }
    var o1 = parsed.outcomes[0], o2 = parsed.outcomes[1], num = window.AlmMvInput.number;
    if (!own) inX.value = String(Number(f.mu[0].toPrecision(2)));
    var x = num(inX.value), level = num(inL.value), r;
    try { r = window.AlmMvTranslate.compute(parsed.rows, f, { x: x, level: level }); } catch (e) { r = { status: "refused", reason: "Numerical failure (" + (e && e.message || e) + ")." }; }
    if (r.status !== "ok") {
      ans.textContent = "Not computed: " + r.reason;
      if (!isFinite(x)) inX.setAttribute("aria-invalid", "true"); else if (/^The level/.test(r.reason)) inL.setAttribute("aria-invalid", "true");
      return;
    }
    state.result = r;
    var lv = String(r.level) + "%", m = loc([r.mean, r.ci[0], r.ci[1]]);
    ans.textContent = "If a treatment changes " + o1 + " by " + String(r.x) + ", " + o2 + " is expected to change by " + m[0] + " (" + lv + " confidence interval " + m[1] + " to " + m[2] + "). In a new study with that true effect on " + o1 +
      ", the true effect on " + o2 + " would lie between " + loc(r.pi)[0] + " and " + loc(r.pi)[1] + " (" + lv + " prediction interval).";
    var w = [];
    if (r.t11Unclear) w.push("These studies do not show that the true effects on " + o1 + " differ from each other. The slope is then hardly determined: do not rely on this answer.");
    if (r.x < r.xRange[0] || r.x > r.xRange[1]) w.push(String(r.x) + " is outside the effects seen in these studies (" + iv(r.xRange) + "): this is extrapolation.");
    if (r.k < 10) w.push("Only " + r.k + " studies: in simulations with 5 to 7 studies the slope could be far off in either direction.");
    if (!(r.s2 > 1e-8 * f.G[1][1])) w.push("The estimated spread of " + o2 + " around the line is zero, which small numbers of studies often give by chance. It is not proof of a perfect relation.");
    warn.textContent = w.join(" ");
    var e = loc([r.eta, r.etaCI[0], r.etaCI[1]]);
    row(body, ["Expected change in " + o2, m[0], m[1] + " to " + m[2] + " (confidence)"]);
    row(body, ["True effect on " + o2 + " in a new study", m[0], iv(r.pi) + " (prediction)"]);
    row(body, ["Slope η: change in " + o2 + " per 1 unit of " + o1, e[0], e[1] + " to " + e[2] + " (confidence)"]);
    row(body, ["Share of between-study variance in " + o2 + " explained (R²)", r.r2 === null ? "—" : r.r2.toFixed(2), "—"]);
    row(body, ["For comparison: interval printed in the paper", m[0], iv(r.paper) + " (ignores estimation error)"]);
    renderSensitivity();
  }
  // Four refits: only when the reader has the section open.
  function renderSensitivity() {
    var r = state.result, sens = el("tr-sens-body"); sens.innerHTML = "";
    if (!r || !el("tr-sens").open) return;
    r.sensitivity = sensitivity(state.parsed, r.x, r.level);
    r.sensitivity.forEach(function (q) {
      if (q.status !== "ok") { row(sens, [String(q.rw), "Not computed: " + q.reason, "—", "—"]); return; }
      row(sens, [String(q.rw), loc([q.eta])[0], loc([q.mean])[0], iv(q.ci)]);
    });
  }
  function update(parsed, fit) { state.parsed = parsed || null; state.fit = fit || null; render(); }
  el("tr-x").addEventListener("input", function () { own = true; render(); });
  el("tr-level").addEventListener("input", render);
  el("tr-sens").addEventListener("toggle", renderSensitivity);
  el("tr-reset").addEventListener("click", function () { own = false; render(); });
  window.AlmMvTranslateUI = { update: update, render: render };
  if (window.AlmMvPage) { var c = window.AlmMvPage.current(); update(c.parsed, c.fit); }
})();
