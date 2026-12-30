/* funnel-plot/sunset.js
 * Power-enhanced ("sunset") funnel plot (Kossmeier, Tran and Voracek, 2020), the page's version of
 * metaviz::viz_sunset(): a funnel plot whose background shows the power each study has, at its standard error, to
 * detect an assumed true effect with a two-sided test, together with the power-based summaries metaviz prints under
 * the plot: median power, the true effects needed for a median power of 33% and 66% (d33, d66), the expected (E) and
 * observed (O) number of significant studies, the test of excess significance, and the R-Index.
 *
 *   power(se) = P(|N(|delta| / se, 1)| > z),  z = the two-sided critical value for alpha.
 *
 * Same numbers as metaviz where metaviz is exact (median power, E, O, chi-square, R-Index). Different on purpose:
 *   - power bands: metaviz takes the nearest of 1,000 grid points; here the standard error at which power is 10, 20,
 *     ... 90% is solved for (bandsGrid() reproduces the grid);
 *   - d33 / d66: metaviz solves to a tolerance of 0.001 and rounds to two decimals, so small-unit data print "0" and
 *     large-unit data print "> 10"; here the value is solved to full precision and shown with significant digits;
 *   - test of excess significance: metaviz reports the two-sided chi-square p-value, which is also small when FEWER
 *     studies are significant than expected; here the one-sided p-value for an excess is given next to it;
 *   - when every study has power 1 (E = k) the chi-square is 0/0; metaviz prints "NANA", here that is said in words.
 * caption() reproduces the text metaviz prints.
 *
 * Has its own data box; nothing else on the page reads or changes it. Works under Node (module.exports) for tests.
 */
(function (global) {
  "use strict";
  var api = {};
  function refuse(m) { var e = new Error(m); e.refusal = true; throw e; }
  function finite(x) { return typeof x === "number" && isFinite(x); }
  function T() { return global.AlmTail || (typeof require === "function" ? require("../shared/upper-tail.js") : null); }
  function MA() { return global.AlmMaCore || (typeof require === "function" ? require("../shared/ma-core.js") : null); }
  function Q(z) { return T().pnormUpper(z); }                                   // upper tail of the standard normal
  // upper-tail quantile: start from ma-core's approximation, polish with Newton steps on the exact tail
  function qUpper(p) {
    if (!(p > 0 && p < 1)) return NaN;
    if (p > 0.5) return -qUpper(1 - p);
    var z = -MA()._qnorm(p), i;
    for (i = 0; i < 4; i++) { var d = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); if (!(d > 0)) break; var step = (Q(z) - p) / d; z += step / (1 + z * step / 2); if (Math.abs(step) < 1e-16 * Math.max(1, Math.abs(z))) break; }
    return z;
  }
  api._qUpper = qUpper;
  api.zcrit = function (alpha) { return qUpper(alpha / 2); };
  // power of a two-sided test at level alpha for a study with standard error se, when the true effect is delta
  api.power = function (se, delta, alpha) { var z = api.zcrit(alpha), ncp = Math.abs(delta) / se; return Q(z - ncp) + Q(z + ncp); };
  function powerNcp(ncp, z) { return Q(z - ncp) + Q(z + ncp); }
  function median(v) { var s = v.slice().sort(function (a, b) { return a - b; }), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
  function bisect(f, lo, hi) {                                                  // f increasing, f(lo) <= 0 <= f(hi)
    for (var i = 0; i < 200; i++) { var mid = lo + (hi - lo) / 2; if (mid === lo || mid === hi) break; if (f(mid) < 0) lo = mid; else hi = mid; }
    return lo + (hi - lo) / 2;
  }
  // non-centrality |delta| / se at which the power is `target` (alpha < target < 1)
  api.ncpFor = function (target, alpha) {
    if (!(target > alpha && target < 1)) return NaN;
    var z = api.zcrit(alpha), hi = 1; while (powerNcp(hi, z) < target) hi *= 2;
    return bisect(function (x) { return powerNcp(x, z) - target; }, 0, hi);
  };
  // true effect at which the median power of the studies is `target` (metaviz: d33, d66); null when alpha >= target
  api.dPower = function (se, alpha, target) {
    if (alpha >= target) return null;
    var z = api.zcrit(alpha), f = function (d) { return median(se.map(function (s) { return powerNcp(d / s, z); })) - target; }, hi = Math.max.apply(null, se);
    while (f(hi) < 0) hi *= 2;
    return bisect(f, 0, hi);
  };

  var STEPS = [0.1, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9];
  api.BANDS = ["0 - 10", "10 - 20", "20 - 30", "30 - 40", "40 - 60", "60 - 70", "70 - 80", "80 - 90", "90 - 100"];
  api.COLOURS = ["#D73027", "#F46D43", "#FDAE61", "#FEE08B", "#FFFFBF", "#D9EF8B", "#A6D96A", "#66BD63", "#1A9850"];   // RColorBrewer RdYlGn, 9 classes (from R)

  // R's round(x, digits) for display: the nearer of the two decimal neighbours, ties to even
  function rround(x, d) {
    if (!finite(x)) return x;
    var p = Math.pow(10, d), lo = Math.floor(x * p) / p, hi = Math.ceil(x * p) / p, dl = x - lo, dh = hi - x;
    if (dl < dh) return lo; if (dh < dl) return hi;
    return Math.round(lo * p) % 2 === 0 ? lo : hi;
  }
  api._rround = rround;

  // es, se: arrays. opts: { trueEffect (default: the pooled estimate), alpha = 0.05, method = "FE" | "DL" | "REML" }
  api.analyse = function (es, se, opts) {
    opts = opts || {};
    var k = es.length, i, alpha = opts.alpha === undefined || opts.alpha === null ? 0.05 : Number(opts.alpha), method = opts.method || "FE";
    if (k !== se.length) refuse("Effect sizes and standard errors differ in number.");
    if (k < 1) refuse("At least one study is needed.");
    for (i = 0; i < k; i++) { if (!finite(es[i])) refuse("Study " + (i + 1) + ": the effect size is not a number."); if (!finite(se[i]) || !(se[i] > 0)) refuse("Study " + (i + 1) + ": the standard error must be positive (metaviz: \"Non-positive standard errors supplied\")."); }
    if (!finite(alpha) || !(alpha > 0 && alpha < 1)) refuse("The significance level must be above 0 and below 1.");
    if (["FE", "DL", "REML"].indexOf(method) < 0) refuse('The pooling method must be FE, DL or REML.');
    var fit = MA().pool(es, se.map(function (s) { return s * s; }), { method: method });
    var given = opts.trueEffect !== undefined && opts.trueEffect !== null && opts.trueEffect !== "";
    var delta = given ? Number(opts.trueEffect) : fit.mu;
    if (!finite(delta)) refuse("The assumed true effect is not a number.");
    var z = api.zcrit(alpha), power = se.map(function (s) { return powerNcp(Math.abs(delta) / s, z); });
    var E = 0; for (i = 0; i < k; i++) E += power[i];
    var pvals = es.map(function (y, j) { return Math.min(1, 2 * Q(Math.abs(y / se[j]))); }), O = pvals.filter(function (p) { return p <= alpha; }).length;
    var degenerate = !(k - E > 1e-9 * k);                             // every study has power 1 to within rounding: 0 / 0
    var c2 = degenerate ? NaN : (O - E) * (O - E) / E + (O - E) * (O - E) / (k - E), pTes = c2 === c2 ? T().pchisqUpper(c2, 1) : NaN;
    var pExcess = c2 === c2 ? (O > E ? pTes / 2 : 1 - pTes / 2) : NaN;
    var med = median(power), Rraw = 2 * med - O / k, R = Math.min(1, Math.max(0, Rraw));
    var d33 = api.dPower(se, alpha, 0.33), d66 = api.dPower(se, alpha, 0.66);
    // standard error at which the power equals each band limit (none when the assumed effect is 0)
    var bandSe = STEPS.map(function (t) { return delta === 0 || t <= alpha ? null : Math.abs(delta) / api.ncpFor(t, alpha); });
    // plot limits as metaviz (standard error on the y axis)
    var maxS = Math.max.apply(null, se), minS = Math.min.apply(null, se), maxSe = maxS + (maxS !== minS ? (maxS - minS) * 0.1 : maxS * 0.1);
    var q975 = qUpper(0.025), q995 = qUpper(0.005), minX = Math.min(Math.min.apply(null, es), -q995 * maxSe), maxX = Math.max(Math.max.apply(null, es), q995 * maxSe), dx = maxX - minX;
    var notes = [];
    if (!given) notes.push("The assumed true effect is the pooled estimate (" + method + "), as metaviz does by default. Power computed at an estimate from the same studies is itself uncertain and, under selective publication, too high.");
    if (delta === 0) notes.push("With a true effect of 0 every study has power equal to the significance level, so there are no power bands.");
    if (c2 !== c2) notes.push("Every study has power 1 at this true effect, so the expected number of significant studies equals the number of studies and the test of excess significance is not defined (metaviz prints \"NANA\"" + (O < k ? ", or here \"< 0.001\" from a division by zero although fewer studies are significant than expected" : "") + ")." + (O < k ? " When the power is within rounding of 1 but not exactly 1 and fewer studies are significant than expected, R divides by a tiny non-zero number and prints an enormous chi-square (of the order of billions) with a p-value near 0; that number is rounding noise and says nothing about excess significance." : " When the power is within rounding of 1 but not exactly 1 and every study is significant, R prints a chi-square near 0 and a p-value near 1; that says nothing about excess significance either."));
    else if (O < E && pTes < 0.1) notes.push("Fewer studies are significant than expected (" + O + " against " + E.toFixed(2) + "). metaviz's p-value (" + fmtP(pTes) + ") is two-sided and is small here as well; it is not evidence of an excess of significant results. The one-sided p-value for an excess is " + fmtP(pExcess) + ".");
    if (k < 10) notes.push("With " + k + " " + (k === 1 ? "study" : "studies") + " the chi-square test of excess significance is rough; the page \"Publication bias tests\" has the exact binomial version.");
    var sigTies = pvals.filter(function (p) { return Math.abs(p - alpha) < 1e-9 * alpha && p !== alpha; }).length;
    if (sigTies) notes.push(sigTies + " p-value(s) lie within rounding of the significance level; whether they count as significant depends on the last digit.");
    return { k: k, alpha: alpha, method: method, summary: fit.mu, summarySe: fit.se, tau2: fit.tau2, trueEffect: delta, trueEffectGiven: given, z: z, es: es.slice(), se: se.slice(), power: power, pvals: pvals,
      medianPower: med, E: E, O: O, c2: c2, pTes: pTes, pExcess: pExcess, R: R, Rraw: Rraw, d33: d33, d66: d66, bandSe: bandSe,
      yLimit: [0, maxSe], xLimit: [minX - dx * 0.05, maxX + dx * 0.05], sig: { x95: q975 * maxSe, x99: q995 * maxSe, y: maxSe }, notes: notes };
  };

  // the y positions metaviz uses for its nine bands: nearest of 1,000 grid points between the y limits
  api.bandsGrid = function (yLimit, delta, alpha, axis) {
    var z = api.zcrit(alpha), n = 1000, yseq = [], pw = [], i, j, py = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], steps = STEPS.concat([1]), prec = axis === "precision";
    for (i = 0; i < n; i++) { var y = i === n - 1 ? yLimit[1] : yLimit[0] + i * ((yLimit[1] - yLimit[0]) / (n - 1)); yseq.push(y); var s = prec ? 1 / y : y; pw.push(s === 0 ? (delta === 0 ? 1 : 1) : powerNcp(Math.abs(delta) / s, z)); }
    for (j = 0; j < 9; j++) { var best = 0, bd = Infinity; for (i = 0; i < n; i++) { var d = Math.abs(pw[i] - steps[j]); if (d < bd) { bd = d; best = i; } } py[j + 1] = yseq[best]; }
    if (prec) py[9] = Math.max(yLimit[0], yLimit[1]); else py[0] = Math.max(yLimit[0], yLimit[1]);
    if (delta === 0) { py[0] = yLimit[0]; for (j = 1; j < 10; j++) py[j] = yLimit[1]; }
    return { start: py.slice(0, 9), end: py.slice(1, 10) };
  };

  function fmtP(p) { return !finite(p) ? "not defined" : p < 0.001 ? p.toExponential(1) : p.toFixed(3); }
  function sig(x, n) { return !finite(x) ? String(x) : String(Number(x.toPrecision(n || 4))); }
  api.fmtP = fmtP; api.sig = sig;

  // the caption metaviz prints under the plot (plain text form of its plotmath expression)
  api.caption = function (r) {
    var dtxt = function (d) { if (d === null) return "n.a."; var v = rround(d, 2); return v >= 10 ? "> 10" : String(v); };
    var p3 = rround(r.pTes, 3);
    return "alpha = " + r.alpha + ", delta = " + rround(r.trueEffect, 2) + " | med[power] = " + rround(r.medianPower * 100, 1) + "%, d[33%] = " + dtxt(r.d33) + ", d[66%] = " + dtxt(r.d66) + " | E = " + rround(r.E, 2) + ", O = " + r.O +
      ", p[TES]" + (r.pTes !== r.pTes ? "NANA" : (p3 === 0 ? " < 0.001" : " = " + p3)) + ", R-Index = " + rround(r.R * 100, 1) + "%";
  };

  api.rCode = function (r) {
    var L = ["library(metaviz)", "dat <- data.frame(", "  es = c(" + r.es.join(", ") + "),", "  se = c(" + r.se.join(", ") + "))",
      "viz_sunset(dat" + (r.trueEffectGiven ? ", true_effect = " + r.trueEffect : "") + (r.method !== "FE" ? ', method = "' + r.method + '"' : "") + (r.alpha !== 0.05 ? ", sig_level = " + r.alpha : "") + ")",
      "# The caption under the plot holds the power summaries. Exact values behind it:",
      "z <- qnorm(1 - " + r.alpha + " / 2); delta <- " + (r.trueEffectGiven ? r.trueEffect : 'metafor::rma(yi = es, sei = se, data = dat, method = "' + r.method + '")$b[[1]]'),
      "pw <- with(dat, pnorm(z - abs(delta) / se, lower.tail = FALSE) + pnorm(-z - abs(delta) / se))",
      "E <- sum(pw); O <- with(dat, sum(2 * pnorm(abs(es / se), lower.tail = FALSE) <= " + r.alpha + ")); k <- nrow(dat)",
      "c2 <- (O - E)^2 / E + (O - E)^2 / (k - E)",
      "c(median.power = median(pw), E = E, O = O, p.two.sided = pchisq(c2, 1, lower.tail = FALSE),",
      "  p.excess = if (O > E) pchisq(c2, 1, lower.tail = FALSE) / 2 else 1 - pchisq(c2, 1, lower.tail = FALSE) / 2,",
      "  R.index = min(1, max(0, 2 * median(pw) - O / k)))"];
    return L.join("\n");
  };
  function q(s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  api.csv = function (r, labels) {
    var L = ["section,item,effect,se,p_two_sided,power,value"], i;
    for (i = 0; i < r.k; i++) L.push(["study", q(labels && labels[i] !== undefined ? labels[i] : i + 1), r.es[i], r.se[i], r.pvals[i], r.power[i], ""].join(","));
    var row = function (item, v) { L.push(["summary", q(item), "", "", "", "", v === null || v !== v ? "" : v].join(",")); };
    row("significance level", r.alpha); row("pooled estimate (" + r.method + ")", r.summary); row("assumed true effect", r.trueEffect); row("median power", r.medianPower);
    row("true effect for a median power of 33%", r.d33); row("true effect for a median power of 66%", r.d66); row("expected number of significant studies", r.E); row("observed number of significant studies", r.O);
    row("chi-square of the test of excess significance", r.c2); row("p-value, two-sided (metaviz)", r.pTes); row("p-value, one-sided for an excess", r.pExcess); row("R-Index", r.R);
    STEPS.forEach(function (t, j) { L.push(["power band", "standard error at which power is " + Math.round(t * 100) + "%", "", "", "", "", r.bandSe[j] === null ? "" : r.bandSe[j]].join(",")); });
    return L.join("\n") + "\n";
  };

  // ---- reading the data box: label, estimate, SE per line (the format of the page's own box) ----
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  api.parse = function (text) {
    var lines = String(text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l && l[0] !== "#"; });
    if (!lines.length) refuse("enter at least one study: label, estimate, standard error.");
    var labels = [], es = [], se = [];
    lines.forEach(function (l, i) {
      var sep = l.indexOf("\t") >= 0 ? "\t" : l.indexOf(";") >= 0 ? ";" : ",", t = l.split(sep).map(function (x) { return x.trim(); }), where = "line " + (i + 1);
      if (sep !== "," && /\d,\d/.test(l)) refuse(where + ' ("' + l + '") has a comma between digits. Write decimal points.');
      if (i === 0 && t.length >= 3 && !/\d/.test(l) && !NUM.test(t[t.length - 1]) && !NUM.test(t[t.length - 2])) return;          // a heading line
      if (sep === "," && t.length > 3 && NUM.test(t[t.length - 1]) && NUM.test(t[t.length - 2]) && !t.slice(0, -2).some(function (x) { return NUM.test(x); })) t = [t.slice(0, -2).join(", "), t[t.length - 2], t[t.length - 1]];   // a label that holds commas: the last two fields are the numbers
      if (t.length !== 3) refuse(where + ' ("' + l + '") must have three entries: label, estimate, standard error' + (sep === "," && t.length > 3 ? ". If commas are decimal marks, write decimal points" : "") + ".");
      if (!NUM.test(t[1])) refuse(where + ': the estimate "' + t[1] + '" is not a plain number.');
      if (!NUM.test(t[2])) refuse(where + ': the standard error "' + t[2] + '" is not a plain number.');
      var s = Number(t[2]); if (!(s > 0) || !isFinite(s)) refuse(where + ": the standard error must be positive.");
      if (!isFinite(Number(t[1]))) refuse(where + ": the estimate is out of range.");
      labels.push(t[0]); es.push(Number(t[1])); se.push(s);
    });
    if (!es.length) refuse("enter at least one study: label, estimate, standard error.");
    return { labels: labels, es: es, se: se };
  };

  // ---- the panel ----
  function mount() {
    var doc = global.document, host = doc.getElementById("alm-sunset");
    if (!host || host.getAttribute("data-mounted")) return;
    host.setAttribute("data-mounted", "1");
    host.innerHTML =
      '<h2 id="sun-title">Power of the studies: sunset funnel plot</h2>' +
      '<p class="hint" id="sun-note" style="display:block">A funnel plot whose background shows how much power a study of each size has to detect an assumed true effect (two-sided test), with the summaries of <code>viz_sunset()</code> of the R package metaviz (Kossmeier, Tran and Voracek 2020): median power, expected and observed number of significant studies, the test of excess significance and the R-Index. It has its own data and changes nothing else on the page.</p>' +
      '<label for="sun-data"><span class="lbl">Studies: <code>label, estimate, SE</code> per line</span></label>' +
      '<textarea id="sun-data" rows="7" spellcheck="false" aria-describedby="sun-data-hint" style="width:100%;max-width:100%;box-sizing:border-box;font-family:monospace"></textarea>' +
      '<span class="hint" id="sun-data-hint" style="display:block">Same format as the box at the top of the page. Columns separated by commas, tabs or semicolons; decimal points. Estimates on the scale on which they are roughly normal (log odds ratio, standardised mean difference, ...).</span>' +
      '<div class="row-2" style="margin-top:.5rem">' +
      '<label><span class="lbl">Assumed true effect (empty = pooled estimate)</span><input type="text" id="sun-delta" inputmode="decimal" autocomplete="off" aria-describedby="sun-note"></label>' +
      '<label><span class="lbl">Pooled estimate by</span><select id="sun-method"><option value="FE">Common effect (metaviz default)</option><option value="DL">Random effects, DerSimonian-Laird</option><option value="REML">Random effects, REML</option></select></label></div>' +
      '<label><span class="lbl">Significance level (two-sided)</span><input type="text" id="sun-alpha" value="0.05" inputmode="decimal" autocomplete="off" style="max-width:8rem"></label>' +
      '<div class="actions"><button type="button" id="sun-copy">Use the studies from the top of the page</button><button type="button" id="sun-run" class="primary">Draw sunset plot</button><button type="button" id="sun-csv" disabled>Download power results (CSV)</button></div>' +
      '<p id="sun-status" role="status" aria-live="polite" class="hint" style="display:block">Not calculated.</p>' +
      '<div id="sun-out" hidden>' +
      '<p class="hint" id="sun-notes" style="display:block" hidden></p>' +
      '<figure style="margin:0.6rem 0"><svg id="sun-svg" role="img" aria-labelledby="sun-cap" viewBox="0 0 600 470" style="width:100%;height:auto;max-width:760px"></svg><figcaption id="sun-cap" class="hint" style="display:block"></figcaption></figure>' +
      '<div style="overflow-x:auto"><table id="sun-table"><caption style="text-align:left">Power-based summaries</caption><tbody id="sun-body"></tbody></table></div>' +
      '<div style="overflow-x:auto"><table id="sun-bands"><caption style="text-align:left">Standard error at which a study has a given power</caption><thead><tr><th scope="col">Power</th><th scope="col">Standard error</th><th scope="col">Studies at least this precise</th></tr></thead><tbody id="sun-bbody"></tbody></table></div>' +
      '<p class="hint" id="sun-rcap" style="display:block"></p>' +
      '<details><summary>Equivalent R code (metaviz)</summary><pre id="sun-rcode" style="white-space:pre-wrap;overflow-x:auto;font-size:.8rem"></pre></details>' +
      '</div>';
    var $ = function (id) { return doc.getElementById(id); }, data = $("sun-data"), delta = $("sun-delta"), method = $("sun-method"), alpha = $("sun-alpha"), status = $("sun-status"), out = $("sun-out"), csvB = $("sun-csv");
    var NS = "http://www.w3.org/2000/svg", last = null, lastLabels = null, key = null;
    var EXAMPLE = "Study 1, 0.42, 0.3055\nStudy 2, -0.5, 0.2607\nStudy 3, -0.04, 0.3163\nStudy 4, -0.27, 0.4884\nStudy 5, -0.96, 0.4304\nStudy 6, 0.3, 0.4081\nStudy 7, -0.05, 0.3534\nStudy 8, -0.29, 0.2904\nStudy 9, -1.28, 0.606\nStudy 10, -0.43, 0.2013";
    function sv(tag, attrs, text) { var e = doc.createElementNS(NS, tag); for (var k2 in attrs) e.setAttribute(k2, attrs[k2]); if (text !== undefined) e.textContent = text; return e; }
    function currentKey() { return [data.value, delta.value, method.value, alpha.value].join("\u0001"); }
    function clear(msg) { last = null; key = null; out.hidden = true; csvB.disabled = true; status.textContent = msg; }
    function row(body, k2, label, v, text) { var tr = doc.createElement("tr"), th = doc.createElement("th"), td = doc.createElement("td"); th.scope = "row"; th.style.textTransform = "none"; th.style.textAlign = "left"; th.textContent = label; td.setAttribute("data-key", k2); if (finite(v)) td.setAttribute("data-value", String(v)); td.textContent = text; tr.append(th, td); body.append(tr); }

    function draw(r) {
      var svg = $("sun-svg"), W = 600, H = 470, M = { l: 58, r: 62, t: 12, b: 96 }, xl = r.xLimit, yl = r.yLimit, i;
      var sx = function (x) { return M.l + (x - xl[0]) / (xl[1] - xl[0]) * (W - M.l - M.r); }, sy = function (y) { return M.t + (y - yl[0]) / (yl[1] - yl[0]) * (H - M.t - M.b); };   // SE grows downwards
      svg.replaceChildren(sv("title", {}, "Sunset funnel plot"));
      var defs = sv("defs"), cp = sv("clipPath", { id: "sun-clip" }); cp.append(sv("rect", { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b })); defs.append(cp); svg.append(defs);
      // power bands: from the bottom (largest SE, lowest power) to the top
      // a band limit at or below the significance level cannot be reached (power never falls below alpha): that edge is the bottom of the plot, so the bands above it are still drawn
      var edges = [yl[1]].concat(r.bandSe.map(function (s) { return s === null ? yl[1] : Math.min(yl[1], s); })).concat([0]);
      if (r.trueEffect !== 0) for (i = 0; i < 9; i++) { var a = edges[i], b = edges[i + 1]; if (a === null || b === null || !(a > b)) continue;
        svg.append(sv("rect", { x: M.l, y: sy(b).toFixed(2), width: W - M.l - M.r, height: (sy(a) - sy(b)).toFixed(2), fill: api.COLOURS[i], "data-band": api.BANDS[i], "data-from": String(a), "data-to": String(b) })); }
      else svg.append(sv("rect", { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: api.COLOURS[0], "data-band": "all at the significance level" }));
      // significance contours: between p = 0.05 and p = 0.01 (two wedges), as metaviz
      var poly = function (s) { return [[s * r.sig.x95, r.sig.y], [0, 0], [s * r.sig.x99, r.sig.y]].map(function (p) { return sx(p[0]).toFixed(2) + "," + sy(p[1]).toFixed(2); }).join(" "); };
      [-1, 1].forEach(function (s) { svg.append(sv("polygon", { points: poly(s), fill: "#000", "fill-opacity": "0.45", stroke: "#000", "stroke-width": "0.8", "clip-path": "url(#sun-clip)", "data-sig": s < 0 ? "left" : "right" })); });
      svg.append(sv("rect", { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: "none", stroke: "currentColor" }));
      if (r.trueEffectGiven && r.trueEffect !== r.summary) svg.append(sv("line", { x1: sx(r.trueEffect), x2: sx(r.trueEffect), y1: M.t, y2: H - M.b, stroke: "#000", "stroke-dasharray": "5 4", "clip-path": "url(#sun-clip)", "data-line": "true-effect" }));
      // axes
      var nice = function (lo, hi, n) { var span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span / n))), e = span / n / step; step *= e >= 5 ? 5 : e >= 2 ? 2 : 1; var t = [], v = Math.ceil(lo / step - 1e-9) * step; for (; v <= hi + step * 1e-9; v += step) t.push(Number(v.toPrecision(12))); return t; };
      nice(xl[0], xl[1], 6).forEach(function (t) { svg.append(sv("line", { x1: sx(t), x2: sx(t), y1: H - M.b, y2: H - M.b + 5, stroke: "currentColor" })); svg.append(sv("text", { x: sx(t), y: H - M.b + 17, "text-anchor": "middle", "font-size": "10", fill: "currentColor" }, String(t))); });
      nice(yl[0], yl[1], 5).forEach(function (t) {
        svg.append(sv("line", { x1: M.l - 5, x2: M.l, y1: sy(t), y2: sy(t), stroke: "currentColor" })); svg.append(sv("text", { x: M.l - 8, y: sy(t) + 3.5, "text-anchor": "end", "font-size": "10", fill: "currentColor" }, String(t)));
        var pw = t === 0 ? (r.trueEffect === 0 ? r.alpha : 1) : api.power(t, r.trueEffect, r.alpha);
        svg.append(sv("line", { x1: W - M.r, x2: W - M.r + 5, y1: sy(t), y2: sy(t), stroke: "currentColor" })); svg.append(sv("text", { x: W - M.r + 8, y: sy(t) + 3.5, "font-size": "10", fill: "currentColor", "data-power-tick": String(pw) }, rround(pw * 100, 1) + "%")); });
      svg.append(sv("text", { x: (M.l + W - M.r) / 2, y: H - M.b + 34, "text-anchor": "middle", "font-size": "12", fill: "currentColor" }, "Effect"));
      svg.append(sv("text", { x: 14, y: (M.t + H - M.b) / 2, "text-anchor": "middle", "font-size": "12", fill: "currentColor", transform: "rotate(-90 14 " + (M.t + H - M.b) / 2 + ")" }, "Standard error"));
      svg.append(sv("text", { x: W - 10, y: (M.t + H - M.b) / 2, "text-anchor": "middle", "font-size": "12", fill: "currentColor", transform: "rotate(90 " + (W - 10) + " " + (M.t + H - M.b) / 2 + ")" }, "Power"));
      for (i = 0; i < r.k; i++) { var c = sv("circle", { cx: sx(r.es[i]).toFixed(2), cy: sy(r.se[i]).toFixed(2), r: "4", fill: "#fff", stroke: "#000", "stroke-width": "1", "clip-path": "url(#sun-clip)", "data-study": String(i + 1), "data-x": String(r.es[i]), "data-y": String(r.se[i]), "data-power": String(r.power[i]) });
        c.append(sv("title", {}, (lastLabels[i] || "Study " + (i + 1)) + ": effect " + r.es[i] + ", SE " + r.se[i] + ", power " + (r.power[i] * 100).toFixed(1) + "%")); svg.append(c); }
      // legend
      var lw = (W - M.l - M.r) / 9;
      for (i = 0; i < 9; i++) { svg.append(sv("rect", { x: M.l + i * lw, y: H - 44, width: lw, height: 12, fill: api.COLOURS[i], stroke: "currentColor", "stroke-width": "0.4" })); svg.append(sv("text", { x: M.l + (i + 0.5) * lw, y: H - 20, "text-anchor": "middle", "font-size": "9", fill: "currentColor" }, api.BANDS[i].replace(/ /g, ""))); }
      svg.append(sv("text", { x: M.l, y: H - 4, "font-size": "10", fill: "currentColor" }, "Power (%) to detect an effect of " + sig(r.trueEffect) + "; dark wedges: studies with 0.01 < p < 0.05"));
      $("sun-cap").textContent = "Sunset funnel plot of " + r.k + " studies. Background: power of a study with that standard error to detect a true effect of " + sig(r.trueEffect) + " at a two-sided level of " + r.alpha + " (red: below 10%, green: above 90%). Dark wedges: region where a study has a two-sided p-value between 0.01 and 0.05 (these contours stay at 0.05 and 0.01 whatever the significance level, as in metaviz).";
    }
    function calculate() {
      var d, r, dt = delta.value.trim(), at = alpha.value.trim();
      key = currentKey();
      try {
        d = api.parse(data.value);
        if (dt !== "" && /^[+-]?\d+,\d+$/.test(dt)) refuse("write the true effect with a decimal point, not a comma.");
        if (dt !== "" && !NUM.test(dt)) refuse("the assumed true effect must be a number, or empty for the pooled estimate.");
        if (/^\d+,\d+$/.test(at)) refuse("write the significance level with a decimal point, not a comma.");
        if (!NUM.test(at)) refuse("the significance level must be a number above 0 and below 1.");
        r = api.analyse(d.es, d.se, { trueEffect: dt === "" ? null : Number(dt), alpha: Number(at), method: method.value });
      } catch (e) { clear("Not calculated: " + (e.refusal ? e.message.replace(/^[A-Z]/, function (ch) { return ch.toLowerCase(); }) : "unexpected error (" + e.message + ").")); return null; }
      last = r; lastLabels = d.labels;
      draw(r);
      var body = $("sun-body"); body.replaceChildren();
      row(body, "k", "Studies", r.k, String(r.k)); row(body, "summary", "Pooled estimate (" + r.method + ")", r.summary, sig(r.summary, 5)); row(body, "delta", "Assumed true effect", r.trueEffect, sig(r.trueEffect, 5) + (r.trueEffectGiven ? "" : " (the pooled estimate)"));
      row(body, "medianPower", "Median power of the studies", r.medianPower, (r.medianPower * 100).toFixed(1) + "%");
      row(body, "d33", "True effect at which median power is 33%", r.d33, r.d33 === null ? "not defined (significance level is 0.33 or more)" : sig(r.d33));
      row(body, "d66", "True effect at which median power is 66%", r.d66, r.d66 === null ? "not defined (significance level is 0.66 or more)" : sig(r.d66));
      row(body, "E", "Expected number of significant studies", r.E, r.E.toFixed(2)); row(body, "O", "Observed number of significant studies", r.O, String(r.O));
      row(body, "pTes", "Test of excess significance, two-sided p (metaviz)", r.pTes, fmtP(r.pTes)); row(body, "pExcess", "Test of excess significance, one-sided p for an excess", r.pExcess, fmtP(r.pExcess));
      row(body, "R", "R-Index (2 × median power − share significant)", r.R, (r.R * 100).toFixed(1) + "%" + (r.Rraw < 0 ? " (set to 0; raw value " + (r.Rraw * 100).toFixed(1) + "%)" : r.Rraw > 1 ? " (set to 100%)" : ""));
      var bb = $("sun-bbody"); bb.replaceChildren();
      [0.1, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9].forEach(function (t, j) { var tr = doc.createElement("tr"), s = r.bandSe[j], n = s === null ? null : r.se.filter(function (x) { return x <= s; }).length;
        var c1 = doc.createElement("th"); c1.scope = "row"; c1.textContent = Math.round(t * 100) + "%"; var c2 = doc.createElement("td"); c2.setAttribute("data-key", "band" + Math.round(t * 100)); if (s !== null) c2.setAttribute("data-value", String(s)); c2.textContent = s === null ? "not reached" : sig(s);
        var c3 = doc.createElement("td"); c3.textContent = n === null ? "" : n + " of " + r.k; tr.append(c1, c2, c3); bb.append(tr); });
      $("sun-notes").textContent = r.notes.join(" "); $("sun-notes").hidden = !r.notes.length;
      $("sun-rcap").textContent = "Text metaviz prints under its plot: " + api.caption(r);
      $("sun-rcode").textContent = api.rCode(r);
      out.hidden = false; csvB.disabled = false; status.textContent = "Calculated for " + r.k + (r.k === 1 ? " study." : " studies.");
      return r;
    }
    data.value = EXAMPLE;
    $("sun-run").addEventListener("click", calculate);
    $("sun-copy").addEventListener("click", function () { var src = doc.getElementById("f-data"); if (src && src.value.trim()) { data.value = src.value; clear("Studies copied. Not calculated."); } else status.textContent = "The box at the top of the page is empty."; });
    [data, delta, alpha].forEach(function (x) { x.addEventListener("input", function () { if (key !== null && key !== currentKey()) clear("Not calculated for the current input."); }); });
    method.addEventListener("change", function () { if (key !== null && key !== currentKey()) clear("Not calculated for the current input."); });
    csvB.addEventListener("click", function () {
      if (!last || key !== currentKey()) { clear("Not calculated for the current input."); return; }
      var url = global.URL.createObjectURL(new global.Blob([api.csv(last, lastLabels)], { type: "text/csv" })), a = doc.createElement("a"); a.href = url; a.download = "sunset-funnel-power.csv"; doc.body.appendChild(a); a.click(); a.remove(); global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 0);
    });
    api.panel = { calculate: calculate, last: function () { return last; } };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSunset = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);
