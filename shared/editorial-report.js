/* AlmEditorialReport: one self-contained, interactive HTML file for an Analyse my data run, in the site's editorial
 * (newspaper) style, meant to be attached to a journal submission or deposited with the data.
 *
 *   build(ctx) -> string   (a complete HTML document)
 *
 * ctx: { title, fx, an, A, findings[{severity,msg}], interpretation[], methods, script, text, measureName,
 *        buildInfo, when, rcheck:{line,versions}|null, sourceName }
 *   A  is AlmAnalyse (shared/analyse-my-data.js): every number in the file is produced by the same functions the page
 *   uses (A.analyse, A.figures), so the report cannot differ from the page. The leave-one-out results are computed HERE,
 *   once, with A.analyse, and embedded; the script inside the file only draws and switches between embedded numbers.
 *
 * The file makes no network request (a Content-Security-Policy in the file forbids it), uses system fonts only, and
 * carries its data (as entered), its results, and the R script inside itself so the reader can download them.
 * Pure and deterministic: no clock (the caller passes ctx.when). */
(function (global) {
  "use strict";
  function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function jsonSafe(o) { return JSON.stringify(o).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029"); }
  function back(v, sc) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
  var Z = 1.959964;

  // Everything the in-file script needs, with display strings made by the page's own formatter.
  function payload(c) {
    var fx = c.fx, an = c.an, A = c.A, sc = fx.scale;
    function pooledOf(a) {
      var S = a.shown, fp = A.figures(S.lo, S.hi, sc === "logit" ? undefined : sc === "log" ? 1 : 0);
      return { est: S.est, lo: S.lo, hi: S.hi, str: fp(S.est) + " (95% CI " + fp(S.lo) + " to " + fp(S.hi) + ")", estS: fp(S.est), ciS: fp(S.lo) + " to " + fp(S.hi),
        pi: S.pi ? { lo: S.pi.lo, hi: S.pi.hi, str: fp(S.pi.lo) + " to " + fp(S.pi.hi) } : null, tau2: a.tau2, I2: a.I2, k: a.k };
    }
    var wt = fx.studies.map(function (s) { return 1 / (s.vi + an.tau2); }), wsum = wt.reduce(function (a, b) { return a + b; }, 0);
    var studies = fx.studies.map(function (s, i) {
      var se = Math.sqrt(s.vi), lo = back(s.yi - Z * se, sc), hi = back(s.yi + Z * se, sc), est = back(s.yi, sc), fs = A.figures(lo, hi);
      var o = { label: String(s.label), t: s.yi, tlo: s.yi - Z * se, thi: s.yi + Z * se, se: se, est: est, lo: lo, hi: hi, estS: fs(est), ciS: fs(lo) + " to " + fs(hi), w: 100 * wt[i] / wsum };
      return o;
    });
    studies.forEach(function (s) { s.wS = s.w.toFixed(1); });
    var NAMES = { REML: "REML", DL: "DerSimonian-Laird", PM: "Paule-Mandel", ML: "Maximum likelihood", FE: "Common effect (inverse variance)" };
    var specs = [{ m: an.method, k: !!an.knha }];
    [["REML", true], ["REML", false], ["DL", true], ["DL", false], ["PM", true], ["ML", true], ["FE", false]].forEach(function (q) { if (!specs.some(function (x) { return x.m === q[0] && x.k === q[1]; })) specs.push({ m: q[0], k: q[1] }); });
    function sub(list) { var o = {}; for (var k in fx) o[k] = fx[k]; o.studies = list; return o; }
    var models = [];
    specs.forEach(function (sp, n) {
      var a0; try { a0 = n === 0 ? an : A.analyse(fx, { method: sp.m, knha: sp.k }); } catch (e) { return; }
      var w = fx.studies.map(function (s) { return 1 / (s.vi + a0.tau2); }), ws = w.reduce(function (x, y) { return x + y; }, 0);
      var md = { key: sp.m + (sp.k ? "-hk" : "-z"), label: NAMES[sp.m] + (sp.m === "FE" ? "" : sp.k ? ", Hartung-Knapp interval" : ", Wald (z) interval") + (n === 0 ? " (the analysis on the page)" : ""), pooled: pooledOf(a0),
        w: w.map(function (x) { return 100 * x / ws; }), wS: w.map(function (x) { return (100 * x / ws).toFixed(1); }), loo: null, cum: null };
      if (fx.studies.length >= 3) md.loo = fx.studies.map(function (s, i) { try { return pooledOf(A.analyse(sub(fx.studies.filter(function (_, j) { return j !== i; })), { method: sp.m, knha: sp.k })); } catch (e) { return null; } });
      md.cum = fx.studies.map(function (s, i) { if (i < 1) return null; try { return pooledOf(A.analyse(sub(fx.studies.slice(0, i + 1)), { method: sp.m, knha: sp.k })); } catch (e) { return null; } });
      models.push(md);
    });
    studies.forEach(function (s, i) { s.w = models[0].w[i]; s.wS = models[0].wS[i]; s.row = fx.studies[i].row; });
    var fw = fx.studies.map(function (s) { return 1 / s.vi; }), fsum = fw.reduce(function (x, y) { return x + y; }, 0), fmu = fx.studies.reduce(function (x, s, i) { return x + fw[i] * s.yi; }, 0) / fsum;
    var baujat = fx.studies.map(function (s, i) { var rest = fsum - fw[i], mui = (fmu * fsum - fw[i] * s.yi) / rest; return { x: fw[i] * Math.pow(s.yi - fmu, 2), y: Math.pow(fmu - mui, 2) * rest }; });
    var galbraith = { slope: fmu, pts: fx.studies.map(function (s) { return { x: 1 / Math.sqrt(s.vi), y: s.yi / Math.sqrt(s.vi) }; }) };
    return { scale: sc, nullT: sc === "logit" ? null : 0, measure: c.measureName || fx.measure || "effect", k: fx.studies.length, studies: studies, models: models, pooled: models[0].pooled, loo: models[0].loo,
      baujat: baujat, galbraith: galbraith, dropped: (fx.dropped || []).map(function (d) { return { label: String(d.label), row: d.row, reason: String(d.reason || "") }; }),
      method: an.method, knha: !!an.knha, Q: an.Q, counts: A.countText(fx.studies) };
  }

  var CSS = ':root{--ink:#121212;--mut:#5a5a5a;--rule:#dfdfdf;--link:#1f4e8c;--paper:#fff;--tint:#f7f7f5;--red:#b3261e}' +
    '@media(prefers-color-scheme:dark){:root{--ink:#f2f0ea;--mut:#b3b0a8;--rule:#3a3a38;--link:#8db8e8;--paper:#141414;--tint:#1c1c1b;--red:#ff8a80}}' +
    '*{box-sizing:border-box;border-radius:0}html{background:var(--paper)}' +
    'body{margin:0;color:var(--ink);background:var(--paper);font:18px/1.55 Charter,"Bitstream Charter","Iowan Old Style","Palatino Linotype",Georgia,"Liberation Serif","Times New Roman",serif}' +
    '.sans,button,.kick,.note,.tip,th,figcaption,.meta{font-family:"Franklin Gothic Medium","Helvetica Neue",Helvetica,Arial,"Liberation Sans",system-ui,sans-serif}' +
    'main{max-width:46rem;margin:0 auto;padding:1.2rem 1.1rem 4rem}' +
    '.mast{border-bottom:4px double var(--ink);padding:.6rem 0 .5rem;font:700 .74rem/1 "Helvetica Neue",Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--mut);display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap}' +
    '.kick{margin:1.6rem 0 .3rem;color:var(--link);font-weight:700;font-size:.74rem;letter-spacing:.1em;text-transform:uppercase}' +
    'h1{font-size:clamp(1.9rem,5vw,2.9rem);line-height:1.1;letter-spacing:-.012em;margin:.1rem 0 .5rem}' +
    'h2{font-size:1.35rem;margin:2.4rem 0 .5rem;padding-top:.7rem;border-top:1px solid var(--ink)}' +
    '.dek{font-size:1.2rem;color:#333;margin:.2rem 0 1rem}@media(prefers-color-scheme:dark){.dek{color:#ddd}}' +
    '.meta{font-size:.78rem;color:var(--mut);border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);padding:.5rem 0;margin:1rem 0}' +
    '.big{font-size:2.2rem;line-height:1.1;margin:.2rem 0;font-weight:700}.big small{display:block;font:400 .95rem/1.4 "Helvetica Neue",Arial,sans-serif;color:var(--mut)}' +
    '.note{font-size:.82rem;color:var(--mut)}.warn{color:#8a4b00}.err{color:var(--red)}' +
    'figure{margin:1.2rem 0}figcaption{font-size:.78rem;color:var(--mut);margin-top:.3rem}' +
    'svg{width:100%;height:auto;display:block;overflow:visible}svg text{fill:var(--ink);font-family:"Helvetica Neue",Arial,sans-serif}' +
    '.row{cursor:pointer}.row:focus{outline:2px solid var(--link);outline-offset:1px}.row:hover .sq,.row.on .sq{fill:var(--link)}.row.off{opacity:.35}' +
    '.sq{fill:var(--ink)}.ci{stroke:var(--ink)}.dia{fill:var(--red)}.nl{stroke:var(--mut);stroke-dasharray:3 3}.ghost{fill:none;stroke:var(--red);stroke-width:1.5}' +
    '.ctl{display:flex;gap:1rem;flex-wrap:wrap;align-items:center;margin:.5rem 0;font-size:.85rem}.ctl label{min-width:0;max-width:100%}.ctl select,.ctl input[type=search]{font:inherit;border:1px solid var(--ink);background:var(--paper);color:var(--ink);padding:.25rem .4rem;max-width:100%}.stats{display:flex;gap:1.2rem;flex-wrap:wrap;font-size:.78rem;color:var(--mut);margin:.4rem 0}tr.on td{background:var(--tint);font-weight:700}tr.skip td{color:var(--mut);text-decoration:line-through}tbody tr[data-i]{cursor:pointer}th[role=button]{cursor:pointer}.row2{opacity:1}h3{font-size:1.05rem;margin:1.4rem 0 .3rem}.tools{display:flex;gap:.4rem;flex-wrap:wrap;margin:.6rem 0}button{border:1px solid var(--ink);background:var(--paper);color:var(--ink);font-size:.8rem;padding:.4rem .7rem;cursor:pointer;letter-spacing:.02em}' +
    'button:hover,button[aria-pressed=true]{background:var(--ink);color:var(--paper)}button:focus-visible{outline:2px solid var(--link);outline-offset:2px}' +
    '.tip{position:fixed;z-index:9;background:var(--paper);border:1px solid var(--ink);padding:.4rem .6rem;font-size:.78rem;pointer-events:none;max-width:16rem;display:none}' +
    '.live{border-left:3px solid var(--link);background:var(--tint);padding:.6rem .8rem;font-size:.95rem;margin:.6rem 0;min-height:3.2rem}' +
    'table{border-collapse:collapse;width:100%;font-size:.85rem}th,td{border-bottom:1px solid var(--rule);padding:.3rem .5rem;text-align:left;font-variant-numeric:tabular-nums}th{border-bottom:2px solid var(--ink);font-size:.72rem;text-transform:uppercase;letter-spacing:.05em}' +
    'pre{background:var(--tint);padding:.8rem;overflow:auto;font-size:.76rem;line-height:1.4;border:1px solid var(--rule)}code,pre{font-family:ui-monospace,Consolas,Menlo,monospace}' +
    '.tw{overflow-x:auto}.stamp{font-family:ui-monospace,Consolas,monospace;font-size:.72rem;word-break:break-all;color:var(--mut)}' +
    '@media print{.tools,.tip{display:none}main{max-width:none}h2{break-after:avoid}figure{break-inside:avoid}}';

  // The script inside the report. Real function, embedded with toString(); vanilla, no network, reads the embedded JSON only.
  function clientMain() {
    "use strict";
    var D = JSON.parse(document.getElementById("ahm-data").textContent), R = JSON.parse(document.getElementById("ahm-raw").textContent);
    if (typeof R === "string") R = { text: R, table: null };
    var NS = "http://www.w3.org/2000/svg", st = { rain: false, thick: false, model: 0, order: "entered", sel: -1, tab: "forest", pi: true, filter: "" };
    function $(i) { return document.getElementById(i) || document.createElement("span"); }
    function mk(n, a, t) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; return e; }
    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function t(v) { return D.scale === "log" ? Math.log(v) : D.scale === "fisher" ? Math.atanh(v) : D.scale === "logit" ? Math.log(v / (1 - v)) : v; }
    function tv(v) { return D.scale === "log" ? Math.exp(v) : D.scale === "fisher" ? Math.tanh(v) : D.scale === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
    function M() { return D.models[st.model]; }
    function ticks(lo, hi) {
      var o = [], a = tv(lo), b = tv(hi), i;
      if (D.scale === "log") { [0.01, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].forEach(function (x) { if (x >= a && x <= b) o.push([Math.log(x), String(x)]); }); if (o.length >= 3) return o; }
      var s = (hi - lo) / 4; for (i = 0; i <= 4; i++) { var v = lo + i * s; o.push([v, tv(v).toPrecision(2)]); } return o;
    }
    var tip = $("ahm-tip");
    function showTip(e, h) { tip.innerHTML = h; tip.style.display = "block"; var x = (e.clientX || 0) + 14, y = (e.clientY || 0) + 14; if (x + 250 > innerWidth) x = innerWidth - 260; tip.style.left = x + "px"; tip.style.top = y + "px"; }
    function hideTip() { tip.style.display = "none"; }
    function order() {
      var ix = D.studies.map(function (_, i) { return i; }), m = M();
      if (st.order === "effect") ix.sort(function (a, b) { return D.studies[a].t - D.studies[b].t; });
      if (st.order === "weight") ix.sort(function (a, b) { return m.w[b] - m.w[a]; });
      if (st.order === "precision") ix.sort(function (a, b) { return D.studies[a].se - D.studies[b].se; });
      return ix;
    }
    function bind(g, i, html) {
      g.addEventListener("mousemove", function (e) { showTip(e, html); }); g.addEventListener("mouseleave", hideTip); g.addEventListener("blur", hideTip);
      g.addEventListener("click", function () { st.sel = st.sel === i ? -1 : i; hideTip(); draw(); });
      g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); st.sel = st.sel === i ? -1 : i; hideTip(); draw(); } });
    }
    function sInfo(i) { var s = D.studies[i], m = M(); return "<b>" + esc(s.label) + "</b><br>" + esc(D.measure) + " " + esc(s.estS) + "<br>95% CI " + esc(s.ciS) + "<br>Weight " + esc(m.wS[i]) + "%" + (m.loo && m.loo[i] ? "<br>Pooled without it: " + esc(m.loo[i].estS) : ""); }
    function cls(i) { return "row" + (st.sel === i ? " on" : "") + (st.sel >= 0 && st.sel !== i ? " off" : ""); }
    function svgBox(W, H, label) { return mk("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": label }); }
    function axisX(svg, X, lo, hi, y, label, W) {
      svg.appendChild(mk("line", { x1: X(lo), x2: X(hi), y1: y, y2: y, stroke: "currentColor" }));
      var lastX = -1e9; ticks(lo, hi).forEach(function (q) { if (X(q[0]) - lastX < 34) return; lastX = X(q[0]); svg.appendChild(mk("line", { x1: X(q[0]), x2: X(q[0]), y1: y, y2: y + 4, stroke: "currentColor" })); svg.appendChild(mk("text", { x: X(q[0]), y: y + 17, "text-anchor": "middle", "font-size": 11 }, q[1])); });
      if (label) svg.appendChild(mk("text", { x: (X(lo) + X(hi)) / 2, y: y + 34, "text-anchor": "middle", "font-size": 12 }, label));
    }
    function range(vals) { var lo = Infinity, hi = -Infinity; vals.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; }); var p = (hi - lo) * .06 || .5; return [lo - p, hi + p]; }
    function diamond(svg, a, X, y, cls2) { svg.appendChild(mk("polygon", { class: cls2, points: X(t(a.lo)) + "," + y + " " + X(t(a.est)) + "," + (y - 8) + " " + X(t(a.hi)) + "," + y + " " + X(t(a.est)) + "," + (y + 8) })); }

    function forest(host) {
      var ix = order(), k = ix.length, L = 200, PW = 325, RW = 175, rh = 24, top = 34, W = L + PW + RW, m = M(), c = st.sel >= 0 && m.loo && m.loo[st.sel] ? m.loo[st.sel] : m.pooled, p = m.pooled;
      var H = top + (k + 2) * rh + 48 + (st.pi && c.pi ? rh : 0);
      var vals = []; D.studies.forEach(function (s) { vals.push(s.tlo, s.thi); }); vals.push(t(p.lo), t(p.hi)); if (D.nullT !== null) vals.push(D.nullT); if (st.pi && c.pi) vals.push(t(c.pi.lo), t(c.pi.hi));
      var r = range(vals), lo = r[0], hi = r[1]; function X(v) { return L + (v - lo) / (hi - lo) * PW; }
      var svg = svgBox(W, H, "Forest plot of " + k + " studies and the pooled result");
      svg.appendChild(mk("text", { x: 4, y: 18, "font-weight": 700, "font-size": 12 }, "Study")); svg.appendChild(mk("text", { x: L + PW + 10, y: 18, "font-weight": 700, "font-size": 12 }, D.measure + " (95% CI)"));
      if (D.nullT !== null) svg.appendChild(mk("line", { class: "nl", x1: X(D.nullT), x2: X(D.nullT), y1: top - 6, y2: top + (k + 1) * rh }));
      ix.forEach(function (i, rr) {
        var s = D.studies[i], y = top + rr * rh + rh / 2, g = mk("g", { class: cls(i), tabindex: 0, role: "button", "aria-label": s.label + ": " + s.estS + ", 95% CI " + s.ciS + ", weight " + m.wS[i] + "%. Press Enter to leave this study out." });
        g.appendChild(mk("rect", { x: 0, y: y - rh / 2, width: W, height: rh, fill: "transparent" })); g.appendChild(mk("text", { x: 4, y: y + 4, "font-size": 12 }, s.label.length > 30 ? s.label.slice(0, 29) + "\u2026" : s.label));
        if (st.rain) { var pts = [], n = 24, u; for (u = 0; u <= n; u++) { var z = -3 + 6 * u / n, v = s.t + z * s.se; pts.push(X(Math.max(lo, Math.min(hi, v))) + "," + (y - 0.42 * rh * Math.exp(-z * z / 2))); } for (u = n; u >= 0; u--) { var z2 = -3 + 6 * u / n; pts.push(X(Math.max(lo, Math.min(hi, s.t + z2 * s.se))) + "," + (y + 0.42 * rh * Math.exp(-z2 * z2 / 2))); } g.appendChild(mk("polygon", { points: pts.join(" "), fill: "var(--link)", "fill-opacity": ".22" })); }
        g.appendChild(mk("line", { class: "ci", x1: X(s.tlo), x2: X(s.thi), y1: y, y2: y, "stroke-width": st.thick ? 1 + 5 * m.w[i] / 100 * k / 2 > 7 ? 7 : 1 + 5 * m.w[i] / 100 * k / 2 : 1 })); var sd = Math.min(16, 4 + 9 * Math.sqrt(m.w[i] / 100 * k) / 2); g.appendChild(mk("rect", { class: "sq", x: X(s.t) - sd / 2, y: y - sd / 2, width: sd, height: sd }));
        g.appendChild(mk("text", { x: L + PW + 10, y: y + 4, "font-size": 12 }, s.estS + " (" + s.ciS + ")")); bind(g, i, sInfo(i)); svg.appendChild(g);
      });
      var yp = top + k * rh + rh / 2 + 8, moved = st.sel >= 0 && c !== p;
      if (moved) diamond(svg, p, X, yp, "ghost"); diamond(svg, c, X, yp, "dia");
      svg.appendChild(mk("text", { x: 4, y: yp + 4, "font-size": 12, "font-weight": 700 }, moved ? "Pooled without study" : m.label.replace(/ \((?:the analysis on|default for) [^)]*\)$/, "").replace(/ interval$/, ""))); svg.appendChild(mk("text", { x: L + PW + 10, y: yp + 4, "font-size": 12, "font-weight": 700 }, c.estS + " (" + c.ciS + ")"));
      var yb = yp;
      if (st.pi && c.pi) { yb = yp + rh; svg.appendChild(mk("line", { class: "ci", x1: X(t(c.pi.lo)), x2: X(t(c.pi.hi)), y1: yb, y2: yb, "stroke-dasharray": "5 3" })); svg.appendChild(mk("text", { x: 4, y: yb + 4, "font-size": 12 }, "95% prediction interval")); svg.appendChild(mk("text", { x: L + PW + 10, y: yb + 4, "font-size": 12 }, c.pi.str)); }
      axisX(svg, X, lo, hi, yb + rh / 2 + 14, "", W); host.appendChild(svg);
      cap("Squares are studies (size = weight under the chosen model) with 95% confidence intervals" + (st.rain ? " and, shaded, the normal curve each interval implies (all drawn to the same height, so a precise study is narrow)" : "") + "; the diamond is the pooled result" + (st.pi ? ", the dashed line its 95% prediction interval" : "") + ". Click a study, or press Enter on it, to leave it out; the red outline is the result with all studies.");
    }
    function funnel(host) {
      var W = 480, H = 330, L = 56, Rr = 20, T = 20, B = 50, m = M(), ses = D.studies.map(function (s) { return s.se; }), mx = Math.max.apply(null, ses) * 1.05 || 1, mu = t(m.pooled.est);
      var r = range(D.studies.map(function (s) { return s.t; }).concat([mu - 1.96 * mx, mu + 1.96 * mx]).concat(D.nullT !== null ? [D.nullT - 1.7 * mx, D.nullT + 1.7 * mx] : [])), lo = r[0], hi = r[1];
      function X(v) { return L + (v - lo) / (hi - lo) * (W - L - Rr); } function Y(se) { return T + se / mx * (H - T - B); }
      var svg = svgBox(W, H, "Funnel plot");
      if (D.nullT !== null) {
        var tri = function (z) { return "M" + X(D.nullT) + "," + Y(0) + "L" + X(D.nullT - z * mx) + "," + Y(mx) + "L" + X(D.nullT + z * mx) + "," + Y(mx) + "Z"; }, box = "M" + L + "," + Y(0) + "L" + (W - Rr) + "," + Y(0) + "L" + (W - Rr) + "," + Y(mx) + "L" + L + "," + Y(mx) + "Z";
        var cp = mk("clipPath", { id: "ahm-clip" }); cp.appendChild(mk("rect", { x: L, y: Y(0), width: W - Rr - L, height: Y(mx) - Y(0) })); svg.appendChild(cp);
        [[box, 2.576, ".30"], [tri(2.576), 1.96, ".20"], [tri(1.96), 1.645, ".10"]].forEach(function (q) { svg.appendChild(mk("path", { d: q[0] + tri(q[1]), "clip-path": "url(#ahm-clip)", "fill-rule": "evenodd", fill: "var(--mut)", "fill-opacity": q[2] })); });
        svg.appendChild(mk("line", { x1: X(D.nullT), x2: X(D.nullT), y1: Y(0), y2: Y(mx), class: "nl" }));
      }
      svg.appendChild(mk("polygon", { points: X(mu) + "," + Y(0) + " " + X(mu - 1.96 * mx) + "," + Y(mx) + " " + X(mu + 1.96 * mx) + "," + Y(mx), fill: "none", stroke: "var(--mut)" })); svg.appendChild(mk("line", { x1: X(mu), x2: X(mu), y1: Y(0), y2: Y(mx), stroke: "var(--red)" }));
      D.studies.forEach(function (s, i) { var g = mk("g", { class: cls(i), tabindex: 0, role: "button", "aria-label": s.label + ": " + s.estS }); g.appendChild(mk("circle", { class: "sq", cx: X(s.t), cy: Y(s.se), r: 5 })); bind(g, i, sInfo(i) + "<br>SE " + s.se.toFixed(3)); svg.appendChild(g); });
      svg.appendChild(mk("line", { x1: L, x2: L, y1: T, y2: H - B, stroke: "currentColor" })); svg.appendChild(mk("text", { x: 10, y: T + 10, "font-size": 11 }, "SE 0")); svg.appendChild(mk("text", { x: 6, y: H - B, "font-size": 11 }, "SE " + mx.toFixed(2)));
      axisX(svg, X, lo, hi, H - B, "Effect" + (D.scale === "log" ? " (log scale, labelled as ratios)" : ""), W); host.appendChild(svg);
      cap("Each dot is a study; the outline is the pooled value with limits of 1.96 standard errors." + (D.nullT !== null ? " The grey bands mark statistical significance against no effect (contour-enhanced funnel plot): a study in the white centre has p above 0.10 on its own, then bands for p below 0.10, 0.05 and 0.01, darker outward." : "") + " With fewer than 10 studies a funnel plot cannot reliably show small-study effects: read it as a picture, not a test.");
    }
    function trace(host, rows, label, head, capText) { // rows: [{label, a:{est,lo,hi,estS,ciS}, idx}] drawn as estimate with CI, reference = all-studies pooled
      var k = rows.length, L = 215, PW = 320, RW = 165, rh = 22, top = 34, W = L + PW + RW, H = top + k * rh + 60, m = M(), vals = [t(m.pooled.lo), t(m.pooled.hi)];
      rows.forEach(function (r) { if (r.a) vals.push(t(r.a.lo), t(r.a.hi)); }); var rg = range(vals), lo = rg[0], hi = rg[1]; function X(v) { return L + (v - lo) / (hi - lo) * PW; }
      var svg = svgBox(W, H, label);
      svg.appendChild(mk("text", { x: 4, y: 18, "font-weight": 700, "font-size": 12 }, head)); svg.appendChild(mk("text", { x: L + PW + 10, y: 18, "font-weight": 700, "font-size": 12 }, D.measure + " (95% CI)"));
      svg.appendChild(mk("rect", { x: X(t(m.pooled.lo)), y: top - 6, width: X(t(m.pooled.hi)) - X(t(m.pooled.lo)), height: k * rh + 8, fill: "var(--tint)" })); svg.appendChild(mk("line", { x1: X(t(m.pooled.est)), x2: X(t(m.pooled.est)), y1: top - 6, y2: top + k * rh + 2, stroke: "var(--red)" }));
      if (D.nullT !== null && D.nullT >= lo && D.nullT <= hi) svg.appendChild(mk("line", { class: "nl", x1: X(D.nullT), x2: X(D.nullT), y1: top - 6, y2: top + k * rh + 2 }));
      rows.forEach(function (r, n) {
        var y = top + n * rh + rh / 2, g = mk("g", { class: r.idx === undefined ? "row2" : cls(r.idx), tabindex: r.idx === undefined ? -1 : 0, role: r.idx === undefined ? "img" : "button", "aria-label": r.label + (r.a ? ": " + r.a.estS : "") });
        g.appendChild(mk("rect", { x: 0, y: y - rh / 2, width: W, height: rh, fill: "transparent" })); g.appendChild(mk("text", { x: 4, y: y + 4, "font-size": 12 }, r.label.length > 34 ? r.label.slice(0, 33) + "\u2026" : r.label));
        if (r.a) { g.appendChild(mk("line", { class: "ci", x1: X(t(r.a.lo)), x2: X(t(r.a.hi)), y1: y, y2: y })); g.appendChild(mk("rect", { class: "sq", x: X(t(r.a.est)) - 4, y: y - 4, width: 8, height: 8 })); g.appendChild(mk("text", { x: L + PW + 10, y: y + 4, "font-size": 12 }, r.a.estS + " (" + r.a.ciS + ")")); }
        else g.appendChild(mk("text", { x: L + PW + 10, y: y + 4, "font-size": 12 }, "not available"));
        if (r.idx !== undefined) bind(g, r.idx, "<b>" + esc(r.label) + "</b><br>" + (r.a ? esc(r.a.str) : "not available")); svg.appendChild(g);
      });
      axisX(svg, X, lo, hi, top + k * rh + 10, "", W); host.appendChild(svg); cap(capText);
    }
    function loo(host) {
      var m = M(); if (!m.loo) { host.appendChild(note("Fewer than 3 studies: leave-one-out is not shown.")); return; }
      trace(host, order().map(function (i) { return { label: "Without " + D.studies[i].label, a: m.loo[i], idx: i }; }), "Leave-one-out plot", "Study left out", "Pooled result each time one study is left out (as metafor's leave1out). The grey band and red line are the result with all studies. The numbers are computed by the analysis page when the report is made, for the model chosen above.");
    }
    function compare(host) {
      var rows = D.models.map(function (m) { return { label: m.label.replace(" (the analysis on the page)", "").replace(" (default for this view)", "").replace(/ interval$/, "").replace(" (inverse variance)", ""), a: m.pooled }; });
      trace(host, rows, "Pooled result under each model", "Model", "Robustness to the choice of model: the pooled result and its 95% CI under each estimator the report offers (the line and grey band are the model chosen above). If the conclusion changes with the estimator, say so in the paper.");
    }
    function phi(z) { var a = Math.abs(z), tt = 1 / (1 + 0.2316419 * a), d = 0.3989423 * Math.exp(-a * a / 2), pr = d * tt * (0.3193815 + tt * (-0.3565638 + tt * (1.781478 + tt * (-1.821256 + tt * 1.330274)))); return z > 0 ? 1 - pr : pr; }
    function drape(host) {
      var W = 480, H = 340, L = 56, Rr = 20, T = 20, B = 50, m = M(), p = m.pooled, mu = t(p.est), sep = (t(p.hi) - t(p.lo)) / (2 * 1.96), vals = [];
      D.studies.forEach(function (s) { vals.push(s.tlo, s.thi); }); vals.push(t(p.lo), t(p.hi)); var r = range(vals), lo = r[0], hi = r[1];
      function X(v) { return L + (v - lo) / (hi - lo) * (W - L - Rr); } function Y(pv) { return T + (1 - pv) * (H - T - B); }
      var svg = svgBox(W, H, "Drapery plot"), N = 120;
      function curve(c, se, cl, sw, i) { var pts = [], u, xs = [c]; for (u = 0; u <= N; u++) xs.push(lo + (hi - lo) * u / N, c + (u / N * 8 - 4) * se); xs = xs.filter(function (v) { return v >= lo && v <= hi; }).sort(function (a, b) { return a - b; }); for (u = 0; u < xs.length; u++) { var th = xs[u]; pts.push(X(th) + "," + Y(2 * (1 - phi(Math.abs(c - th) / se)))); } var pl = mk("polyline", { points: pts.join(" "), fill: "none", stroke: cl, "stroke-width": sw, class: i === undefined ? "" : cls(i) }); if (i !== undefined) { pl.setAttribute("tabindex", 0); pl.setAttribute("role", "button"); pl.setAttribute("aria-label", D.studies[i].label); bind(pl, i, sInfo(i)); } svg.appendChild(pl); }
      [0.05].forEach(function (a) { svg.appendChild(mk("line", { x1: L, x2: W - Rr, y1: Y(a), y2: Y(a), class: "nl" })); });
      D.studies.forEach(function (s, i) { curve(s.t, s.se, st.sel === i ? "var(--link)" : "var(--mut)", st.sel === i ? 2.5 : 1, i); }); curve(mu, sep, "var(--red)", 2.5);
      svg.appendChild(mk("line", { x1: L, x2: L, y1: T, y2: H - B, stroke: "currentColor" })); [0, 0.05, 0.5, 1].forEach(function (pv) { svg.appendChild(mk("text", { x: L - 6, y: Y(pv) + 4, "text-anchor": "end", "font-size": 10 }, String(pv))); });
      svg.appendChild(mk("text", { x: 12, y: (T + H - B) / 2, "text-anchor": "middle", "font-size": 12, transform: "rotate(-90 12 " + ((T + H - B) / 2) + ")" }, "p-value for each possible true effect"));
      axisX(svg, X, lo, hi, H - B, "Possible true effect" + (D.scale === "log" ? " (log scale, labelled as ratios)" : ""), W); host.appendChild(svg);
      cap("Drapery plot: each curve is the two-sided p-value of a study (grey) for every possible true effect; the curve peaks at its estimate, and where it crosses the dashed p = 0.05 line are the 95% limits. Narrow curves are precise studies. The red curve is the pooled result, drawn as a normal curve from the chosen model's 95% CI (a drawing aid: it crosses p = 0.05 exactly at that model's limits; for the Hartung-Knapp models, which use a t distribution, its height elsewhere is approximate).");
    }
    function cumul(host) {
      var m = M(); if (!m.cum) { host.appendChild(note("Fewer than 2 studies: no cumulative plot.")); return; }
      var rows = D.studies.map(function (s, i) { return { label: (i === 0 ? "" : "+ ") + s.label, a: m.cum[i], idx: i }; });
      trace(host, rows, "Cumulative meta-analysis", "Added in entered order", "Pooled result as studies are added one at a time in the order the rows were entered (sort your data by year first for a cumulative analysis over time). The first row has one study, so no pooled result.");
    }
    function scatter(host, pts, xl, yl, label, capText, lines) {
      var W = 480, H = 340, L = 56, Rr = 20, T = 20, B = 50, rx = range(pts.map(function (p) { return p.x; }).concat([0])), ry = range(pts.map(function (p) { return p.y; }).concat([0]));
      function X(v) { return L + (v - rx[0]) / (rx[1] - rx[0]) * (W - L - Rr); } function Y(v) { return H - B - (v - ry[0]) / (ry[1] - ry[0]) * (H - T - B); }
      var svg = svgBox(W, H, label);
      (lines || []).forEach(function (l) { svg.appendChild(mk("line", { x1: X(l[0]), y1: Y(l[1]), x2: X(l[2]), y2: Y(l[3]), stroke: l[4] || "var(--mut)", "stroke-dasharray": l[5] || "" })); });
      pts.forEach(function (p) { var g = mk("g", { class: cls(p.i), tabindex: 0, role: "button", "aria-label": D.studies[p.i].label }); g.appendChild(mk("circle", { class: "sq", cx: X(p.x), cy: Y(p.y), r: 5 })); if (p.lab) g.appendChild(mk("text", { x: X(p.x) + 7, y: Y(p.y) + 4, "font-size": 10 }, D.studies[p.i].label.slice(0, 14))); bind(g, p.i, sInfo(p.i) + "<br>" + p.tip); svg.appendChild(g); });
      svg.appendChild(mk("line", { x1: L, x2: W - Rr, y1: H - B, y2: H - B, stroke: "currentColor" })); svg.appendChild(mk("line", { x1: L, x2: L, y1: T, y2: H - B, stroke: "currentColor" }));
      svg.appendChild(mk("text", { x: (L + W - Rr) / 2, y: H - 12, "text-anchor": "middle", "font-size": 12 }, xl)); var yt = mk("text", { x: 14, y: (T + H - B) / 2, "text-anchor": "middle", "font-size": 12, transform: "rotate(-90 14 " + ((T + H - B) / 2) + ")" }, yl); svg.appendChild(yt);
      host.appendChild(svg); cap(capText);
    }
    function baujat(host) { var mxx = Math.max.apply(null, D.baujat.map(function (b) { return b.x; })) || 1, mxy = Math.max.apply(null, D.baujat.map(function (b) { return b.y; })) || 1; scatter(host, D.baujat.map(function (b, i) { return { i: i, x: b.x, y: b.y, lab: b.x / mxx > .25 || b.y / mxy > .25, tip: "Contribution to Q " + b.x.toFixed(2) + "<br>Influence on the pooled effect " + b.y.toFixed(3) }; }), "Contribution to heterogeneity (Q)", "Influence on the pooled effect", "Baujat plot", "Studies far to the right add most to heterogeneity; studies high up change the common-effect pooled result most when omitted. Computed with common-effect weights, as in the Baujat plot of metafor."); }
    function galbraith(host) {
      var g = D.galbraith, xs = g.pts.map(function (p) { return p.x; }), mxv = Math.max.apply(null, xs) * 1.05;
      scatter(host, g.pts.map(function (p, i) { return { i: i, x: p.x, y: p.y, tip: "Precision 1/SE " + p.x.toFixed(2) + "<br>Standardised effect " + p.y.toFixed(2) }; }), "Precision (1 / standard error)", "Standardised effect (effect / SE)", "Galbraith (radial) plot",
        "Each study is its standardised effect against its precision. The line starts at the origin with slope equal to the common-effect pooled estimate; points outside the dashed band (plus or minus 2) differ from it by more than chance would suggest.",
        [[0, 0, mxv, g.slope * mxv, "var(--red)"], [0, 2, mxv, 2 + g.slope * mxv, "var(--mut)", "4 3"], [0, -2, mxv, -2 + g.slope * mxv, "var(--mut)", "4 3"]]);
    }
    function note(s) { var p = document.createElement("p"); p.className = "note"; p.textContent = s; return p; }
    function cap(s) { var f = $("ahm-cap"); f.textContent = s; }
    function csvCell(x) { x = String(x); if (/^[=+\-@\t\r]/.test(x) && !/^[-+]?[0-9.]+(e[-+]?[0-9]+)?$/i.test(x)) x = "'" + x; return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }
    function val(s) { var n = parseFloat(String(s).replace(/[\u2212\u2013]/g, "-").replace(/,/g, "")); return isNaN(n) ? null : n; }
    function sortable(table, onSort) {
      Array.prototype.forEach.call(table.querySelectorAll("thead th"), function (h, ci) {
        var dir = 1; h.tabIndex = 0; h.setAttribute("role", "button"); h.title = "Click to sort";
        function go() { var tb = table.tBodies[0], rows = Array.prototype.slice.call(tb.rows); rows.sort(function (a, b) { var x = a.cells[ci].textContent, y = b.cells[ci].textContent, nx = val(x), ny = val(y); return nx !== null && ny !== null ? dir * (nx - ny) : dir * x.localeCompare(y); }); dir = -dir; rows.forEach(function (r) { tb.appendChild(r); }); }
        h.addEventListener("click", go); h.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      });
    }
    function dataTab(host) {
      var m = M(), f = st.filter.toLowerCase(), tw = document.createElement("div"); tw.className = "tw";
      var h = '<p class="note">Every study the analysis used, with the numbers behind each square. Click a heading to sort, a row to highlight that study in the plots, and use the box to filter. "Without it" is the pooled result when that study is left out (model: ' + esc(m.label) + ').</p><table id="ahm-studies"><thead><tr><th>Study</th><th>Row</th><th>Effect</th><th>95% CI</th><th>SE (' + (D.scale === "log" ? "log scale" : "effect scale") + ')</th><th>Weight %</th><th>Without it</th></tr></thead><tbody>';
      D.studies.forEach(function (s, i) { if (f && (s.label + " " + s.estS).toLowerCase().indexOf(f) < 0) return; h += '<tr data-i="' + i + '"' + (st.sel === i ? ' class="on"' : "") + ' tabindex="0"><td>' + esc(s.label) + "</td><td>" + s.row + "</td><td>" + esc(s.estS) + "</td><td>" + esc(s.ciS) + "</td><td>" + s.se.toFixed(4) + "</td><td>" + esc(m.wS[i]) + "</td><td>" + (m.loo && m.loo[i] ? esc(m.loo[i].estS) : "") + "</td></tr>"; });
      h += "</tbody></table>"; tw.innerHTML = h; host.appendChild(tw); sortable(tw.querySelector("table"));
      Array.prototype.forEach.call(tw.querySelectorAll("tbody tr"), function (tr) { function pick() { var i = +tr.getAttribute("data-i"); st.sel = st.sel === i ? -1 : i; draw(); } tr.addEventListener("click", pick); tr.addEventListener("keydown", function (e) { if (e.key === "Enter") pick(); }); });
      if (R.table && R.table.rows.length) {
        var used = {}; D.studies.forEach(function (s, i) { used[s.row] = i; });
        var w = document.createElement("div"); w.className = "tw"; var x = "<h3>Rows as entered</h3><p class=\"note\">Rows in grey were not used (" + (D.dropped.length) + " left out; reasons in the checks above).</p><table id=\"ahm-raw-table\"><thead><tr><th>Row</th>";
        R.table.headers.forEach(function (c) { x += "<th>" + esc(c) + "</th>"; }); x += "</tr></thead><tbody>";
        R.table.rows.slice(0, 2000).forEach(function (r, n) { var row = n + 1, u = used[row] !== undefined; if (f && r.join(" ").toLowerCase().indexOf(f) < 0) return; x += '<tr class="' + (u ? "" : "skip") + '"' + (u ? ' data-i="' + used[row] + '"' : "") + "><td>" + row + "</td>"; r.forEach(function (c) { x += "<td>" + esc(c) + "</td>"; }); x += "</tr>"; });
        x += "</tbody></table>"; w.innerHTML = x; host.appendChild(w); sortable(w.querySelector("table"));
        Array.prototype.forEach.call(w.querySelectorAll("tbody tr[data-i]"), function (tr) { tr.addEventListener("click", function () { var i = +tr.getAttribute("data-i"); st.sel = st.sel === i ? -1 : i; draw(); }); });
      }
    }
    var TABS = { forest: forest, compare: compare, drape: drape, funnel: funnel, loo: loo, cumul: cumul, baujat: baujat, galbraith: galbraith, data: dataTab };
    function live() {
      var m = M(), p = m.pooled, el = $("ahm-live");
      $("ahm-pool").textContent = p.str; $("ahm-pool-sub").textContent = "Pooled " + D.measure + ", all " + D.k + " studies; " + m.label;
      if (st.sel < 0 || !m.loo || !m.loo[st.sel]) { el.textContent = "Click a study (on any plot or in the table) to see the pooled result without it. Every number shown is one the analysis page produced; nothing is recomputed in this file."; return; }
      var c = m.loo[st.sel]; el.innerHTML = "<b>Without " + esc(D.studies[st.sel].label) + ":</b> pooled " + esc(D.measure) + " " + esc(c.str) + ", against " + esc(p.str) + " with all " + D.k + " studies. I\u00b2 " + c.I2.toFixed(0) + "% (was " + p.I2.toFixed(0) + "%).";
    }
    function stats() {
      var m = M(), p = m.pooled; $("ahm-stats").innerHTML = "<span>Model: " + esc(m.label) + "</span><span>I\u00b2 " + p.I2.toFixed(0) + "%</span><span>\u03c4\u00b2 " + (p.tau2 < 0.001 && p.tau2 > 0 ? p.tau2.toPrecision(2) : p.tau2.toFixed(3)) + "</span>" + (p.pi ? "<span>95% prediction interval " + esc(p.pi.str) + "</span>" : "");
    }
    function draw() {
      var host = $("ahm-plot"); host.textContent = ""; (TABS[st.tab] || forest)(host);
      Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-tab") === st.tab)); });
      $("ahm-figtools").hidden = st.tab === "data"; $("ahm-cap").hidden = st.tab === "data"; $("ahm-filter-wrap").hidden = st.tab !== "data"; $("ahm-pi-wrap").hidden = st.tab !== "forest"; $("ahm-order-wrap").hidden = !(st.tab === "forest");
      live(); stats();
    }
    function dl(n, s, ty) { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([s], { type: ty || "text/plain;charset=utf-8" })); a.download = n; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
    Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (b) { b.addEventListener("click", function () { st.tab = b.getAttribute("data-tab"); draw(); }); });
    $("ahm-model").addEventListener("change", function (e) { st.model = +e.target.value; draw(); });
    $("ahm-order").addEventListener("change", function (e) { st.order = e.target.value; draw(); });
    $("ahm-rain").addEventListener("change", function (e) { st.rain = e.target.checked; draw(); });
    $("ahm-thick").addEventListener("change", function (e) { st.thick = e.target.checked; draw(); });
    $("ahm-pi").addEventListener("change", function (e) { st.pi = e.target.checked; draw(); });
    $("ahm-filter").addEventListener("input", function (e) { st.filter = e.target.value; draw(); $("ahm-filter").focus(); });
    // A saved figure has no page style sheet: carry the figure's own rules with it, always in the light colours.
    function standalone(s) {
      var st2 = mk("style", {}, "text{fill:#111;font-family:sans-serif}.sq{fill:#111}.ci{stroke:#111}.dia{fill:#b3261e}.nl{stroke:#666;stroke-dasharray:3 3}.ghost{fill:none;stroke:#b3261e;stroke-width:1.5}.row.on .sq{fill:#1f4e8c}.row.off{opacity:.35}"); s.insertBefore(st2, s.firstChild);
      return new XMLSerializer().serializeToString(s).replace(/var\(--ink\)/g, "#111").replace(/var\(--tint\)/g, "#f3f3f0").replace(/var\(--mut\)/g, "#666").replace(/var\(--red\)/g, "#b3261e").replace(/var\(--link\)/g, "#1f4e8c").replace(/currentColor/g, "#111");
    }
    $("ahm-dl-svg").addEventListener("click", function () { var s = $("ahm-plot").querySelector("svg"); if (!s) return; s = s.cloneNode(true); s.setAttribute("xmlns", NS); s.setAttribute("style", "font-family:sans-serif;color:#111"); dl("figure-" + st.tab + ".svg", '<?xml version="1.0" encoding="UTF-8"?>\n' + standalone(s), "image/svg+xml"); });
    $("ahm-dl-png").addEventListener("click", function () {
      var s = $("ahm-plot").querySelector("svg"); if (!s) return; var c = s.cloneNode(true); c.setAttribute("xmlns", NS); var vb = s.viewBox.baseVal, sc = 2;
      c.setAttribute("width", vb.width * sc); c.setAttribute("height", vb.height * sc); c.setAttribute("style", "font-family:sans-serif;color:#111;background:#fff");
      var x = standalone(c);
      var img = new Image(); img.onload = function () { var cv = document.createElement("canvas"); cv.width = vb.width * sc; cv.height = vb.height * sc; var cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0); cv.toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "figure-" + st.tab + ".png"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(x);
    });
    if (!D.embedded) $("ahm-dl-data").addEventListener("click", function () { dl("data-as-entered.txt", R.text); });
    $("ahm-dl-csv").addEventListener("click", function () { var m = M(), l = [["study", "row", "effect", "ci_low", "ci_high", "weight_percent", "pooled_without_it"].join(",")]; D.studies.forEach(function (s, i) { l.push([s.label, s.row, s.estS, s.ciS.split(" to ")[0], s.ciS.split(" to ")[1], m.wS[i], m.loo && m.loo[i] ? m.loo[i].estS : ""].map(csvCell).join(",")); }); dl("study-results.csv", l.join("\n") + "\n", "text/csv;charset=utf-8"); });
    $("ahm-dl-json").addEventListener("click", function () { dl("results.json", JSON.stringify({ app: D.app, models: D.models, studies: D.studies }, null, 1), "application/json"); });
    if (!D.embedded) $("ahm-dl-r").addEventListener("click", function () { dl("analysis.R", $("ahm-rscript").textContent); });
    if (!D.embedded) $("ahm-print").addEventListener("click", function () { print(); });
    if (!D.embedded && window.crypto && crypto.subtle) crypto.subtle.digest("SHA-256", new TextEncoder().encode(R.text)).then(function (h) { var s = Array.prototype.map.call(new Uint8Array(h), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); $("ahm-hash").textContent = s; $("ahm-hash-ok").textContent = s === $("ahm-hash-want").textContent ? "matches the value stored when the report was made" : "DOES NOT match the value stored when the report was made"; });
    document.documentElement.className = "js"; draw();
  }

  var SCRIPT = "(" + clientMain.toString() + ")();";

  function sha256Hex(text) {
    // Only used by Node tests (the browser passes ctx.dataHash computed with crypto.subtle).
    try { return require("crypto").createHash("sha256").update(text, "utf8").digest("hex"); } catch (e) { return ""; }
  }

  function explorerHtml(P, fallback) {
    var o = [];
    var opts = P.models.map(function (m, i) { return '<option value="' + i + '">' + esc(m.label) + '</option>'; }).join("");
    o.push('<h2>Explore the analysis</h2><div class="ctl sans"><label>Model <select id="ahm-model">' + opts + '</select></label><span id="ahm-order-wrap"><label>Order <select id="ahm-order"><option value="entered">As entered</option><option value="effect">By effect</option><option value="weight">By weight</option><option value="precision">By precision</option></select></label></span><span id="ahm-pi-wrap"><label><input type="checkbox" id="ahm-pi" checked> Prediction interval</label> <label><input type="checkbox" id="ahm-thick"> Emphasise precise studies</label> <label><input type="checkbox" id="ahm-rain"> Rainforest shading</label></span><span id="ahm-filter-wrap" hidden><label>Filter rows <input type="search" id="ahm-filter"></label></span></div>');
    o.push('<div class="tools sans" role="group" aria-label="Plots"><button type="button" data-tab="forest" aria-pressed="true">Forest</button><button type="button" data-tab="funnel" aria-pressed="false">Funnel</button><button type="button" data-tab="loo" aria-pressed="false">Leave-one-out</button><button type="button" data-tab="compare" aria-pressed="false">Models compared</button><button type="button" data-tab="drape" aria-pressed="false">Drapery</button><button type="button" data-tab="cumul" aria-pressed="false">Cumulative</button><button type="button" data-tab="baujat" aria-pressed="false">Baujat</button><button type="button" data-tab="galbraith" aria-pressed="false">Galbraith</button><button type="button" data-tab="data" aria-pressed="false">Inspect the data</button></div>');
    o.push('<div class="stats sans" id="ahm-stats"></div>');
    o.push('<figure><div id="ahm-plot">' + (fallback) + '</div><figcaption id="ahm-cap"></figcaption><div class="tools sans" id="ahm-figtools"><button type="button" id="ahm-dl-svg">Save figure (.svg)</button><button type="button" id="ahm-dl-png">Save figure (.png)</button></div></figure>');
    o.push('<div class="live" id="ahm-live" role="status"></div>');
    o.push('<div class="tip" id="ahm-tip" role="presentation"></div>');
    return o.join("\n");
  }

  function build(c) {
    var fx = c.fx, an = c.an, A = c.A || global.AlmAnalyse, bi = c.buildInfo || global.AlmBuildInfo || {}, Rep = global.AlmReport;
    c.A = A;
    var P = payload(c); P.app = { name: "Ahmadmeta", page: "Analyse my data", version: bi.version || "", sha: bi.shortSha || "", url: bi.url || "" };
    var raw = String(c.text || "").replace(/\r\n?/g, "\n"), hash = c.dataHash || sha256Hex(raw);
    var title = c.title || "Meta-analysis report", o = [];
    var csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
    o.push('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="' + csp + '"><title>' + esc(title) + '</title><style>' + CSS + '</style></head><body><main>');
    o.push('<div class="mast"><span>Ahmadmeta</span><span>Analysis report' + (bi.version ? " &middot; " + esc(bi.version) + (bi.shortSha && bi.shortSha !== "0000000" ? " (" + esc(bi.shortSha) + ")" : "") : "") + '</span></div>');
    o.push('<p class="kick">Meta-analysis</p><h1>' + esc(title) + '</h1>');
    o.push('<p class="dek">' + esc(P.counts) + '; random effects, ' + esc(an.method) + (an.knha ? ', Hartung-Knapp interval (variance factor at least 1)' : '') + '.</p>');
    o.push('<p class="meta">' + (c.when ? esc(c.when) + ' &middot; ' : '') + 'Made in the reader\'s browser by Ahmadmeta, Analyse my data' + (bi.version ? ', version ' + esc(bi.version) : '') + '. The data stayed on the computer that made this file. This file makes no network request, and the data, the results and the R script are inside it.</p>');
    o.push('<div class="big" aria-live="polite"><span id="ahm-pool">' + esc(P.pooled.str) + '</span><small id="ahm-pool-sub">Pooled ' + esc(P.measure) + ', all ' + P.k + ' studies</small></div>');
    (c.interpretation || []).forEach(function (t) { o.push('<p>' + esc(t) + '</p>'); });
    o.push(explorerHtml(P, Rep && Rep.forestSvg ? Rep.forestSvg(fx, an) : ''));
    o.push('<h2>Studies</h2><div class="tw"><table><thead><tr><th>Study</th><th>Effect</th><th>95% CI</th><th>Weight %</th></tr></thead><tbody>');
    P.studies.forEach(function (s) { o.push('<tr><td>' + esc(s.label) + '</td><td>' + esc(s.estS) + '</td><td>' + esc(s.ciS) + '</td><td>' + esc(s.wS) + '</td></tr>'); });
    o.push('<tr><td><b>Pooled</b></td><td><b>' + esc(P.pooled.estS) + '</b></td><td><b>' + esc(P.pooled.ciS) + '</b></td><td>100</td></tr></tbody></table></div>');
    o.push('<p class="note">Heterogeneity: I&sup2; ' + esc(String(Math.round(an.I2))) + '%, &tau;&sup2; ' + esc(String(an.tau2.toPrecision(3))) + (P.pooled.pi ? '; 95% prediction interval ' + esc(P.pooled.pi.str) : '') + '.</p>');
    o.push('<h2>Checks on the data</h2>');
    if (!c.findings || !c.findings.length) o.push('<p>No problems found by the automatic checks (impossible values, duplicates, outliers). These checks do not replace reading the source papers.</p>');
    else { o.push('<ul>'); c.findings.forEach(function (f) { o.push('<li class="' + (f.severity === "error" ? "err" : f.severity === "warn" ? "warn" : "") + '">' + esc((f.severity === "error" ? "Problem: " : f.severity === "warn" ? "Check: " : "Note: ") + f.msg) + '</li>'); }); o.push('</ul>'); }
    if (fx.dropped && fx.dropped.length) o.push('<p class="warn">' + fx.dropped.length + ' row(s) could not be used and were left out: ' + esc(fx.dropped.map(function (d) { return d.label; }).join(", ")) + '.</p>');
    o.push('<h2>Methods</h2><p>' + esc(c.methods || "") + '</p>');
    o.push('<h2>Check against R</h2>');
    if (c.rcheck && c.rcheck.line) o.push('<p>Comparison with R run in the browser: <b>' + esc(c.rcheck.line) + '</b>' + (c.rcheck.versions ? ' (' + esc(c.rcheck.versions) + ')' : '') + '.</p>');
    else o.push('<p>The pooled result has <b>not</b> been compared with R for this report. Run the R script below (metafor), or press "Check in R" on the page before making the report.</p>');
    o.push('<pre id="ahm-rscript" tabindex="0">' + esc(c.script || "") + '</pre>');
    o.push('<h2>Data and downloads</h2><div class="tools sans"><button type="button" id="ahm-dl-data">Data as entered</button><button type="button" id="ahm-dl-csv">Study results (.csv)</button><button type="button" id="ahm-dl-json">All results (.json)</button><button type="button" id="ahm-dl-r">R script</button><button type="button" id="ahm-print">Print / save as PDF</button></div>');
    o.push('<p class="note">The downloads need JavaScript. If it is off, the data, the results and the R script are all visible on this page.</p>');
    o.push('<h2>Provenance</h2><p class="note">Made by Ahmadmeta' + (bi.version ? ' ' + esc(bi.version) : '') + (bi.sha && !/^0+$/.test(bi.sha) ? ', commit ' + esc(bi.sha) : '') + (bi.url ? ' (' + esc(bi.url) + ')' : '') + '. Every number in this file was produced by the same functions the analysis page uses; the script inside only draws them and switches between the stored leave-one-out results.</p>');
    o.push('<p class="note">SHA-256 of the data as entered:<br><span class="stamp" id="ahm-hash">' + esc(hash) + '</span><br><span class="stamp">Stored when made: <span id="ahm-hash-want">' + esc(hash) + '</span></span> <span class="stamp" id="ahm-hash-ok"></span></p>');
    o.push('<p class="note">Automatic checks and wording are rule-based aids. They do not assess risk of bias, whether studies are comparable, or whether the pooled number answers your question.</p>');
    o.push('<script type="application/json" id="ahm-data">' + jsonSafe(P) + '</script>');
    var tbl = null; try { var pt = A.parseTable(raw); if (pt && pt.headers && pt.rows) tbl = { headers: pt.headers.map(String), rows: pt.rows.slice(0, 2000).map(function (r) { return [].slice.call(r).map(function (x) { return String(x === undefined || x === null ? "" : x); }); }) }; } catch (e) { tbl = null; }
    o.push('<script type="application/json" id="ahm-raw">' + jsonSafe({ text: raw, table: tbl }) + '</script>');
    o.push('<script>' + SCRIPT + '</script></main></body></html>');
    return o.join("\n");
  }
  var api = { build: build, payload: payload, explorerHtml: explorerHtml, SCRIPT: SCRIPT, CSS: CSS, esc: esc, jsonSafe: jsonSafe };
  global.AlmEditorialReport = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
