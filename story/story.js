/* story/story.js — the scroll-driven BCG explainer. All numbers are computed here from the trials' own effects and
 * variances (AlmMaCore, the same REML code as Analyse my data); nothing is typed in except the trial data. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg", M = window.AlmMaCore, D = window.AlmDatasets.get("bcg").meta_regression;
  var svg = document.getElementById("chart"), REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var Z = 1.959964, LEFT = 8, X0 = 175, X1 = 500, VAL = 632, TOP = 22, RH = 25, N = D.length, LO = -2.8, HI = 2.0;
  var rows = D.map(function (d, i) { var se = Math.sqrt(d.vi); return { d: d, i: i, se: se, lo: d.yi - Z * se, hi: d.yi + Z * se, on: true, order: i, g: null }; });
  var state = { step: 0, weights: false, sorted: false, interactive: false };
  var pooledY = TOP + N * RH + 16, piY = pooledY + 24, axisY = piY + 20;

  function x(v) { return X0 + (Math.min(HI, Math.max(LO, v)) - LO) / (HI - LO) * (X1 - X0); }
  function fmt(v) { var a = Math.abs(v); return a >= 10 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toFixed(2); }
  function rr(v) { return fmt(Math.exp(v)); }
  function el(tag, attrs, parent) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function txt(tag, attrs, s, parent) { var e = el(tag, attrs, parent); e.textContent = s; return e; }
  function pool(list) { if (list.length < 2) return null; try { return M.pool(list.map(function (r) { return r.d.yi; }), list.map(function (r) { return r.d.vi; }), { method: "REML", pi: true }); } catch (e) { return null; } }
  var full = pool(rows);
  var lat = rows.map(function (r) { return r.d.ablat; }), latMin = Math.min.apply(null, lat), latMax = Math.max.apply(null, lat);
  function shade(a) { var t = (a - latMin) / (latMax - latMin), c0 = [207, 224, 243], c1 = [14, 47, 90], c = c0.map(function (v, k) { return Math.round(v + (c1[k] - v) * t); }); return "rgb(" + c.join(",") + ")"; }

  // ---- axis and reference line
  [0.1, 0.2, 0.5, 1, 2, 5].forEach(function (t) { var px = x(Math.log(t)); el("line", { x1: px, x2: px, y1: TOP - 6, y2: axisY, stroke: t === 1 ? "var(--ed-ink)" : "var(--ed-rule)", "stroke-width": t === 1 ? 1.2 : 1 }, svg); txt("text", { x: px, y: axisY + 16, "text-anchor": "middle" }, String(t), svg); });
  el("line", { x1: X0, x2: X1, y1: axisY, y2: axisY, stroke: "var(--ed-line)" }, svg);
  txt("text", { x: X0, y: axisY + 34, "text-anchor": "start" }, "\u2190 vaccine protects", svg);
  txt("text", { x: X1, y: axisY + 34, "text-anchor": "end" }, "vaccine does not protect \u2192", svg);

  // ---- study rows
  rows.forEach(function (r) {
    var g = el("g", { "class": "row", tabindex: "0", role: "button", "aria-label": r.d.label }, svg); r.g = g;
    el("rect", { "class": "hit", x: 0, y: -RH / 2, width: 640, height: RH }, g);
    r.label = txt("text", { x: LEFT, y: 4, "class": "lab" }, r.d.label, g);
    r.ci = el("line", { "class": "ci hide", x1: x(r.lo), x2: x(r.hi), y1: 0, y2: 0, stroke: "var(--ed-link)", "stroke-width": 2 }, g);
    r.sq = el("rect", { "class": "sq hide", x: x(r.d.yi) - 4.5, y: -4.5, width: 9, height: 9, fill: "var(--ed-link)" }, g);
    r.val = txt("text", { "class": "val hide", x: VAL, y: 4, "text-anchor": "end" }, rr(r.d.yi) + " (" + rr(r.lo) + " to " + rr(r.hi) + ")", g);
    r.g.addEventListener("click", function () { toggle(r); });
    r.g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(r); } });
  });
  // ---- pooled diamond and prediction interval
  var pg = el("g", { "class": "pooled hide" }, svg), pd = el("polygon", { fill: "var(--ed-ink)" }, pg), pline = el("line", { y1: TOP - 6, y2: pooledY, stroke: "var(--ed-ink)", "stroke-dasharray": "3 3" }, pg);
  txt("text", { x: LEFT, y: pooledY + 4, "font-weight": "700" }, "Pooled (random effects)", pg);
  var pval = txt("text", { x: VAL, y: pooledY + 4, "text-anchor": "end", "font-weight": "700" }, "", pg);
  var ig = el("g", { "class": "pi hide" }, svg), pib = el("rect", { y: piY - 4, height: 8 }, ig);
  txt("text", { x: LEFT, y: piY + 4 }, "Prediction interval", ig); var pitx = txt("text", { x: VAL, y: piY + 4, "text-anchor": "end" }, "", ig);
  var msg = txt("text", { x: (X0 + X1) / 2, y: pooledY + 4, "text-anchor": "middle", "class": "hide" }, "Keep at least two trials", svg);

  var cur = null, raf = 0;
  function draw(v) {
    var my = pooledY;
    pd.setAttribute("points", [[v.lo, my], [v.mu, my - 8], [v.hi, my], [v.mu, my + 8]].map(function (p) { return x(p[0]).toFixed(1) + "," + p[1]; }).join(" "));
    pline.setAttribute("x1", x(v.mu)); pline.setAttribute("x2", x(v.mu));
    pib.setAttribute("x", x(v.piLo)); pib.setAttribute("width", Math.max(1, x(v.piHi) - x(v.piLo)));
  }
  function target(f) { return f ? { mu: f.mu, lo: f.ciLo, hi: f.ciHi, piLo: f.piLo, piHi: f.piHi } : null; }
  function move(t) {
    if (!t) return; cancelAnimationFrame(raf);
    if (!cur || REDUCED) { cur = t; draw(cur); return; }
    var from = cur, t0 = performance.now();
    (function tick(now) { var p = Math.min(1, (now - t0) / 450), e = 1 - Math.pow(1 - p, 3), v = {}; for (var k in t) v[k] = from[k] + (t[k] - from[k]) * e; cur = v; draw(v); if (p < 1) raf = requestAnimationFrame(tick); })(t0);
  }
  function layout() {
    var list = rows.slice().sort(function (a, b) { return state.sorted ? (b.d.ablat - a.d.ablat) || (a.i - b.i) : a.i - b.i; });
    list.forEach(function (r, k) { r.g.style.transform = "translateY(" + (TOP + k * RH + RH / 2) + "px)"; });
  }
  function refresh() {
    var inc = rows.filter(function (r) { return r.on; }), f = inc.length === N ? full : pool(inc), t = target(f), s = state.step;
    var wsum = 0, wmax = 0, ws = {};
    if (f) inc.forEach(function (r) { var w = 1 / (r.d.vi + f.tau2); ws[r.i] = w; wsum += w; wmax = Math.max(wmax, w); });
    rows.forEach(function (r) {
      var hidden = s < 1; r.sq.classList.toggle("hide", s < 1); r.ci.classList.toggle("hide", s < 2); r.val.classList.toggle("hide", s < 2);
      r.g.classList.toggle("off", !r.on); r.g.setAttribute("aria-pressed", state.interactive ? String(r.on) : "false");
      var side = state.weights && f && ws[r.i] ? 5 + 16 * Math.sqrt(ws[r.i] / wmax) : 9;
      r.sq.setAttribute("width", side); r.sq.setAttribute("height", side); r.sq.setAttribute("x", x(r.d.yi) - side / 2); r.sq.setAttribute("y", -side / 2);
      r.sq.setAttribute("fill", state.sorted ? shade(r.d.ablat) : "var(--ed-link)"); r.ci.setAttribute("stroke", state.sorted ? shade(r.d.ablat) : "var(--ed-link)");
      r.label.setAttribute("font-weight", s === 2 && r.d.label.indexOf("Madras") >= 0 ? "700" : "400");
    });
    pg.classList.toggle("hide", s < 4 || !t); ig.classList.toggle("hide", s < 5 || !t); msg.classList.toggle("hide", !(s >= 4 && !t));
    if (t) { move(t); pval.textContent = rr(f.mu) + " (" + rr(f.ciLo) + " to " + rr(f.ciHi) + ")"; pitx.textContent = rr(f.piLo) + " to " + rr(f.piHi); }
    svg.classList.toggle("interactive", state.interactive); svg.style.cursor = "default";
    rows.forEach(function (r) { r.g.style.cursor = state.interactive ? "pointer" : "default"; });
    document.getElementById("legend").innerHTML = state.sorted ? "Colour: latitude of the trial &nbsp; <span>near equator</span><i></i><span>far from equator</span>" : "";
    var live = document.getElementById("t-live"); if (live) live.textContent = f ? "a risk ratio of " + rr(f.mu) + " (" + rr(f.ciLo) + " to " + rr(f.ciHi) + ") from " + inc.length + " trials" : "no pooled result: fewer than two trials are left";
  }
  function toggle(r) { if (!state.interactive) return; r.on = !r.on; refresh(); }
  function setStep(s) { state.step = s; state.weights = s >= 3; state.sorted = s >= 6; state.interactive = s >= 7; if (s < 7) rows.forEach(function (r) { r.on = true; }); layout(); refresh(); }

  // ---- fill the numbers in the text
  function $(id) { return document.getElementById(id); }
  var biggest = rows.slice().sort(function (a, b) { return (1 / (b.d.vi + full.tau2)) - (1 / (a.d.vi + full.tau2)); })[0], wsumAll = rows.reduce(function (s, r) { return s + 1 / (r.d.vi + full.tau2); }, 0);
  $("t-big").textContent = biggest.d.label; $("t-bigw").textContent = (100 / (biggest.d.vi + full.tau2) / wsumAll).toFixed(0);
  $("t-rr").textContent = rr(full.mu); $("t-ci").textContent = rr(full.ciLo) + " to " + rr(full.ciHi);
  $("t-cut").textContent = Math.round((1 - Math.exp(full.mu)) * 100); $("t-i2").textContent = full.I2.toFixed(0);
  $("t-pi").textContent = "from " + rr(full.piLo) + " to " + rr(full.piHi);
  var tm = rows.filter(function (r) { return /Madras/.test(r.d.label); })[0]; if (tm) $("t-madras").textContent = tm.d.label;
  var tb = $("numtable"), h = "<thead><tr><th>Trial</th><th>Latitude</th><th>Risk ratio</th><th>95% interval</th><th>Weight %</th></tr></thead><tbody>";
  rows.forEach(function (r) { var d = document.createElement("div"); d.textContent = r.d.label; h += "<tr><td>" + d.innerHTML + "</td><td>" + r.d.ablat + "</td><td>" + rr(r.d.yi) + "</td><td>" + rr(r.lo) + " to " + rr(r.hi) + "</td><td>" + (100 / (r.d.vi + full.tau2) / wsumAll).toFixed(1) + "</td></tr>"; });
  tb.innerHTML = h + "<tr class=\"pooled\"><td>Pooled (REML)</td><td></td><td>" + rr(full.mu) + "</td><td>" + rr(full.ciLo) + " to " + rr(full.ciHi) + "</td><td>100</td></tr></tbody>";
  $("reset").addEventListener("click", function () { rows.forEach(function (r) { r.on = true; }); refresh(); });

  // ---- scroll steps
  var steps = Array.prototype.slice.call(document.querySelectorAll(".beat"));
  function activate(el) { steps.forEach(function (s) { s.classList.toggle("on", s === el); }); setStep(+el.getAttribute("data-step")); }
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) activate(e.target); }); }, { rootMargin: "-42% 0px -42% 0px", threshold: 0 });
    steps.forEach(function (s) { io.observe(s); });
  }
  steps[0].classList.add("on"); layout(); setStep(0);
  window.__story = { setStep: setStep, rows: rows, pool: function () { return full; } };
})();
