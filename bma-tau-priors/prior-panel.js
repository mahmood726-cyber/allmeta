/* "Live prior sensitivity" panel for the BMA-across-tau-priors page: sliders for the tau prior and the effect prior, instant
 * posterior (shared/prior-sensitivity.js; no MCMC), a sensitivity curve and the prior scales at which the conclusion tips.
 * Reads the studies the page analysed (window.__almRCheckInputs) and refreshes after every Run BMA. */
(function () {
  "use strict";
  var S = window.AlmPriorSens, host = document.getElementById("psens-mount");
  if (!S || !host) return;
  var $ = function (id) { return document.getElementById(id); }, rows = null, base = null;
  function f(x, d) { return typeof x === "number" && isFinite(x) ? x.toFixed(d === undefined ? 3 : d) : "n/a"; }
  host.innerHTML =
    '<h2>Live prior sensitivity <span style="font-weight:400;font-size:.8rem">(instant, no sampling)</span></h2>' +
    '<p class="hint" style="font-size:.85rem">Move a slider and the posterior for the pooled effect updates at once. The model is the same as above (the effect is integrated out exactly, tau by quadrature), so this is exact up to numerical error, not a Monte Carlo estimate.</p>' +
    '<div id="psens-body"></div>';
  var body = $("psens-body");
  function build() {
    var ds = S.dataScale(rows.map(function (r) { return r.yi; }), rows.map(function (r) { return r.vi; }));
    base = { ds: ds, min: Math.log10(ds / 1000), max: Math.log10(ds * 100) };
    body.innerHTML =
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr));gap:.6rem;margin:.5rem 0">' +
      '<label>Prior on tau<select id="psens-fam" style="width:100%"><option value="halfCauchy">half-Cauchy</option><option value="halfNormal">half-normal</option><option value="uniform">uniform (0, scale)</option></select></label>' +
      '<label>Scale of that prior: <b id="psens-sv"></b><input id="psens-scale" type="range" min="' + base.min.toFixed(3) + '" max="' + base.max.toFixed(3) + '" step="0.01" value="' + Math.log10(ds).toFixed(3) + '" style="width:100%" aria-describedby="psens-sv"></label>' +
      '<label>Prior on the effect<select id="psens-mu" style="width:100%"><option value="flat">flat (as above)</option><option value="normal">normal(m0, sd)</option></select></label>' +
      '<label id="psens-m0l" hidden>m0<input id="psens-m0" type="number" step="any" value="0" style="width:100%"></label>' +
      '<label id="psens-sdl" hidden>sd<input id="psens-sd" type="number" step="any" min="0" value="1" style="width:100%"></label></div>' +
      '<div id="psens-out" role="status" aria-live="polite" style="margin:.5rem 0"></div>' +
      '<button type="button" id="psens-curve">Show sensitivity curve and tipping points</button>' +
      '<div id="psens-curve-out" style="margin-top:.5rem"></div>';
    ["psens-fam", "psens-scale", "psens-mu", "psens-m0", "psens-sd"].forEach(function (id) { $(id).addEventListener("input", update); });
    $("psens-curve").addEventListener("click", curve);
    update();
  }
  function opts() {
    var mu = $("psens-mu").value === "normal" ? { m0: parseFloat($("psens-m0").value), sd: parseFloat($("psens-sd").value) } : null;
    return { family: $("psens-fam").value, scale: Math.pow(10, parseFloat($("psens-scale").value)), mu: mu };
  }
  function update() {
    var o = opts(), t0 = performance.now(); $("psens-m0l").hidden = $("psens-sdl").hidden = $("psens-mu").value !== "normal";
    $("psens-sv").textContent = f(o.scale, o.scale < 0.01 ? 4 : 3);
    var r = S.fit(rows.map(function (x) { return x.yi; }), rows.map(function (x) { return x.vi; }), o), out = $("psens-out");
    $("psens-curve-out").textContent = "";
    if (!r.ok) { out.textContent = "Refused: " + r.error; return; }
    var ex = r.lo > 0 || r.hi < 0;
    out.innerHTML = '<div style="display:flex;gap:1rem;flex-wrap:wrap"><span>Posterior mean <b>' + f(r.mean, 4) + '</b></span><span>SD <b>' + f(r.sd, 4) + '</b></span><span>95% CrI <b>' + f(r.lo, 4) + ' to ' + f(r.hi, 4) + '</b></span></div>' +
      '<div>The credible interval <b>' + (ex ? 'excludes' : 'includes') + '</b> 0 under this prior.' + (r.note ? ' ' + r.note.replace(/&/g, "&amp;").replace(/</g, "&lt;") : '') + ' <span style="opacity:.7">(' + f(performance.now() - t0, 0) + ' ms)</span></div>';
  }
  function curve() {
    var yi = rows.map(function (x) { return x.yi; }), vi = rows.map(function (x) { return x.vi; }), o = opts(), N = 40, xs = [];
    for (var i = 0; i <= N; i++) xs.push(Math.pow(10, base.min + (base.max - base.min) * i / N));
    var pts = S.curve(yi, vi, o, xs).filter(function (p) { return p.ok; }), tip = S.tipping(yi, vi, o), W = 560, H = 260, L = 50, R = 12, T = 12, B = 36;
    var lo = Math.min.apply(null, pts.map(function (p) { return p.lo; }).concat([0])), hi = Math.max.apply(null, pts.map(function (p) { return p.hi; }).concat([0])), pad = (hi - lo) * 0.05 || 1; lo -= pad; hi += pad;
    function X(s) { return L + (Math.log10(s) - base.min) / (base.max - base.min) * (W - L - R); } function Y(v) { return T + (hi - v) / (hi - lo) * (H - T - B); }
    function path(k) { return pts.map(function (p, i) { return (i ? "L" : "M") + X(p.scale).toFixed(1) + "," + Y(p[k]).toFixed(1); }).join(""); }
    var cur = X(o.scale);
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Posterior mean and 95% credible interval against the prior scale" style="max-width:100%;height:auto;font:11px sans-serif">' +
      '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="#888" stroke-dasharray="4 3"/>' +
      '<path d="' + path("lo") + path("hi").replace("M", "L") + '" fill="none" stroke="#999"/>' +
      '<path d="' + path("lo") + '" fill="none" stroke="#1d4ed8"/><path d="' + path("hi") + '" fill="none" stroke="#1d4ed8"/><path d="' + path("mean") + '" fill="none" stroke="#b91c1c" stroke-width="2"/>' +
      '<line x1="' + cur + '" x2="' + cur + '" y1="' + T + '" y2="' + (H - B) + '" stroke="#111" stroke-dasharray="2 2"/>' +
      tip.points.map(function (p) { return '<circle cx="' + X(p.scale) + '" cy="' + Y(0) + '" r="4" fill="#d97706"/>'; }).join("") +
      '<text x="' + L + '" y="' + (H - 8) + '">prior scale (log axis) ' + f(Math.pow(10, base.min), 4) + ' to ' + f(Math.pow(10, base.max), 1) + '</text><text x="4" y="' + Y(0) + '">0</text></svg>';
    var tl = tip.points.length ? '<ul>' + tip.points.map(function (p) { return '<li>At a prior scale of <b>' + f(p.scale, 4) + '</b> the interval ' + p.becomes.replace("includes", "starts to include").replace("excludes", "starts to exclude") + ' (found by bisection).</li>'; }).join("") + '</ul>' :
      '<p>No tipping point in this range (scales ' + f(tip.range[0], 4) + ' to ' + f(tip.range[1], 2) + '): the interval ' + (tip.excludesAtSmallest ? 'excludes' : 'includes') + ' 0 for every scale tried.</p>';
    $("psens-curve-out").innerHTML = svg + '<p class="hint" style="font-size:.85rem">Red: posterior mean; blue: 95% CrI limits; orange dots: prior scales where "CrI excludes 0" changes. Current slider position dashed.</p>' + tl;
  }
  function refresh() {
    var s = window.__almRCheckInputs && window.__almRCheckInputs();
    if (!s || !s.rows || s.rows.length < 2) { rows = null; body.innerHTML = '<p class="hint">Run BMA on at least 2 studies to use this panel.</p>'; return; }
    rows = s.rows; build();
  }
  var btn = $("btn-run"); if (btn) btn.addEventListener("click", function () { refresh(); });
  refresh();
})();
