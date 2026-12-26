/* shared/plan-figures.js -- AlmPlanFigures: the drawings for an analysis plan (shared/analysis-plan.js) as SVG text.
 * forest, funnel, bubble (trend across studies), roc, network, curve (dose-response). Values come in on the analysis scale
 * and the axis is labelled on the reader's scale. One colour for data (--accent) and the text colour for the pooled result,
 * so both page themes work. Pure functions; every label is escaped. Every figure has the same numbers in a table or in words. */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports, Z = 1.959964;
  function U() { return (global.AlmPlan || require("./analysis-plan.js")).u; }
  function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function cut(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + "\u2026" : s; }
  function r1(x) { return Math.round(x * 100) / 100; }
  var DATA = "var(--accent,#2c5e8a)", INK = "var(--ink,#15181d)", GRID = "var(--border-strong,#7a8294)", SOFT = "var(--accent-soft,#e8f0f7)", PAPER = "var(--panel,#fff)";
  function open(w, h, label) { return ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(label) + '" font-size="12" style="min-width:' + Math.min(w, 480) + 'px;max-width:' + w + 'px;width:100%">']; }
  function line(x1, y1, x2, y2, c, w, dash) { return '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" stroke="' + c + '" stroke-width="' + (w || 1) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + "/>"; }
  function text(x, y, s, o) { o = o || {}; return '<text x="' + r1(x) + '" y="' + r1(y) + '"' + (o.a ? ' text-anchor="' + o.a + '"' : "") + (o.b ? ' font-weight="600"' : "") + ">" + esc(s) + "</text>"; }
  function ticks(lo, hi, n) { var s = Math.pow(10, Math.floor(Math.log10((hi - lo) / n))), e = (hi - lo) / n / s, st = s * (e >= 7 ? 10 : e >= 3 ? 5 : e >= 1.5 ? 2 : 1), t = [], v = Math.ceil(lo / st - 1e-9) * st; for (; v <= hi + 1e-9 * st; v += st) t.push(Math.abs(v) < st * 1e-9 ? 0 : v); return t; }
  // tick marks on the reader's scale, returned as [position on the analysis scale, label]
  function scaleTicks(lo, hi, sc) {
    if (sc === "log") {
      var L = Math.exp(lo), H = Math.exp(hi), c = []; if (hi - lo < 0.9) return ticks(L, H, 4).filter(function (v) { return v > 0; }).map(function (v) { return [Math.log(v), String(+v.toPrecision(3))]; });
      for (var p = Math.floor(Math.log10(L)); p <= Math.ceil(Math.log10(H)); p++) [1, 2, 5].forEach(function (m) { var v = m * Math.pow(10, p); if (v >= L && v <= H) c.push(v); });
      if (c.length > 7) c = c.filter(function (v) { return /^1(e|0*$)/.test(String(v)) || /^0?\.?0*1$/.test(String(v)) || Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9; });
      return c.map(function (v) { return [Math.log(v), String(+v.toPrecision(3))]; });
    }
    if (sc === "fisher") return ticks(Math.tanh(lo), Math.tanh(hi), 5).filter(function (v) { return Math.abs(v) < 1; }).map(function (v) { return [0.5 * Math.log((1 + v) / (1 - v)), String(+v.toPrecision(3))]; });
    if (sc === "logit") { var b = function (v) { return 1 / (1 + Math.exp(-v)); }; return ticks(b(lo), b(hi), 5).filter(function (v) { return v > 0 && v < 1; }).map(function (v) { return [Math.log(v / (1 - v)), String(+v.toPrecision(3))]; }); }
    return ticks(lo, hi, 5).map(function (v) { return [v, String(+v.toPrecision(6))]; });
  }
  function span(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return [s[0], s[s.length - 1]]; }

  // rows: [{ label, mu, lo, hi, w (0..1), kind: "study" | "pool" | "alt" | "range" }]
  function forest(rows, o) {
    var u = U(), sc = o.scale, left = 200, plot = 270, W = 640, rh = 21, top = 26, H = top + rows.length * rh + 40, nul = sc === "logit" ? null : 0;
    var used = rows.filter(function (r) { return isFinite(r.lo) && isFinite(r.hi); }); if (!used.length) return "";
    // the axis covers the estimates and most of the intervals; longer intervals end in an arrow
    var mus = span(used.map(function (r) { return r.mu; }).concat(nul === null ? [] : [nul])), half = used.map(function (r) { return (r.hi - r.lo) / 2; }).sort(function (a, b) { return a - b; }), q = half[Math.floor(half.length * 0.75)];
    var full = span(used.map(function (r) { return r.lo; }).concat(used.map(function (r) { return r.hi; }), nul === null ? [] : [nul])), lo = Math.max(full[0], mus[0] - 1.3 * q), hi = Math.min(full[1], mus[1] + 1.3 * q), pad = (hi - lo) * 0.04 || 1; lo -= pad; hi += pad;
    function x(v) { return left + (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * plot; }
    var s = open(W, H, o.label || "Forest plot"), end = top + rows.length * rh + 4;
    s.push(text(4, 15, o.head || "Study", { b: 1 }), text(W - 4, 15, (o.name || "Effect") + " (95% interval)", { a: "end", b: 1 }));
    if (nul !== null) s.push(line(x(nul), top - 4, x(nul), end, GRID, 1));
    rows.forEach(function (r, i) {
      var y = top + i * rh + rh / 2, bold = r.kind === "pool", tip = "<title>" + esc(r.label + ": " + u.ci(r, sc)) + "</title>";
      s.push("<g>" + tip + '<rect x="0" y="' + (y - rh / 2) + '" width="' + W + '" height="' + rh + '" fill="transparent"/>', text(4, y + 4, cut(r.label, 31), { b: bold }));
      if (isFinite(r.lo) && isFinite(r.hi)) {
        if (r.kind === "pool") { s.push('<polygon points="' + [[r.lo, 0], [r.mu, -6], [r.hi, 0], [r.mu, 6]].map(function (p) { return r1(x(p[0])) + "," + r1(y + p[1]); }).join(" ") + '" fill="' + INK + '"/>'); }
        else {
          s.push(line(x(r.lo), y, x(r.hi), y, r.kind === "range" ? INK : DATA, r.kind === "range" ? 4 : 2));
          if (r.lo < lo) s.push('<path d="M' + r1(left + 6) + " " + (y - 4) + "L" + left + " " + y + "L" + r1(left + 6) + " " + (y + 4) + '" fill="none" stroke="' + DATA + '" stroke-width="2"/>');
          if (r.hi > hi) s.push('<path d="M' + r1(left + plot - 6) + " " + (y - 4) + "L" + (left + plot) + " " + y + "L" + r1(left + plot - 6) + " " + (y + 4) + '" fill="none" stroke="' + DATA + '" stroke-width="2"/>');
          if (r.kind !== "range" && r.mu >= lo && r.mu <= hi) { var d = r.w !== undefined ? 5 + 9 * Math.sqrt(r.w) : 8; s.push('<rect x="' + r1(x(r.mu) - d / 2) + '" y="' + r1(y - d / 2) + '" width="' + r1(d) + '" height="' + r1(d) + '" fill="' + DATA + '" stroke="' + PAPER + '"/>'); }
        }
      }
      s.push(text(W - 4, y + 4, r.kind === "range" ? u.fmt(u.back(r.lo, sc)) + " to " + u.fmt(u.back(r.hi, sc)) : u.ci(r, sc), { a: "end", b: bold }), "</g>");
    });
    s.push(line(left, end, left + plot, end, GRID, 1)); scaleTicks(lo, hi, sc).forEach(function (t) { s.push(line(x(t[0]), end, x(t[0]), end + 4, GRID, 1), text(x(t[0]), end + 17, t[1], { a: "middle" })); });
    if (o.sides) s.push(text(left, end + 32, o.sides[0]), text(left + plot, end + 32, o.sides[1], { a: "end" }));
    s.push("</svg>"); return s.join("");
  }

  function frame(w, h, label, xl, yl) { var s = open(w, h, label); s.L = 56; s.R = 14; s.T = 12; s.B = 44; s.w = w; s.h = h; s.push(text((s.L + w - s.R) / 2, h - 6, xl, { a: "middle" }), '<text transform="translate(13 ' + (h - s.B + s.T) / 2 + ') rotate(-90)" text-anchor="middle">' + esc(yl) + "</text>"); return s; }
  function axes(s, X, Y, tx, ty) { tx.forEach(function (t) { s.push(line(X(t[0]), s.h - s.B, X(t[0]), s.h - s.B + 4, GRID), text(X(t[0]), s.h - s.B + 17, t[1], { a: "middle" })); }); ty.forEach(function (t) { s.push(line(s.L - 4, Y(t[0]), s.L, Y(t[0]), GRID), text(s.L - 7, Y(t[0]) + 4, t[1], { a: "end" })); }); s.push(line(s.L, s.h - s.B, s.w - s.R, s.h - s.B, GRID), line(s.L, s.T, s.L, s.h - s.B, GRID)); }
  function dot(x, y, r, tip) { return '<g><title>' + esc(tip) + '</title><circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + Math.max(12, r1(r)) + '" fill="transparent"/><circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + r1(r) + '" fill="' + DATA + '" stroke="' + PAPER + '" stroke-width="1.5"/></g>'; }

  // studies: [{ label, yi, vi }]
  function funnel(studies, mu, o) {
    var u = U(), se = studies.map(function (q) { return Math.sqrt(q.vi); }), m = Math.max.apply(null, se) * 1.06, r = span(studies.map(function (q) { return q.yi; }).concat([mu - Z * m, mu + Z * m])), s = frame(480, 320, "Funnel plot", o.name + " in each study", "Standard error"), p = (r[1] - r[0]) * 0.03;
    var X = function (v) { return s.L + (v - r[0] + p) / (r[1] - r[0] + 2 * p) * (s.w - s.L - s.R); }, Y = function (e) { return s.T + e / m * (s.h - s.T - s.B); };
    s.push('<polygon points="' + [X(mu) + "," + Y(0), X(mu - Z * m) + "," + Y(m), X(mu + Z * m) + "," + Y(m)].join(" ") + '" fill="' + SOFT + '"/>', line(X(mu), Y(0), X(mu), Y(m), INK, 1.5)); axes(s, X, Y, scaleTicks(r[0], r[1], o.scale), ticks(0, m, 4).map(function (v) { return [v, String(+v.toPrecision(3))]; }));
    studies.forEach(function (q, i) { s.push(dot(X(q.yi), Y(se[i]), 5, q.label + ": " + u.fmt(u.back(q.yi, o.scale)) + ", standard error " + u.fmt(se[i]))); }); s.push("</svg>"); return s.join("");
  }
  function bubble(b, o) {
    var u = U(), w = b.v.map(function (v) { return 1 / (v + b.tau2); }), mw = Math.max.apply(null, w), xr = span(b.x), fit = function (x) { return b.a + b.b * x; }, yr = span(b.y.concat([fit(xr[0]), fit(xr[1])])), s = frame(480, 320, "Effect in each study against " + b.name, b.name, o.name), px = (xr[1] - xr[0]) * 0.06, py = (yr[1] - yr[0]) * 0.08 || 1;
    var X = function (v) { return s.L + (v - xr[0] + px) / (xr[1] - xr[0] + 2 * px) * (s.w - s.L - s.R); }, Y = function (v) { return s.h - s.B - (v - yr[0] + py) / (yr[1] - yr[0] + 2 * py) * (s.h - s.T - s.B); };
    axes(s, X, Y, ticks(xr[0], xr[1], 5).map(function (v) { return [v, String(+v.toPrecision(6))]; }), scaleTicks(yr[0], yr[1], o.scale)); s.push(line(X(xr[0]), Y(fit(xr[0])), X(xr[1]), Y(fit(xr[1])), INK, 2));
    b.x.forEach(function (x, i) { s.push(dot(X(x), Y(b.y[i]), 4 + 9 * Math.sqrt(w[i] / mw), (b.lab ? b.lab[i] + ": " : "") + b.name + " " + x + ", " + u.fmt(u.back(b.y[i], o.scale)))); }); s.push("</svg>"); return s.join("");
  }
  function roc(d) {
    var s = frame(420, 400, "Summary ROC plot", "False-positive rate (1 - specificity)", "Sensitivity"), X = function (v) { return s.L + v * (s.w - s.L - s.R); }, Y = function (v) { return s.h - s.B - v * (s.h - s.T - s.B); }, path = function (a) { return a.map(function (p, i) { return (i ? "L" : "M") + r1(X(p[0])) + " " + r1(Y(p[1])); }).join(""); }, t = [0, 0.2, 0.4, 0.6, 0.8, 1].map(function (v) { return [v, String(v)]; }), m = Math.max.apply(null, d.points.map(function (p) { return p.n || 1; }));
    axes(s, X, Y, t, t); if (d.prediction && d.prediction.length) s.push('<path d="' + path(d.prediction) + 'Z" fill="none" stroke="' + GRID + '" stroke-dasharray="4 4"/>'); if (d.region && d.region.length) s.push('<path d="' + path(d.region) + 'Z" fill="' + SOFT + '" stroke="' + INK + '"/>'); if (d.curve && d.curve.length) s.push('<path d="' + path(d.curve) + '" fill="none" stroke="' + INK + '" stroke-width="2"/>');
    d.points.forEach(function (p) { if (isFinite(p.fpr) && isFinite(p.sens)) s.push(dot(X(p.fpr), Y(p.sens), 4 + 6 * Math.sqrt((p.n || 1) / m), (p.label || "") + ": sensitivity " + (100 * p.sens).toFixed(0) + "%, specificity " + (100 * (1 - p.fpr)).toFixed(0) + "%")); });
    if (d.summary) s.push('<rect x="' + r1(X(d.summary.fpr) - 5) + '" y="' + r1(Y(d.summary.sens) - 5) + '" width="10" height="10" fill="' + INK + '" stroke="' + PAPER + '"><title>Average of the studies</title></rect>'); s.push("</svg>"); return s.join("");
  }
  function network(d) {
    var W = 520, H = 380, cx = W / 2, cy = H / 2, k = d.nodes.length, R = 125, s = open(W, H, "Network of " + k + " treatments"), pos = {}, mn = Math.max.apply(null, d.nodes.map(function (n) { return n.n || 1; })), me = Math.max.apply(null, d.edges.map(function (e) { return e.studies; }).concat([1]));
    d.nodes.forEach(function (n, i) { var a = -Math.PI / 2 + 2 * Math.PI * i / k; pos[n.name] = [cx + R * Math.cos(a), cy + R * Math.sin(a), a]; });
    d.edges.forEach(function (e) { var a = pos[e.a], b = pos[e.b]; if (!a || !b) return; s.push("<g><title>" + esc(e.a + " against " + e.b + ": " + U().plural(e.studies, "study")) + "</title>" + line(a[0], a[1], b[0], b[1], "transparent", 14) + line(a[0], a[1], b[0], b[1], GRID, 1.5 + 6 * e.studies / me) + "</g>"); });
    d.nodes.forEach(function (n) { var p = pos[n.name], r = 6 + 10 * Math.sqrt((n.n || 1) / mn), c = Math.cos(p[2]), y = Math.sin(p[2]); s.push(dot(p[0], p[1], r, n.name + (n.n ? ": " + n.n + " people" : "") + (n.studies ? " in " + U().plural(n.studies, "study") : "")), text(p[0] + (r + 6) * c, p[1] + (r + 6) * y + 4 + 6 * y, cut(n.name, k > 12 ? 16 : 20), { a: Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end" })); });
    s.push("</svg>"); return s.join("");
  }
  function curve(d, o) {
    var u = U(), xr = span(d.x.concat(d.points.map(function (p) { return p.x; }))), fin = d.mu.concat(d.points.map(function (p) { return p.y; })), my = span(fin), room = (my[1] - my[0]) || 0.5, yr = [Math.max(my[0] - room, span(d.lo)[0]), Math.min(my[1] + room, span(d.hi)[1])]; yr = [Math.min(yr[0], my[0]), Math.max(yr[1], my[1])]; if (yr[0] === yr[1]) yr = [yr[0] - 1, yr[1] + 1];
    var s = frame(520, 340, "Effect by " + d.doseName, d.doseName, o.name + " against " + d.doseName + " " + d.ref), X = function (v) { return s.L + 6 + (v - xr[0]) / (xr[1] - xr[0] || 1) * (s.w - s.L - s.R - 12); }, Y = function (v) { v = Math.min(yr[1], Math.max(yr[0], v)); return s.h - s.B - 4 - (v - yr[0]) / (yr[1] - yr[0]) * (s.h - s.T - s.B - 8); };
    s.push('<path d="' + d.x.map(function (x, i) { return (i ? "L" : "M") + r1(X(x)) + " " + r1(Y(d.hi[i])); }).join("") + d.x.map(function (x, i) { return "L" + r1(X(d.x[d.x.length - 1 - i])) + " " + r1(Y(d.lo[d.x.length - 1 - i])); }).join("") + 'Z" fill="' + SOFT + '"/>');
    if (yr[0] < 0 && yr[1] > 0) s.push(line(s.L, Y(0), s.w - s.R, Y(0), GRID, 1, "3 3")); axes(s, X, Y, ticks(xr[0], xr[1], 6).map(function (v) { return [v, String(+v.toPrecision(6))]; }), scaleTicks(yr[0], yr[1], o.scale)); s.push('<path d="' + d.x.map(function (x, i) { return (i ? "L" : "M") + r1(X(x)) + " " + r1(Y(d.mu[i])); }).join("") + '" fill="none" stroke="' + INK + '" stroke-width="2"/>');
    var ws = d.points.filter(function (p) { return p.se > 0; }).map(function (p) { return 1 / p.se; }), m = ws.length ? Math.max.apply(null, ws) : 1; d.points.forEach(function (p) { s.push(dot(X(p.x), Y(p.y), p.se > 0 ? 3 + 5 * Math.sqrt(1 / p.se / m) : 3.5, p.study + ": " + d.doseName + " " + p.x + ", " + u.fmt(u.back(p.y, o.scale)))); }); s.push("</svg>"); return s.join("");
  }

  // The figure that belongs to one result, or "".
  function forResult(r, out) {
    var o = { scale: out.scale, name: out.name }; if (r.error) return "";
    if (r.roc) return roc(r.roc); if (r.network) return network(r.network); if (r.curve) return curve(r.curve, o); if (r.bubble) return bubble(r.bubble, o);
    if (r.funnel && out.ctx.S && out.ctx.S.length && out.ctx.S[0].yi !== undefined) return funnel(out.ctx.S, U().dep("AlmMaCore", "ma-core.js").pool(out.ctx.y, out.ctx.v, { method: "REML" }).mu, o);
    if (r.studies && r.est.length) {
      var t2 = r.fit ? r.fit.tau2 : 0, w = r.studies.map(function (s) { return 1 / (s.vi + (t2 || 0)); }), mw = Math.max.apply(null, w), p = r.est[0];
      var rows = r.studies.map(function (s, i) { var e = Math.sqrt(s.vi); return { label: s.label, mu: s.yi, lo: s.yi - Z * e, hi: s.yi + Z * e, w: w[i] / mw, kind: "study" }; }).concat([{ label: r.est[0].label, mu: p.mu, lo: p.lo, hi: p.hi, kind: "pool" }]); if (r.pi) rows.push({ label: "Expected in a new study", mu: p.mu, lo: r.pi.lo, hi: r.pi.hi, kind: "range" });
      return forest(rows, o);
    }
    if (r.forest && r.est.length) return forest(r.est.map(function (e) { return { label: e.label, mu: e.mu, lo: e.lo, hi: e.hi, kind: "alt" }; }), { scale: o.scale, name: o.name, head: " ", label: r.title });
    return "";
  }
  function overview(out) { var R = out.overview.rows; return R.length < 2 ? "" : forest(R.map(function (e) { return { label: e.label, mu: e.mu, lo: e.lo, hi: e.hi, kind: e.primary ? "pool" : "alt" }; }), { scale: out.scale, name: out.name, head: "Analysis", label: "Main analysis and alternatives" }); }

  var api = { forest: forest, funnel: funnel, bubble: bubble, roc: roc, network: network, curve: curve, forResult: forResult, overview: overview, _ticks: scaleTicks };
  global.AlmPlanFigures = api; if (isNode) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
