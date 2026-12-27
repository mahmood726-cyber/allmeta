/* AlmReport: one self-contained HTML report for an Analyse my data run.
 * build(ctx) -> string. No network, no script in the output, all user text escaped.
 * ctx: { title, fx, an, findings[{severity,msg}], interpretation[], methods, script, rcheck:{line,versions}|null, source }
 * Pure and deterministic (no clock): the caller passes ctx.when if it wants a date line. */
(function (global) {
  "use strict";
  function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function fmt(x) { if (!isFinite(x)) return "NA"; var a = Math.abs(x); return x.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3); }
  function back(v, sc) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
  var Z = 1.959964;

  function forestSvg(fx, an) {
    var k = fx.studies.length, rowH = 22, top = 34, left = 190, plotW = 360, right = 150, W = left + plotW + right, H = top + (k + 2) * rowH + 30;
    var lo = Infinity, hi = -Infinity;
    fx.studies.forEach(function (s) { var se = Math.sqrt(s.vi); lo = Math.min(lo, s.yi - Z * se); hi = Math.max(hi, s.yi + Z * se); });
    lo = Math.min(lo, an.lo, 0); hi = Math.max(hi, an.hi, 0); if (hi === lo) { hi += 1; lo -= 1; }
    var pad = (hi - lo) * 0.05; lo -= pad; hi += pad;
    function x(v) { return left + (v - lo) / (hi - lo) * plotW; }
    var nullV = fx.scale === "log" ? 0 : 0, o = [];
    o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Forest plot" font-family="sans-serif" font-size="12">');
    o.push('<text x="4" y="18" font-weight="bold">Study</text><text x="' + (left + plotW + 8) + '" y="18" font-weight="bold">Effect (95% CI)</text>');
    var wsum = 0, w = fx.studies.map(function (s) { var t = 1 / (s.vi + an.tau2); wsum += t; return t; });
    o.push('<line x1="' + x(nullV) + '" x2="' + x(nullV) + '" y1="' + (top - 6) + '" y2="' + (top + (k + 1) * rowH) + '" stroke="#888" stroke-dasharray="3 3"/>');
    fx.studies.forEach(function (s, i) {
      var y = top + i * rowH + rowH / 2, se = Math.sqrt(s.vi), a = s.yi - Z * se, b = s.yi + Z * se, side = 4 + 8 * Math.sqrt(w[i] / wsum * k) / 2;
      o.push('<text x="4" y="' + (y + 4) + '">' + esc(String(s.label).slice(0, 28)) + '</text>');
      o.push('<line x1="' + x(a) + '" x2="' + x(b) + '" y1="' + y + '" y2="' + y + '" stroke="#333"/>');
      o.push('<rect x="' + (x(s.yi) - side / 2) + '" y="' + (y - side / 2) + '" width="' + side + '" height="' + side + '" fill="#1d4ed8"/>');
      o.push('<text x="' + (left + plotW + 8) + '" y="' + (y + 4) + '">' + fmt(back(s.yi, fx.scale)) + ' (' + fmt(back(a, fx.scale)) + ' to ' + fmt(back(b, fx.scale)) + ')</text>');
    });
    var yp = top + k * rowH + rowH / 2 + 6;
    o.push('<polygon points="' + x(an.lo) + ',' + yp + ' ' + x(an.mu) + ',' + (yp - 8) + ' ' + x(an.hi) + ',' + yp + ' ' + x(an.mu) + ',' + (yp + 8) + '" fill="#b91c1c"/>');
    o.push('<text x="4" y="' + (yp + 4) + '" font-weight="bold">Random-effects pool</text>');
    o.push('<text x="' + (left + plotW + 8) + '" y="' + (yp + 4) + '" font-weight="bold">' + fmt(an.shown.est) + ' (' + fmt(an.shown.lo) + ' to ' + fmt(an.shown.hi) + ')</text>');
    var ya = H - 22;
    o.push('<line x1="' + left + '" x2="' + (left + plotW) + '" y1="' + ya + '" y2="' + ya + '" stroke="#333"/>');
    [lo + pad, (lo + hi) / 2, hi - pad].forEach(function (v) { o.push('<line x1="' + x(v) + '" x2="' + x(v) + '" y1="' + ya + '" y2="' + (ya + 4) + '" stroke="#333"/><text x="' + x(v) + '" y="' + (ya + 16) + '" text-anchor="middle">' + fmt(back(v, fx.scale)) + '</text>'); });
    o.push('</svg>');
    return o.join("");
  }

  function funnelSvg(fx, an) {
    var W = 460, H = 320, L = 50, R = 20, T = 20, B = 46, n = fx.studies.length;
    var ses = fx.studies.map(function (s) { return Math.sqrt(s.vi); }), maxSe = Math.max.apply(null, ses) * 1.05 || 1;
    var lo = Infinity, hi = -Infinity;
    fx.studies.forEach(function (s, i) { lo = Math.min(lo, s.yi); hi = Math.max(hi, s.yi); });
    lo = Math.min(lo, an.mu - Z * maxSe); hi = Math.max(hi, an.mu + Z * maxSe);
    function x(v) { return L + (v - lo) / (hi - lo) * (W - L - R); }
    function y(se) { return T + se / maxSe * (H - T - B); }
    var o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Funnel plot" font-family="sans-serif" font-size="12">'];
    o.push('<polygon points="' + x(an.mu) + ',' + y(0) + ' ' + x(an.mu - Z * maxSe) + ',' + y(maxSe) + ' ' + x(an.mu + Z * maxSe) + ',' + y(maxSe) + '" fill="#eef2ff" stroke="#9ca3af"/>');
    o.push('<line x1="' + x(an.mu) + '" x2="' + x(an.mu) + '" y1="' + y(0) + '" y2="' + y(maxSe) + '" stroke="#b91c1c"/>');
    fx.studies.forEach(function (s, i) { o.push('<circle cx="' + x(s.yi) + '" cy="' + y(ses[i]) + '" r="4" fill="#1d4ed8"><title>' + esc(s.label) + '</title></circle>'); });
    o.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="#333"/><line x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '" stroke="#333"/>');
    o.push('<text x="' + ((L + W - R) / 2) + '" y="' + (H - 12) + '" text-anchor="middle">Effect' + (fx.scale === "log" ? " (log scale, labelled on the ratio scale)" : "") + '</text>');
    [lo, (lo + hi) / 2, hi].forEach(function (v) { o.push('<text x="' + x(v) + '" y="' + (H - B + 16) + '" text-anchor="middle">' + fmt(back(v, fx.scale)) + '</text>'); });
    o.push('<text x="14" y="' + (T + 10) + '">SE 0</text><text x="8" y="' + (H - B) + '">SE ' + fmt(maxSe) + '</text>');
    o.push('</svg>');
    return o.join("");
  }

  function build(c) {
    var fx = c.fx, an = c.an, o = [];
    o.push('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(c.title || "Meta-analysis report") + '</title>');
    o.push('<style>body{font:15px/1.5 system-ui,sans-serif;max-width:56rem;margin:2rem auto;padding:0 1rem;color:#111}h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:2rem;border-bottom:1px solid #ddd}pre{background:#f6f6f6;padding:.75rem;overflow:auto;font-size:12px}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.25rem .5rem;text-align:left}svg{max-width:100%;height:auto}.warn{color:#8a4b00}.err{color:#a40000}.note{color:#555;font-size:13px}</style></head><body>');
    o.push('<h1>' + esc(c.title || "Meta-analysis report") + '</h1>');
    if (c.when) o.push('<p class="note">' + esc(c.when) + '</p>');
    o.push('<p class="note">Made in your browser by allmeta (Analyse my data). The data never left your computer. This file contains no scripts and loads nothing from the internet.</p>');
    o.push('<h2>Result</h2><p><b>Pooled ' + esc(c.measureName || fx.measure || "effect") + ': ' + fmt(an.shown.est) + ' (95% CI ' + fmt(an.shown.lo) + ' to ' + fmt(an.shown.hi) + ')</b></p>');
    o.push('<p>' + an.k + ' studies; random effects, ' + esc(an.method) + (an.knha ? ", Hartung-Knapp interval" : "") + (an.shown.pi ? "; 95% prediction interval " + fmt(an.shown.pi.lo) + " to " + fmt(an.shown.pi.hi) : "") + '; I-squared ' + fmt(an.I2) + '%, tau-squared ' + fmt(an.tau2) + '.</p>');
    (c.interpretation || []).forEach(function (t) { o.push('<p>' + esc(t) + '</p>'); });
    o.push('<h2>Forest plot</h2>' + forestSvg(fx, an));
    o.push('<h2>Funnel plot</h2>' + (an.k >= 3 ? funnelSvg(fx, an) : '<p class="note">Fewer than 3 studies: no funnel plot.</p>'));
    if (an.k < 10) o.push('<p class="note">With fewer than 10 studies a funnel plot cannot reliably show small-study effects; read it as a picture, not a test.</p>');
    o.push('<h2>Checks on the data</h2>');
    if (!c.findings || !c.findings.length) o.push('<p>No problems found by the automatic checks (impossible values, duplicates, outliers). These checks do not replace reading the source papers.</p>');
    else { o.push('<ul>'); c.findings.forEach(function (f) { o.push('<li class="' + (f.severity === "error" ? "err" : f.severity === "warn" ? "warn" : "") + '">' + esc((f.severity === "error" ? "Problem: " : f.severity === "warn" ? "Check: " : "Note: ") + f.msg) + '</li>'); }); o.push('</ul>'); }
    if (fx.noEvents && fx.noEvents.length) o.push('<p class="warn">' + esc(fx.noEvents.length + ' study(ies) without events in either arm (or, for the odds ratio, with only events in both arms) were left out of the pooled ratio: ' + fx.noEvents.map(function (d) { return d.label; }).join(", ")) + '.</p>');
    if (fx.dropped && fx.dropped.length) o.push('<p class="warn">' + fx.dropped.length + ' row(s) could not be used and were left out: ' + esc(fx.dropped.map(function (d) { return d.label; }).join(", ")) + '.</p>');
    o.push('<h2>Methods paragraph</h2><p>' + esc(c.methods || "") + '</p>');
    o.push('<h2>R script (metafor)</h2><pre>' + esc(c.script || "") + '</pre>');
    o.push('<h2>What was and was not checked</h2>');
    if (c.rcheck && c.rcheck.line) o.push('<p>Check against R run in the browser: <b>' + esc(c.rcheck.line) + '</b>' + (c.rcheck.versions ? ' (' + esc(c.rcheck.versions) + ')' : '') + '.</p>');
    else o.push('<p>The pooled result has <b>not</b> been compared with R for this report. Run the R script above, or press "Check in R" on the page before making this report.</p>');
    o.push('<p class="note">Automatic checks and wording are rule-based aids. They do not assess risk of bias, whether studies are comparable, or whether the pooled number answers your question.</p>');
    o.push('</body></html>');
    return o.join("\n");
  }
  var api = { build: build, esc: esc, forestSvg: forestSvg, funnelSvg: funnelSvg };
  global.AlmReport = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
