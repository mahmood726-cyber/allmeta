/* Review dashboard, "story" view: the same result told as a scrolling article. Every chart is live: click a study to drop it,
 * scrub the cumulative slider, switch the method, simulate new studies. All numbers come from shared/review-dashboard-core.js
 * (and so shared/ma-core.js); this file only words and draws them. State (st) is the dashboard's, shared with the explorer. */
(function () {
  "use strict";
  var D = window.AlmReviewDash, NS = "http://www.w3.org/2000/svg", S, host, parts, tipEl;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function sv(tag, a, text) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (text !== undefined) e.textContent = text; return e; }
  function f(x, d) { return isFinite(x) ? x.toFixed(d === undefined ? 2 : d) : "–"; }
  function show(v) { return D.back(v, S.scale); }
  function cfg() { return { method: S.method, knha: S.knha, exclude: S.exclude }; }
  function fit() { return D.fit(S.studies, cfg()); }
  function ci(x) { return f(show(x.mu)) + " (" + f(show(x.lo)) + " to " + f(show(x.hi)) + ")"; }
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function tip(evt, html) {
    if (!tipEl) { tipEl = el("div"); tipEl.setAttribute("role", "tooltip"); tipEl.style.cssText = "position:fixed;z-index:20;pointer-events:none;background:var(--ink);color:var(--bg);font:12px/1.35 system-ui,sans-serif;padding:.3rem .5rem;border-radius:4px;max-width:16rem;display:none"; document.body.appendChild(tipEl); }
    if (!html) { tipEl.style.display = "none"; return; }
    tipEl.textContent = html; tipEl.style.display = "block"; tipEl.style.left = Math.min(evt.clientX + 12, window.innerWidth - 270) + "px"; tipEl.style.top = (evt.clientY + 14) + "px";
  }
  function toggle(i) {
    var at = S.exclude.indexOf(i);
    if (at >= 0) S.exclude.splice(at, 1); else if (S.studies.length - S.exclude.length > 2) S.exclude.push(i); else return;
    var from = document.activeElement, svg = from && from.closest ? from.closest("#article svg") : null, at2 = svg ? Array.prototype.indexOf.call(svg.querySelectorAll("[tabindex]"), from) : -1;
    update();
    if (svg) { var stops = svg.querySelectorAll("[tabindex]"), again = stops[Math.min(at2, stops.length - 1)]; if (again) again.focus({ preventScroll: true }); } // redrawing dropped the keyboard focus
  }
  function axis(svg, X, lo, hi, y, W, L) {
    var ticks = [];
    if (S.scale === "log") [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20].forEach(function (t) { var v = Math.log(t); if (v >= lo && v <= hi) ticks.push(v); });
    if (ticks.length < 3) { ticks = []; for (var k = 0; k <= 4; k++) ticks.push(lo + (hi - lo) * k / 4); }
    svg.appendChild(sv("line", { x1: L, x2: W, y1: y, y2: y, stroke: "var(--border-strong)" }));
    ticks.forEach(function (v) { svg.appendChild(sv("line", { x1: X(v), x2: X(v), y1: y, y2: y + 4, stroke: "var(--border-strong)" })); svg.appendChild(sv("text", { x: X(v), y: y + 17, "font-size": 11, "text-anchor": "middle", fill: "var(--muted)" }, f(show(v), 2))); });
  }
  function zeroLine(svg, X, y1, y2, label) {
    svg.appendChild(sv("line", { x1: X(0), x2: X(0), y1: y1, y2: y2, stroke: "var(--ink)", "stroke-width": 1.2 }));
    if (label) svg.appendChild(sv("text", { x: X(0), y: y1 - 4, "font-size": 11, "text-anchor": "middle", "font-style": "italic" }, label));
  }
  function note(svg, x, y, w, text, anchor, toX, toY) { // annotation: short leader line + text, wrapped by hand
    var words = text.split(" "), lines = [], cur = ""; words.forEach(function (wd) { if ((cur + " " + wd).length > w) { lines.push(cur); cur = wd; } else cur = cur ? cur + " " + wd : wd; }); if (cur) lines.push(cur);
    if (toX !== undefined) svg.appendChild(sv("line", { x1: x, y1: y, x2: toX, y2: toY, stroke: "var(--muted)", "stroke-width": 1 }));
    lines.forEach(function (l, i) { svg.appendChild(sv("text", { x: x, y: y + 12 + i * 14, "font-size": 12, "text-anchor": anchor || "start", "font-style": "italic" }, l)); });
  }
  function range(lo0, hi0, extra) { var lo = Math.min.apply(null, [lo0, 0].concat(extra || [])), hi = Math.max.apply(null, [hi0, 0].concat(extra || [])), pad = (hi - lo) * .06; return [lo - pad, hi + pad]; }

  function section(kicker, title) {
    var s = el("section", "pre"); s.appendChild(el("div", "k", kicker)); s.appendChild(el("h2", null, title));
    var fig = el("figure"), cap = el("figcaption"), ctrl = el("div", "row");
    return { sec: s, fig: fig, cap: cap, ctrl: ctrl, text: function (n) { var p = el("p"); s.appendChild(p); return p; }, done: function () { s.appendChild(ctrl); s.appendChild(fig); s.appendChild(cap); return s; } };
  }
  function num(p, parts2) { p.textContent = ""; parts2.forEach(function (x) { if (typeof x === "string") p.appendChild(document.createTextNode(x)); else p.appendChild(el("span", "num", x.n)); }); }

  /* ---------- headline ---------- */
  function headline() {
    if (S.outcomes.length > 1) { var rh = reviewHeadline(S); return { h: rh.h, d: rh.d }; }
    var r = fit(), s = D.side(r), name = S.measure || "effect";
    var dir = s === "down" ? "lower" : "higher", where = s === "down" ? "below" : "above", h, d;
    var kept = S.studies.filter(function (x, i) { return S.exclude.indexOf(i) < 0; }), same = kept.filter(function (x) { return s === "down" ? x.yi < 0 : x.yi > 0; }).length;
    var tally = same === r.k ? "every study lies " + where + " no effect" : same + " of the " + r.k + " studies lie " + where + " no effect";
    if (s === "unclear") { h = "The studies do not settle the question"; d = "Pooling " + r.k + " studies gives " + ci(r) + ", a range that includes no effect."; }
    else if (r.I2 >= 75) { h = same === r.k ? "The studies agree on the direction, not on the size" : "A clear average, but the studies differ widely"; d = "Pooling " + r.k + " studies gives " + ci(r) + ", and " + tally + ". They differ so much from one another that no single number describes them well."; }
    else if (r.I2 >= 40) { h = "On average, a " + dir + " " + name; d = "Pooling " + r.k + " studies gives " + ci(r) + "; " + tally + ". They differ from one another more than chance alone would explain well (I² " + f(r.I2, 0) + "%)."; }
    else { h = "The studies point the same way: a " + dir + " " + name; if (same < r.k) h = "On average, a " + dir + " " + name; d = "Pooling " + r.k + " studies gives " + ci(r) + "; " + tally + ", and they differ little from one another beyond chance."; }
    return { h: h, d: d };
  }

  /* ---------- sections ---------- */
  function secForest() {
    var P = section("The evidence", "Every study, and what they add up to"), p = P.text();
    var pAbs = P.text(), absIn = el("input"); absIn.type = "number"; absIn.min = "0.1"; absIn.max = "999"; absIn.step = "any"; absIn.id = "baseline-risk"; absIn.setAttribute("aria-label", "Assumed baseline risk, events per 1,000 without treatment");
    var absLab = el("label", null, "Assumed baseline risk (events per 1,000 without treatment): "); absLab.appendChild(absIn); absLab.hidden = true; P.ctrl.appendChild(absLab);
    absIn.addEventListener("input", function () { var v = Number(absIn.value); window.AlmDashBaseline(absIn.value !== "" && v >= 0.1 && v < 1000 ? v : undefined); P.absUpdate(); });
    var pThr = P.text(), thrIn = el("input"); thrIn.type = "number"; thrIn.step = "any"; thrIn.id = "importance-threshold"; thrIn.setAttribute("aria-label", "Smallest effect that matters");
    var thrLab = el("label", null, "Smallest effect that matters (optional, " + (S.scale === "log" ? "e.g. 0.85 for a ratio" : S.scale === "fisher" ? "a correlation, e.g. 0.1" : "in the units of the effect") + "): "); thrLab.appendChild(thrIn); thrLab.hidden = true; P.ctrl.appendChild(thrLab);
    thrIn.addEventListener("input", function () { var v = Number(thrIn.value); window.AlmDashThreshold(thrIn.value !== "" && D.validThreshold(v, S.scale) ? v : undefined); P.thrUpdate(); });
    P.thrUpdate = function () {
      var r = fit(), ok = D.nullOf(S.scale) !== null; pThr.hidden = thrLab.hidden = !ok; if (!ok) { pThr.textContent = ""; return; }
      if (document.activeElement !== thrIn) thrIn.value = D.validThreshold(S.threshold, S.scale) ? String(S.threshold) : "";
      var bad = thrIn.value !== "" && !D.validThreshold(S.threshold, S.scale); if (bad) { pThr.textContent = S.scale === "log" ? "Enter a ratio above 0 and not equal to 1, such as 0.85." : S.scale === "fisher" ? "Enter a correlation between -1 and 1 that is not 0." : "Enter a number that is not 0."; return; }
      var im = D.importance(r, S.threshold, S.scale); if (!im) { pThr.textContent = ""; return; }
      var b = im.text.join(" and "), msg = { beyond: "The whole 95% interval lies " + im.side + " the band of trivial effects, so the effect is large enough to matter on this threshold.", small: "The interval does not contain the no-effect value, but it lies entirely inside the band of trivial effects: statistically clear, yet smaller than the effect you said matters.", trivial: "The interval contains the no-effect value and lies entirely inside the band of trivial effects, so it rules out effects as large as the one you said matters.", straddle: "The interval reaches both trivial values and values that would matter, so these data cannot say which side of the threshold the effect is on." }[im.kind];
      num(pThr, ["Against your threshold, effects between ", { n: b }, " count as too small to matter. " + msg]);
    };
    P.absUpdate = function () {
      var r = fit(), cr = D.controlRisk(S.studies, S.exclude), ok = (S.measure === "OR" || S.measure === "RR") && cr; pAbs.hidden = absLab.hidden = !ok; if (!ok) { pAbs.textContent = ""; return; }
      var base = S.baseline !== undefined ? S.baseline : Math.round(cr.median * 1000 * 10) / 10, a = D.absoluteRisk(S.measure, r, base / 1000); if (document.activeElement !== absIn) absIn.value = S.baseline !== undefined ? S.baseline : String(base);
      var bad = document.activeElement === absIn && absIn.value !== "" && S.baseline === undefined && Number(absIn.value) !== base;
      if (!a || bad) { pAbs.textContent = bad ? "Enter a baseline risk from 0.1 to below 1,000 events per 1,000 people." : "In absolute terms: the middle control-group risk across these studies is close to 0, so there is no baseline to start from. Enter one that fits your population to see events per 1,000."; return; }
      // One decimal below 10, and two significant figures below 1, so that rare events do not all read "0.1".
      var r1 = function (v) { v = Math.abs(v); return v >= 10 ? f(v, 0) : v >= 1 || v < 5e-4 ? f(v, 1) : String(Number(v.toPrecision(2))); }, sg = function (v) { return (v < 0 && Number(r1(v)) !== 0 ? "\u2212" : "") + r1(v); };
      var none = Number(r1(a.diff)) === 0, low = Math.ceil(a.nntLo - 1e-9), high = Math.ceil(a.nntHi - 1e-9), mid = Math.ceil(a.nnt - 1e-9);
      var nnt = a.nntSigned ? " So about " + mid + " people would need treatment for one " + (a.nntSigned === "benefit" ? "fewer" : "more") + " to have the event (95% interval " + low + " to " + high + "); this is the number needed to treat" + (a.nntSigned === "benefit" ? "." : " for one more event.") : " The interval includes no change, so no number needed to treat is given.";
      num(pAbs, ["In absolute terms, if ", { n: String(base) }, " in 1,000 people have the event without treatment, the pooled result means ", { n: none ? "no change in" : r1(a.diff) + (a.diff < 0 ? " fewer" : " more") }, " events per 1,000 with treatment (95% interval ", { n: sg(a.lo) + " to " + sg(a.hi) }, "; negative is fewer)." + nnt + " " + (S.baseline === undefined ? "This starts from the middle control-group risk" : "The middle control-group risk is " + r1(cr.median * 1000)) + " across these studies (range " + r1(cr.min * 1000) + " to " + r1(cr.max * 1000) + " per 1,000)" + (S.baseline === undefined ? "; change it to match your population. " : ". ") + "The interval is that of the pooled ratio only: it takes the baseline risk as known. The same ratio gives a different absolute change at another baseline."]);
    };
    var W = 680, rowH = 25, left = 190, right = 20, n = S.studies.length, top = 34, H = top + (n + 2) * rowH + 40, svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": "Forest plot; click a study to leave it out" }); P.fig.appendChild(svg);
    P.cap.textContent = "Squares: one study each, larger when it counts for more. Lines: 95% intervals. Click or press Enter on any study to leave it out and watch the number above change." + (S.studies.some(function (s) { return s.rob; }) ? " Square colour shows risk of bias: blue low, grey some concerns, orange high." : "");
    P.update = function () { P.absUpdate(); P.thrUpdate();
      var r = fit(), ex = {}; S.exclude.forEach(function (i) { ex[i] = 1; });
      num(p, ["Taken together, the ", { n: String(r.k) }, " studies give a pooled effect"+(S.measure ? " (" + S.measure + ")" : "")+" of ", { n: f(show(r.mu)) }, " (95% interval ", { n: f(show(r.lo)) + " to " + f(show(r.hi)) }, ")." + (S.exclude.length ? " That is with " + S.exclude.length + " left out by you." : "")]);
      svg.textContent = ""; var lo = Infinity, hi = -Infinity, wsum = 0;
      S.studies.forEach(function (s) { var h = 1.96 * Math.sqrt(s.vi); lo = Math.min(lo, s.yi - h); hi = Math.max(hi, s.yi + h); }); var rg = range(Math.min(lo, r.lo), Math.max(hi, r.hi)); lo = rg[0]; hi = rg[1];
      function X(v) { return left + (v - lo) / (hi - lo) * (W - left - right); }
      zeroLine(svg, X, top - 8, top + n * rowH + 4, "no effect");
      var wts = S.studies.map(function (s, i) { var w = ex[i] ? 0 : 1 / (s.vi + r.tau2); wsum += w; return w; });
      S.studies.forEach(function (s, i) {
        var y = top + i * rowH + rowH / 2, h = 1.96 * Math.sqrt(s.vi), off = !!ex[i], g = sv("g", { tabindex: 0, role: "button", "aria-pressed": String(off), "aria-label": s.label + " " + f(show(s.yi)) + (s.rob ? ", risk of bias " + { low: "low", some: "some concerns", high: "high" }[s.rob] : "") + (off ? ", left out" : ""), style: "cursor:pointer", opacity: off ? .4 : 1 });
        g.appendChild(sv("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, fill: "transparent" }));
        g.appendChild(sv("text", { x: left - 10, y: y + 4, "font-size": 12, "text-anchor": "end", "text-decoration": off ? "line-through" : "none" }, s.label.length > 28 ? s.label.slice(0, 27) + "…" : s.label));
        g.appendChild(sv("line", { x1: X(s.yi - h), x2: X(s.yi + h), y1: y, y2: y, stroke: "var(--accent)", "stroke-width": 1.8 }));
        var z = off ? 3 : 3 + 7 * Math.sqrt(wts[i] / (wsum || 1)); g.appendChild(sv("rect", { x: X(s.yi) - z, y: y - z, width: 2 * z, height: 2 * z, fill: s.rob === "high" ? "var(--warn)" : s.rob === "some" ? "var(--off)" : "var(--accent)" }));
        g.addEventListener("click", function () { toggle(i); }); g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(i); } });
        g.addEventListener("mousemove", function (e) { tip(e, s.label + ": " + f(show(s.yi)) + " (" + f(show(s.yi - h)) + " to " + f(show(s.yi + h)) + ")" + (s.rob ? "; risk of bias " + { low: "low", some: "some concerns", high: "high" }[s.rob] : "") + (off ? " — left out; click to put back" : " — click to leave out")); }); g.addEventListener("mouseleave", function () { tip(); });
        svg.appendChild(g);
      });
      var py = top + n * rowH + rowH / 2 + 6;
      svg.appendChild(sv("polygon", { points: X(r.lo) + "," + py + " " + X(r.mu) + "," + (py - 8) + " " + X(r.hi) + "," + py + " " + X(r.mu) + "," + (py + 8), fill: "var(--ink)" }));
      note(svg, X(r.hi) + 14, py - 6, 26, "Average of the studies you kept", "start", X(r.hi) + 4, py);
      axis(svg, X, lo, hi, H - 24, W - right, left);
    };
    return P.done() && P;
  }

  function secCum() {
    var P = section("How it built up", "Watch the answer settle as studies arrive"), p = P.text(), q = el("p"), rng = el("input"); P.sec.appendChild(q);
    rng.type = "range"; rng.min = 2; rng.value = 2; rng.step = 1; rng.setAttribute("aria-label", "Number of studies included"); rng.style.cssText = "flex:1 1 14rem;accent-color:var(--accent)"; P.ctrl.appendChild(el("label", "hint", "Studies so far")); P.ctrl.appendChild(rng); var lab = el("span", "hint"); P.ctrl.appendChild(lab);
    var W = 680, H = 300, svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Cumulative meta-analysis" }); P.fig.appendChild(svg);
    P.cap.textContent = "Each row pools the studies added so far, in the order shown. Green rows: the 95% interval had already ruled out no effect.";
    rng.addEventListener("input", function () { P.update(); });
    P.update = function () {
      var cu = D.cumulative(S.studies, cfg()); if (!cu.steps.length) return; rng.max = cu.steps.length + 1; if (+rng.value > cu.steps.length + 1) rng.value = cu.steps.length + 1;
      var upto = +rng.value, sel = cu.steps[upto - 2], first = null; cu.steps.forEach(function (s) { if (!first && (s.fit.lo > 0 || s.fit.hi < 0)) first = s; });
      num(p, [cu.byYear ? "Studies are added in order of year. " : "Studies are added in the order given. ", first ? "The interval first ruled out no effect after " : "The interval never ruled out no effect", first ? { n: String(first.n) + " studies" + (isFinite(first.year) ? " (" + first.year + ")" : "") } : "", first && D.side(cu.steps[cu.steps.length - 1].fit) === "unclear" ? ", but no longer does with all of them." : "."]);
      num(q, ["Drag the slider. With ", { n: String(upto) }, " studies" + (isFinite(sel.year) ? " (through " + sel.year + ")" : "") + " the estimate is ", { n: ci(sel.fit) }, "."]);
      lab.textContent = upto + " of " + (cu.steps.length + 1);
      svg.textContent = ""; var lo = Infinity, hi = -Infinity; cu.steps.forEach(function (s) { lo = Math.min(lo, s.fit.lo); hi = Math.max(hi, s.fit.hi); }); var rg = range(lo, hi); lo = rg[0]; hi = rg[1];
      var L = 120, top = 26, bot = 34, X = function (v) { return L + (v - lo) / (hi - lo) * (W - L - 20); }, rh = (H - top - bot) / cu.steps.length;
      zeroLine(svg, X, top - 8, H - bot, "no effect");
      cu.steps.forEach(function (s, i) {
        var y = top + i * rh + rh / 2, clear = s.fit.hi < 0 || s.fit.lo > 0, on = i === upto - 2, col = clear ? "var(--ok)" : "var(--muted)";
        var g = sv("g", { opacity: i <= upto - 2 ? 1 : .15, style: "cursor:pointer" }); g.appendChild(sv("rect", { x: 0, y: y - rh / 2, width: W, height: rh, fill: on ? "var(--accent-soft)" : "transparent" }));
        g.appendChild(sv("text", { x: L - 8, y: y + 3.5, "font-size": rh >= 13 ? 11 : 9, "text-anchor": "end", "font-weight": on ? 700 : 400 }, s.n + " · " + (isFinite(s.year) ? s.year : s.label).toString().slice(0, 14)));
        g.appendChild(sv("line", { x1: X(s.fit.lo), x2: X(s.fit.hi), y1: y, y2: y, stroke: col, "stroke-width": on ? 3 : 1.8 })); g.appendChild(sv("circle", { cx: X(s.fit.mu), cy: y, r: on ? 4.5 : 3, fill: col }));
        g.addEventListener("click", function () { rng.value = i + 2; P.update(); }); svg.appendChild(g);
      });
      axis(svg, X, lo, hi, H - bot + 4, W - 20, L);
    };
    return P.done() && P;
  }

  function secRob() {
    var P = section("Risk of bias", "Does risk of bias change the answer?"), p = P.text(), leaveHigh = el("button", null, "Leave out high-risk studies"), lowOnly = el("button", null, "Keep low-risk studies only"), allBack = el("button", null, "Put everything back");
    leaveHigh.type = lowOnly.type = allBack.type = "button"; P.ctrl.appendChild(leaveHigh); P.ctrl.appendChild(lowOnly); P.ctrl.appendChild(allBack);
    var tbl = el("table", "tbl"); P.fig.appendChild(tbl);
    // Which studies in use a button would leave out. Studies dropped by hand stay out; at least two studies must remain.
    function drops(keep) { var out = []; S.studies.forEach(function (s, i) { if (S.exclude.indexOf(i) < 0 && !keep(s)) out.push(i); }); return S.studies.length - S.exclude.length - out.length >= 2 ? out : []; }
    // S.exclude is changed in place: the write-up, the saved report and the other outcomes read the same array (excludeAll in page.js).
    function setExcl(keep) { drops(keep).forEach(function (i) { S.exclude.push(i); }); update(); }
    function notHigh(s) { return s.rob !== "high"; } function isLow(s) { return s.rob === "low"; }
    leaveHigh.addEventListener("click", function () { setExcl(notHigh); }); lowOnly.addEventListener("click", function () { setExcl(isLow); });
    allBack.addEventListener("click", function () { S.exclude.length = 0; update(); });
    P.cap.textContent = "Studies are grouped by the risk-of-bias rating in your data. Groups are observational comparisons across studies: they were not randomised to their rating, and small groups have little power.";
    P.update = function () {
      var kept = S.studies.filter(function (x, i) { return S.exclude.indexOf(i) < 0; }), rows = [["Studies in use", kept], ["Low risk only", kept.filter(function (x) { return x.rob === "low"; })], ["Low risk or some concerns", kept.filter(function (x) { return x.rob === "low" || x.rob === "some"; })], ["Some concerns only", kept.filter(function (x) { return x.rob === "some"; })], ["High risk only", kept.filter(function (x) { return x.rob === "high"; })]];
      var base = fit(), lowF = D.fit(rows[1][1], { method: S.method, knha: S.knha });
      tbl.textContent = ""; var hr = el("tr"); ["Studies", "Pooled effect (95% interval)", "τ²", "I²"].forEach(function (h) { hr.appendChild(el("th", null, h)); }); hr.firstChild.textContent = "Group (number of studies)"; tbl.appendChild(hr);
      rows.forEach(function (rw, j) { var g = D.fit(rw[1], { method: S.method, knha: S.knha }); if (j > 0 && (!g || (j === 2 && rw[1].length === kept.length))) return; var tr = el("tr"); tr.appendChild(el("td", null, rw[0] + " (" + rw[1].length + ")")); tr.appendChild(el("td", null, g ? ci(g) : "fewer than two studies")); tr.appendChild(el("td", null, g ? f(g.tau2, 3) : "–")); tr.appendChild(el("td", null, g ? f(g.I2, 0) + "%" : "–")); tbl.appendChild(tr); });
      var q = D.runAnalysis("robgroups", S.studies, cfg());
      leaveHigh.disabled = !drops(notHigh).length; lowOnly.disabled = !drops(isLow).length; allBack.disabled = !S.exclude.length;
      var nLow = rows[1][1].length, none = kept.filter(function (x) { return !x.rob; }).length, say;
      if (nLow === kept.length) say = ["All " + nLow + " studies in use are rated low risk, so there is nothing to compare them with. "];
      else if (!lowF || !base) say = ["Not enough low-risk studies to pool on their own. "];
      else say = ["With only the low-risk studies (" + nLow + ") the pooled effect is ", { n: ci(lowF) }, ", against ", { n: ci(base) }, " for all " + kept.length + " studies in use. " + (lowF.hi - lowF.lo > base.hi - base.lo ? "The interval is wider, as is usual with fewer studies, so compare the point estimates as well as the intervals. " : "Compare the point estimates as well as the intervals. ")];
      if (none) say.push(none + (none === 1 ? " study in use has" : " studies in use have") + " no rating and " + (none === 1 ? "is" : "are") + " counted only in the first row. ");
      num(p, say.concat([q && q.rows && q.rows.length >= 2 ? q.text : "Fewer than two risk-of-bias groups have two or more studies, so no comparison between groups is made."]));
    };
    return P.done() && P;
  }
  function secLOO() {
    var P = section("Does one study carry it?", "Take each study out in turn"), p = P.text(), btn = el("button", null, "Drop the most influential study"), back = el("button", null, "Put everything back");
    btn.type = back.type = "button"; P.ctrl.appendChild(btn); P.ctrl.appendChild(back);
    var W = 680, svg = sv("svg", { role: "group", "aria-label": "Leave-one-out estimates" }); P.fig.appendChild(svg);
    P.cap.textContent = "Each line is the pooled estimate with that one study removed. The shaded band is the interval you started with. Click a line to drop that study for good.";
    var top1 = null;
    btn.addEventListener("click", function () { if (top1 !== null) toggle(top1); }); back.addEventListener("click", function () { S.exclude.length = 0; update(); });
    P.update = function () {
      var r = fit(), loo = D.leaveOneOut(S.studies, cfg()).sort(function (a, b) { return Math.abs(b.shift) - Math.abs(a.shift); }), flips = loo.filter(function (x) { return x.flips; }); top1 = loo.length ? loo[0].index : null;
      var t = loo[0];
      num(p, [flips.length === 0 ? "No. " : flips.length === 1 ? "One study does. " : flips.length + " studies do. ", flips.length === 0 ? "Whichever single study is removed, the conclusion stays the same. " : (flips.length > 2 ? "For example, without " : "Without ") + flips.slice(0, 2).map(function (x) { return x.label; }).join(" or ") + " the conclusion changes" + (flips.length > 2 ? " (so does removing " + (flips.length - 2) + " other" + (flips.length - 2 > 1 ? "s" : "") + "). " : ". "), t ? "The most influential is " + t.label + ": without it the estimate moves from " : "", t ? { n: f(show(r.mu)) } : "", t ? " to " : "", t ? { n: f(show(t.fit.mu)) } : "", t ? "." : ""]);
      btn.disabled = !loo.length || S.studies.length - S.exclude.length <= 2;
      var n = loo.length, rowH = 24, top = 34, left = 190, H = top + n * rowH + 46; svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.textContent = "";
      var lo = r.lo, hi = r.hi; loo.forEach(function (x) { lo = Math.min(lo, x.fit.lo); hi = Math.max(hi, x.fit.hi); }); var rg = range(lo, hi); lo = rg[0]; hi = rg[1];
      function X(v) { return left + (v - lo) / (hi - lo) * (W - left - 20); }
      svg.appendChild(sv("rect", { x: X(r.lo), y: top - 6, width: X(r.hi) - X(r.lo), height: n * rowH + 6, fill: "var(--accent-soft)" })); zeroLine(svg, X, top - 8, top + n * rowH, "no effect");
      loo.forEach(function (x, i) {
        var y = top + i * rowH + rowH / 2, col = x.flips ? "var(--warn)" : "var(--accent)", g = sv("g", { tabindex: 0, role: "button", "aria-label": "Drop " + x.label, style: "cursor:pointer" });
        g.appendChild(sv("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, fill: "transparent" }));
        g.appendChild(sv("text", { x: left - 10, y: y + 4, "font-size": 12, "text-anchor": "end", "font-weight": x.flips ? 700 : 400 }, (x.label.length > 28 ? x.label.slice(0, 27) + "…" : x.label)));
        g.appendChild(sv("line", { x1: X(x.fit.lo), x2: X(x.fit.hi), y1: y, y2: y, stroke: col, "stroke-width": 1.8 })); g.appendChild(sv("circle", { cx: X(x.fit.mu), cy: y, r: 4, fill: col }));
        g.addEventListener("click", function () { toggle(x.index); }); g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(x.index); } });
        g.addEventListener("mousemove", function (e) { tip(e, "Without " + x.label + ": " + ci(x.fit) + (x.flips ? " — conclusion changes" : "")); }); g.addEventListener("mouseleave", function () { tip(); }); svg.appendChild(g);
      });
      axis(svg, X, lo, hi, H - 30, W - 20, left);
    };
    return P.done() && P;
  }

  function secMethods() {
    var P = section("Does the method matter?", "Nine reasonable ways to do the sum"), p = P.text(), seg = P.ctrl;
    var W = 680, svg = sv("svg", { viewBox: "0 0 " + W + " 330", role: "group", "aria-label": "Estimates under nine method settings" }); P.fig.appendChild(svg);
    P.cap.textContent = "Click a row to make it the method for the whole page. Orange: the conclusion would differ from the one you are using.";
    P.update = function () {
      var r = fit(), sw = D.methodSweep(S.studies, { exclude: S.exclude }), cur = D.side(r), odd = sw.filter(function (x) { return x.side !== cur; });
      var hkNote = el("p", "hint"); hkNote.hidden = true; if (!P.hkHost) { P.hkHost = hkNote; p.parentNode && p.parentNode.insertBefore(hkNote, p.nextSibling); } hkNote = P.hkHost;
      if (r.hk && r.hk.low) { hkNote.hidden = false; hkNote.textContent = "Caution: with Hartung-Knapp the scaling factor here is " + f(r.hk.q, 2) + " (below 1), which narrows the interval" + (r.hk.narrower ? ", here to less than without the adjustment (" + f(show(r.hk.waldLo)) + " to " + f(show(r.hk.waldHi)) + ")" : "") + ". With the factor held at 1 the interval is " + f(show(r.hk.lo)) + " to " + f(show(r.hk.hi)) + ". With few studies and little spread, the narrow interval can be too optimistic."; } else hkNote.hidden = true;
      num(p, [odd.length ? "It can. " : "Not here. ", odd.length ? "The conclusion would be different with " + odd.map(function (x) { return x.method + (x.method === "FE" ? "" : x.knha ? " with Hartung-Knapp" : " without Hartung-Knapp"); }).join(", ") + ". " : "All " + sw.length + " settings reach the same conclusion. ", "Estimates range from ", { n: f(show(Math.min.apply(null, sw.map(function (x) { return x.fit.mu; })))) }, " to ", { n: f(show(Math.max.apply(null, sw.map(function (x) { return x.fit.mu; })))) }, "."]);
      svg.textContent = ""; var lo = Infinity, hi = -Infinity; sw.forEach(function (x) { lo = Math.min(lo, x.fit.lo); hi = Math.max(hi, x.fit.hi); }); var rg = range(lo, hi); lo = rg[0]; hi = rg[1];
      var left = 170, top = 30, rowH = 28, X = function (v) { return left + (v - lo) / (hi - lo) * (W - left - 20); }; zeroLine(svg, X, top - 8, top + sw.length * rowH, "no effect");
      sw.forEach(function (x, i) {
        var y = top + i * rowH + rowH / 2, mine = x.method === S.method && x.knha === (S.method === "FE" ? false : S.knha), col = x.side !== cur ? "var(--warn)" : "var(--accent)", g = sv("g", { tabindex: 0, role: "button", "aria-label": "Use " + x.method, style: "cursor:pointer" });
        g.appendChild(sv("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, fill: mine ? "var(--accent-soft)" : "transparent" }));
        g.appendChild(sv("text", { x: left - 10, y: y + 4, "font-size": 12, "text-anchor": "end", "font-weight": mine ? 700 : 400 }, { REML: "REML", DL: "DerSimonian-Laird", PM: "Paule-Mandel", ML: "Max. likelihood", FE: "Fixed effect" }[x.method] + (x.knha ? " + HK" : "")));
        g.appendChild(sv("line", { x1: X(x.fit.lo), x2: X(x.fit.hi), y1: y, y2: y, stroke: col, "stroke-width": 2 })); g.appendChild(sv("circle", { cx: X(x.fit.mu), cy: y, r: 4, fill: col }));
        function pick() { S.method = x.method; if (x.method !== "FE") S.knha = x.knha; update(); } g.addEventListener("click", pick); g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
        g.addEventListener("mousemove", function (e) { tip(e, ci(x.fit) + "; τ² " + f(x.fit.tau2, 3)); }); g.addEventListener("mouseleave", function () { tip(); }); svg.appendChild(g);
      });
      axis(svg, X, lo, hi, top + sw.length * rowH + 6, W - 20, left);
    };
    return P.done() && P;
  }

  function secNext() {
    var P = section("What comes next", "If another study were run tomorrow"), p = P.text(), go = el("button", "primary", "Run 20 new studies"), clr = el("button", null, "Clear");
    go.type = clr.type = "button"; P.ctrl.appendChild(go); P.ctrl.appendChild(clr);
    var W = 680, H = 230, svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Prediction interval with simulated new studies" }); P.fig.appendChild(svg);
    P.cap.textContent = "Dots are simulated, not real: each draws a new study's true effect from the model's prediction distribution. They show what the prediction interval means, not what will happen.";
    var draws = [], drawnFor = "", seed = 12345;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    function norm() { var u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
    go.addEventListener("click", function () { var r = fit(), sd = Math.sqrt(r.tau2 + r.se * r.se); // t with k-1 df, the distribution behind the prediction interval shown
      for (var i = 0; i < 20; i++) { var chi = 0; for (var j = 1; j < r.k; j++) { var e = norm(); chi += e * e; } draws.push(r.mu + sd * norm() / Math.sqrt(chi / (r.k - 1))); } P.update(); });
    clr.addEventListener("click", function () { draws = []; P.update(); });
    P.update = function () {
      var r = fit(), s = D.side(r), pi = r.pi, key = [r.mu, r.se, r.tau2, r.k].join(); if (key !== drawnFor) { draws = []; drawnFor = key; } // dots drawn from another model would be miscounted
      var other = draws.filter(function (v) { return s === "down" ? v >= 0 : s === "up" ? v <= 0 : true; }).length;
      if (!pi) { num(p, ["With fewer than three studies, or a fixed-effect model, there is no prediction interval to show."]); svg.textContent = ""; return; }
      var sideTxt = s === "unclear" ? "" : (pi.lo < 0 && pi.hi > 0) ? "The average is clear, but a single new study could still land on either side of no effect. " : "A new study would be expected to land on the same side of no effect. ";
      num(p, [sideTxt, "The 95% interval for the average is ", { n: f(show(r.lo)) + " to " + f(show(r.hi)) }, pi.hi - pi.lo > (r.hi - r.lo) * 1.001 ? "; the range for one new study is wider: " : "; the range for one new study is the same, because no spread between studies was found: ", { n: f(show(pi.lo)) + " to " + f(show(pi.hi)) }, "." + (draws.length && s !== "unclear" ? " Of " + draws.length + " simulated studies, " + other + " landed on the other side of no effect." : "")]);
      svg.textContent = ""; var rg = range(Math.min(pi.lo, r.lo), Math.max(pi.hi, r.hi), draws.length ? [Math.min.apply(null, draws), Math.max.apply(null, draws)] : []), lo = rg[0], hi = rg[1], L = 20, X = function (v) { return L + (v - lo) / (hi - lo) * (W - L - 20); };
      zeroLine(svg, X, 22, 150, "no effect");
      svg.appendChild(sv("rect", { x: X(pi.lo), y: 100, width: X(pi.hi) - X(pi.lo), height: 14, fill: "var(--accent-soft)", stroke: "var(--accent)" })); svg.appendChild(sv("rect", { x: X(r.lo), y: 96, width: X(r.hi) - X(r.lo), height: 22, fill: "var(--accent)" }));
      note(svg, X(pi.lo), 66, 30, "Range for one new study", "start", X(pi.lo) + 6, 100); note(svg, X(r.hi) + 8, 134, 26, "Range for the average", "start", X(r.hi), 118);
      draws.forEach(function (v, i) { var cy = 40 + (i * 37 % 45), other2 = s !== "unclear" && (s === "down" ? v >= 0 : v <= 0); svg.appendChild(sv("circle", { cx: X(v), cy: cy, r: 3.4, fill: other2 ? "var(--warn)" : "var(--muted)", opacity: .75 })); });
      axis(svg, X, lo, hi, 200, W - 20, L);
    };
    return P.done() && P;
  }

  function secFunnel() {
    var P = section("Small studies", "Do the small studies tell a different story?"), p = P.text();
    var W = 680, H = 340, svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": "Funnel plot" }); P.fig.appendChild(svg);
    var capBase = "Each dot is a study: precise ones near the top. With no bias and no real differences between studies, dots scatter evenly inside the funnel. Click a dot to leave it out.", showZ = false, showRE = false;
    function tog(txt, id, set) { var l = el("label", null, " " + txt), c = el("input"); c.type = "checkbox"; c.id = id; l.insertBefore(c, l.firstChild); c.addEventListener("change", function () { set(c.checked); P.update(); }); P.ctrl.appendChild(l); return l; }
    var zLab = tog("Show significance zones", "funnel-zones", function (v) { showZ = v; }); tog("Show the random-effects funnel", "funnel-re", function (v) { showRE = v; });
    P.cap.textContent = capBase;
    P.update = function () {
      var r = fit(), ex = {}; S.exclude.forEach(function (i) { ex[i] = 1; }); var canZ = D.nullOf(S.scale) !== null; zLab.hidden = !canZ;
      var pts = S.studies.filter(function (s, i) { return !ex[i]; }).map(function (s) { return { y: s.yi, se: Math.sqrt(s.vi) }; }), eg = (pts.length >= 10 && window.AlmEgger) ? window.AlmEgger.eggerTest(pts) : null;
      num(p, [eg === null ? "With " + pts.length + " studies a test for lopsidedness would have too little power to say anything, so none is run. Look at the picture, and treat any pattern as a question rather than an answer." : eg.p < 0.1 ? "The funnel looks lopsided (Egger test p = " + f(eg.p, 3) + "): small studies give different effects from large ones. That can mean selective reporting, or simply that small studies differ from large ones." : "The funnel looks reasonably balanced (Egger test p = " + f(eg.p, 2) + ")."]);
      svg.textContent = ""; var maxSe = 0, lo = Infinity, hi = -Infinity; S.studies.forEach(function (s) { var se = Math.sqrt(s.vi); maxSe = Math.max(maxSe, se); lo = Math.min(lo, s.yi); hi = Math.max(hi, s.yi); });
      lo = Math.min(lo, r.mu - 1.96 * maxSe, 0); hi = Math.max(hi, r.mu + 1.96 * maxSe, 0); if (showRE && r.tau2 > 0) { var w2 = 1.96 * Math.sqrt(maxSe * maxSe + r.tau2); lo = Math.min(lo, r.mu - w2); hi = Math.max(hi, r.mu + w2); } var L = 30, T = 16, B = 44, X = function (v) { return L + (v - lo) / (hi - lo) * (W - L - 20); }, Y = function (se) { return T + se / maxSe * (H - T - B); };
      svg.appendChild(sv("polygon", { points: X(r.mu) + "," + Y(0) + " " + X(r.mu - 1.96 * maxSe) + "," + Y(maxSe) + " " + X(r.mu + 1.96 * maxSe) + "," + Y(maxSe), fill: "var(--accent-soft)" })); svg.appendChild(sv("line", { x1: X(r.mu), x2: X(r.mu), y1: Y(0), y2: Y(maxSe), stroke: "var(--ink)" }));
      var zoneNote = "";
      if (showZ && canZ) { // where a study's own result would be clear on its own: |effect| above 1.96 SE (p<0.05) or 2.576 SE (p<0.01), against no effect
        [[1.96, .09], [2.576, .13]].forEach(function (zz) { [1, -1].forEach(function (sd) { var edge = sd > 0 ? hi : lo, seE = Math.min(maxSe, Math.abs(edge) / zz[0]); svg.appendChild(sv("polygon", { points: X(0) + "," + Y(0) + " " + X(sd * zz[0] * seE) + "," + Y(seE) + " " + X(edge) + "," + Y(seE) + " " + X(edge) + "," + Y(0), fill: "var(--warn)", opacity: zz[1] })); }); });
        zoneNote = " Shaded: the study's own result would be statistically clear (p below 0.05, darker below 0.01); the pale middle is where it would not be. If small studies sit mostly in the shaded zones and the pale middle is nearly empty, that fits selective reporting, but a large true effect or real differences between studies can look the same.";
      }
      if (showRE && r.tau2 > 0) { [1, -1].forEach(function (sd) { var pts2 = []; for (var q = 0; q <= 24; q++) { var se = maxSe * q / 24; pts2.push(X(r.mu + sd * 1.96 * Math.sqrt(se * se + r.tau2)) + "," + Y(se)); } svg.appendChild(sv("polyline", { points: pts2.join(" "), fill: "none", stroke: "var(--ink)", "stroke-dasharray": "4 3", "stroke-width": 1.2 })); }); zoneNote += " Dashed: where 95% of studies would fall if true effects differ by the estimated between-study spread (wider than the plain triangle, which allows for chance only)."; }
      else if (showRE) zoneNote += " No dashed lines: this analysis has no between-study spread (it is estimated as zero, or a common effect is assumed), so the random-effects funnel is the plain triangle.";
      P.cap.textContent = capBase + zoneNote;
      zeroLine(svg, X, T, H - B, "");
      S.studies.forEach(function (s, i) { var off = !!ex[i], c = sv("circle", { cx: X(s.yi), cy: Y(Math.sqrt(s.vi)), r: 5.5, fill: off ? "none" : "var(--accent)", stroke: off ? "var(--off)" : "var(--accent)", "stroke-width": 1.6, tabindex: 0, role: "button", "aria-label": s.label, style: "cursor:pointer" });
        c.addEventListener("click", function () { toggle(i); }); c.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(i); } });
        c.addEventListener("mousemove", function (e) { tip(e, s.label + ": " + f(show(s.yi)) + ", SE " + f(Math.sqrt(s.vi), 3)); }); c.addEventListener("mouseleave", function () { tip(); }); svg.appendChild(c); });
      note(svg, X(r.mu) + 8, Y(maxSe * .06), 22, "Precise studies", "start"); svg.appendChild(sv("text", { x: X(r.mu), y: H - 8, "font-size": 11, "text-anchor": "middle", fill: "var(--muted)" }, "Effect" + (S.scale === "log" ? " (log scale)" : ""))); 
    };
    return P.done() && P;
  }


  /* The whole house: every defensible analysis at once (method x each study left out), sorted by estimate, with a matrix showing which. */
  function drawSpec(svgHost, st, after) {
    S = st; var sc = D.specCurve(S.studies, cfg()), items = sc.items, n = items.length, svg = svgHost.firstChild;
    if (!svg) { svg = sv("svg", { role: "group", "aria-label": "Every analysis at once" }); svgHost.appendChild(svg); } svg.textContent = "";
    var W = 680, L = 150, R = 14, T = 22, curveH = 170, rowH = 10, mrows = [], studies = S.studies.map(function (s, i) { return i; }).filter(function (i) { return S.exclude.indexOf(i) < 0; });
    D.METHODS.forEach(function (m) { [false, true].forEach(function (k) { if (!(m === "FE" && k)) mrows.push({ m: m, k: k }); }); });
    var H = T + curveH + 24 + (mrows.length + 1 + studies.length) * rowH + 30; svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    var lo = Infinity, hi = -Infinity; items.forEach(function (x) { lo = Math.min(lo, x.fit.lo); hi = Math.max(hi, x.fit.hi); }); var rg = range(lo, hi); lo = rg[0]; hi = rg[1];
    function Y(v) { return T + (hi - v) / (hi - lo) * curveH; } var step = (W - L - R) / n, XI = function (i) { return L + (i + .5) * step; };
    svg.appendChild(sv("line", { x1: L, x2: W - R, y1: Y(0), y2: Y(0), stroke: "var(--ink)" })); svg.appendChild(sv("text", { x: L - 8, y: Y(0) + 4, "font-size": 11, "text-anchor": "end", "font-style": "italic" }, "no effect"));
    var tk = S.scale === "log" ? [0.1, 0.2, 0.5, 1, 2].map(Math.log).filter(function (v) { return v > lo && v < hi && v !== 0; }) : []; tk.forEach(function (v) { svg.appendChild(sv("text", { x: L - 8, y: Y(v) + 4, "font-size": 10, "text-anchor": "end", fill: "var(--muted)" }, f(show(v), 2))); svg.appendChild(sv("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--border)", "stroke-dasharray": "2 4" })); });
    var col = { down: "var(--accent)", up: "var(--accent)", unclear: "var(--warn)" };
    var cur = D.side(D.fit(S.studies, cfg()));
    var mrowIndex = function (x) { for (var j = 0; j < mrows.length; j++) if (mrows[j].m === x.method && mrows[j].k === x.knha) return j; return -1; };
    var my0 = T + curveH + 24, sy = my0 + (mrows.length + 1) * rowH;
    mrows.forEach(function (r, j) { svg.appendChild(sv("text", { x: L - 8, y: my0 + j * rowH + 8, "font-size": 9, "text-anchor": "end", fill: "var(--muted)" }, r.m + (r.k ? "+HK" : ""))); });
    svg.appendChild(sv("text", { x: L - 8, y: my0 + mrows.length * rowH + 8, "font-size": 9, "text-anchor": "end", fill: "var(--muted)", "font-weight": 700 }, "Left out →"));
    studies.forEach(function (i, j) { var l = S.studies[i].label; svg.appendChild(sv("text", { x: L - 8, y: sy + j * rowH + 8, "font-size": 9, "text-anchor": "end", fill: "var(--muted)" }, l.length > 22 ? l.slice(0, 21) + "…" : l)); });
    items.forEach(function (x, i) {
      var c = x.side === cur ? "var(--accent)" : "var(--warn)", g = sv("g", { style: "cursor:pointer" }), cx = XI(i);
      g.appendChild(sv("rect", { x: cx - step / 2, y: T - 6, width: step, height: H - T, fill: "transparent" }));
      g.appendChild(sv("line", { x1: cx, x2: cx, y1: Y(x.fit.lo), y2: Y(x.fit.hi), stroke: c, "stroke-width": Math.max(.8, Math.min(2, step * .6)), opacity: .55 }));
      g.appendChild(sv("circle", { cx: cx, cy: Y(x.fit.mu), r: Math.max(1.2, Math.min(2.6, step * .7)), fill: c }));
      var mj = mrowIndex(x); g.appendChild(sv("circle", { cx: cx, cy: my0 + mj * rowH + 5, r: Math.max(1.1, Math.min(2.3, step * .6)), fill: c }));
      var dj = x.dropped === null ? -1 : studies.indexOf(x.dropped); g.appendChild(sv("circle", { cx: cx, cy: (dj < 0 ? my0 + mrows.length * rowH : sy + dj * rowH) + 5, r: Math.max(1.1, Math.min(2.3, step * .6)), fill: dj < 0 ? "var(--ink)" : c }));
      g.addEventListener("mousemove", function (e) { tip(e, x.method + (x.knha ? "+HK" : "") + (x.dropped === null ? ", all kept studies" : ", without " + S.studies[x.dropped].label) + ": " + ci(x.fit)); }); g.addEventListener("mouseleave", function () { tip(); });
      g.addEventListener("click", function () { S.method = x.method; if (x.method !== "FE") S.knha = x.knha; if (x.dropped !== null && S.exclude.indexOf(x.dropped) < 0) S.exclude.push(x.dropped); after(); });
      svg.appendChild(g);
    });
    svg.appendChild(sv("text", { x: L, y: H - 8, "font-size": 10, fill: "var(--muted)" }, "Each column is one analysis, ordered from lowest to highest estimate. Dots below say which method and which study left out."));
    return sc;
  }
  function secSpec() {
    var P = section("The whole house", "Every reasonable analysis, side by side"), p = P.text();
    var box = el("div"); P.fig.appendChild(box); P.cap.textContent = "Blue: the conclusion matches the one you are using. Orange: it differs. Hover a column to see what it is; click to adopt that analysis (method, and the study left out) everywhere on the page.";
    P.update = function () {
      var sc = drawSpec(box, S, update), c = sc.counts, tot = sc.n, lo = show(sc.items[0].fit.mu), hi = show(sc.items[tot - 1].fit.mu), cur = D.side(fit()), same = c[cur];
      num(p, ["Pick any of the ", { n: String(D.METHODS.length * 2 - 1) }, " method settings and drop any one of the studies still in, or none: that is ", { n: String(tot) }, " analyses. Their estimates run from ", { n: f(lo) }, " to ", { n: f(hi) }, ". ", same === tot ? "Every one of them reaches the same conclusion." : { n: String(same) + " of " + tot }, same === tot ? "" : " reach the conclusion you are looking at; the rest do not."]);
    };
    return P.done() && P;
  }


  /* ---------- the whole review: every outcome, with its stability signals ---------- */
  var SYM = { ok: ["\u2713", "var(--ok)", "holds"], mid: ["~", "var(--warn)", "partly"], warn: ["\u25b2", "var(--warn)", "does not hold"], na: ["\u2013", "var(--off)", "not applicable"] };
  function outcomeInfo(st, i) {
    var o = st.outcomes[i], ex = (st.excludeAll && st.excludeAll[i]) || [], c = { method: st.method, knha: st.knha, exclude: ex }, fx = D.fit(o.studies, c); if (!fx) return null;
    var pts = o.studies.filter(function (s, j) { return ex.indexOf(j) < 0; }).map(function (s) { return { y: s.yi, se: Math.sqrt(s.vi) }; });
    var eg = (pts.length >= 10 && window.AlmEgger) ? window.AlmEgger.eggerTest(pts) : null;
    var ch = D.checks(o.studies, c, eg, o.scale), app = ch.filter(function (x) { return x.status !== "na"; }), good = app.filter(function (x) { return x.status === "ok"; }).length;
    return { o: o, fit: fx, side: D.nullOf(o.scale) === null ? "none" : D.side(fx), checks: ch, applicable: app.length, good: good, show: function (v) { return D.back(v, o.scale); } };
  }
  function allInfo(st) { return st.outcomes.map(function (o, i) { return outcomeInfo(st, i); }); }
  var DOMW = { benefit: "Benefit", harm: "Harm", other: "Other" };
  function drawOverview(box, st, onPick, filter) {
    S = st; box.textContent = ""; var infos = allInfo(st), keys = infos[0] ? infos[0].checks.map(function (c) { return c.label; }) : [];
    var chips = el("div", "row"); box.appendChild(chips);
    ["all", "benefit", "harm"].forEach(function (k) { if (k !== "all" && !st.outcomes.some(function (o) { return o.domain === k; })) return; var b = el("button", null, k === "all" ? "All outcomes" : DOMW[k]); b.type = "button"; b.setAttribute("aria-pressed", String((filter.v || "all") === k)); if ((filter.v || "all") === k) b.className = "primary"; b.addEventListener("click", function () { filter.v = k; drawOverview(box, st, onPick, filter); }); chips.appendChild(b); });
    var wrap = el("div", "tablewrap"), tb = el("table"), th = el("tr"); ["Outcome", "Pooled effect (95% CI)", "Reads as"].forEach(function (h) { th.appendChild(el("th", null, h)); });
    keys.forEach(function (k, j) { var h = el("th", null, ""); h.title = k; h.setAttribute("aria-label", k); h.style.cssText = "writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap;text-align:left;vertical-align:bottom;height:11.5rem;font-weight:600;font-size:.76rem"; h.textContent = k; th.appendChild(h); }); th.appendChild(el("th", null, "Signals")); var thd = el("thead"); thd.appendChild(th); tb.appendChild(thd);
    var body = el("tbody");
    infos.forEach(function (x, i) {
      if (!x || (filter.v && filter.v !== "all" && x.o.domain !== filter.v)) return;
      var tr = el("tr"); tr.style.cursor = "pointer"; tr.tabIndex = 0; tr.setAttribute("role", "button"); tr.setAttribute("aria-label", "Open " + x.o.name);
      if (i === st.outcome) tr.style.background = "var(--accent-soft)";
      var c1 = el("td", null, x.o.name); c1.appendChild(el("span", "hint", "  " + (DOMW[x.o.domain] || "") + " · " + x.fit.k + " studies")); c1.style.whiteSpace = "normal"; tr.appendChild(c1);
      tr.appendChild(el("td", null, ({ PLO: "Proportion", ZCOR: "Correlation" }[x.o.measure] || x.o.measure || "Effect") + " " + f(x.show(x.fit.mu)) + " (" + f(x.show(x.fit.lo)) + " to " + f(x.show(x.fit.hi)) + ")"));
      tr.appendChild(el("td", null, { down: "lower", up: "higher", unclear: "unclear", none: "\u2013" }[x.side]));
      x.checks.forEach(function (c) { var s = SYM[c.status], td = el("td", null, s[0]); td.style.cssText = "text-align:center;font-weight:700;color:" + s[1]; td.title = c.label + " — " + s[2] + ": " + c.detail; td.setAttribute("aria-label", c.label + ": " + s[2]); tr.appendChild(td); });
      tr.appendChild(el("td", null, x.good + " of " + x.applicable));
      function go() { onPick(i); } tr.addEventListener("click", go); tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      body.appendChild(tr);
    });
    tb.appendChild(body); wrap.appendChild(tb); box.appendChild(wrap);
    box.appendChild(el("p", "hint", "\u2713 holds   ~ partly   \u25b2 does not hold   \u2013 not applicable. Hover a symbol for the reason; click a row to open that outcome. These are stability signals computed from the data, not a GRADE rating: certainty also depends on judgements (risk of bias, indirectness, imprecision) that only a reviewer can make."));
    return infos;
  }
  function reviewHeadline(st) {
    var infos = allInfo(st).filter(function (x) { return x && x.side !== "none"; }), n = infos.length, clear = infos.filter(function (x) { return x.side !== "unclear"; }), solid = clear.filter(function (x) { return x.good === x.applicable; }).length;
    if (!n) return { h: st.outcomes.length + " outcomes", d: "These are proportions, which have no value that means \"no effect\"; compare the estimates themselves." };
    var frag = clear.filter(function (x) { return x.checks.some(function (c) { return (c.key === "loo" || c.key === "method") && c.status === "warn"; }); });
    var names = frag.map(function (x) { return x.o.name; }), list = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0], c = clear.length;
    return { h: solid ? solid + " of " + n + " outcomes " + (solid === 1 ? "holds" : "hold") + " up under every check that could be run" : "No outcome passes every check",
      d: (c === 0 ? "In none of the " + n + " outcomes does the interval exclude no effect." : c === n ? "In all " + n + " outcomes the interval excludes no effect." : "In " + c + " of " + n + " outcomes the interval excludes no effect.") +
        (frag.length ? " " + list + (frag.length === 1 ? " is" : " are") + " fragile: the conclusion changes when one study is dropped or the method changes." : c ? " None of these conclusions changes when one study is dropped or the method changes." : "") };
  }
  function secReview() {
    var P = section("The whole review", "Every outcome, and how well each one holds up"), p = P.text(), box = el("div"), filt = {}; P.fig.appendChild(box);
    P.cap.textContent = "One row per outcome. The symbols are the seven stability checks (hover a row for what each one means), applied to each outcome with the method settings you have chosen.";
    P.update = function () {
      var infos = drawOverview(box, S, function (i) { window.AlmDashPick(i); }, filt), rh = reviewHeadline(S); p.textContent = rh.d + " Click an outcome to read its own story below.";
    };
    return P.done() && P;
  }

  function build(h) {
    h.textContent = ""; var hl = headline.call(null);
    var top = el("div"); var by = el("div", "byline", "Review dashboard · " + S.studies.length + " studies"); top.appendChild(by); h._by = by; var H1 = el("h1", "headline"), deck = el("p", "deck"); top.appendChild(H1); top.appendChild(deck);
    var chips = el("div", "row"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Outcome"); if (S.outcomes.length > 1) { chips.appendChild(el("span", "hint", "Outcome: ")); S.outcomes.forEach(function (o, i) { var b = el("button", null, o.name); b.type = "button"; b.dataset.i = i; b.addEventListener("click", function () { window.AlmDashPick(i); }); chips.appendChild(b); }); top.appendChild(chips); }
    h._chips = chips; h.appendChild(top);
    parts = (S.outcomes.length > 1 ? [secReview()] : []).concat([secForest(), secCum()].concat(S.studies.some(function (x) { return x.rob; }) ? [secRob()] : []).concat([secLOO(), secMethods(), secSpec(), secNext(), secFunnel()])); parts.forEach(function (x) { h.appendChild(x.sec); });
    var end = el("section", "pre"); end.appendChild(el("div", "k", "Your turn")); end.appendChild(el("h2", null, "Now try it on your own terms")); end.appendChild(el("p", null, "Everything above is live and shares one set of settings. Open the explorer for all panels side by side, or copy a link that opens exactly this view for a co-author."));
    var cta = el("div", "cta"), b1 = el("button", "primary", "Open the explorer"), b2 = el("button", null, "Copy a link to this view"); b1.type = b2.type = "button"; b1.addEventListener("click", function () { window.AlmDashGoExplore(); }); b2.addEventListener("click", function () { document.getElementById("share").click(); });
    cta.appendChild(b1); cta.appendChild(b2); end.appendChild(cta); h.appendChild(end);
    h.appendChild(el("p", "note", "How to read this. Every number is computed in your browser by the same code as the other pages (checked against R's metafor). The words describe what the numbers do when studies are dropped or methods change; they do not judge study quality, and they are not advice about care. Simulated dots are illustrations."));
    h._head = [H1, deck]; h.classList.toggle("fx", !reduce && "IntersectionObserver" in window);
    if (h.classList.contains("fx")) { var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.remove("pre"); io.unobserve(e.target); } }); }, { threshold: .08 }); h.querySelectorAll("section").forEach(function (s) { io.observe(s); }); } else h.querySelectorAll("section").forEach(function (s) { s.classList.remove("pre"); });
    var bar = document.getElementById("progress"); if (!window.__dashBar) { window.__dashBar = true; window.addEventListener("scroll", function () { var d = document.documentElement, m = d.scrollHeight - d.clientHeight; bar.style.width = (m > 0 && !document.getElementById("article").hidden ? 100 * d.scrollTop / m : 0) + "%"; }, { passive: true }); }
  }
  function update() { var hl = headline(); if (host._by) host._by.textContent = "Review dashboard · " + S.studies.length + " studies"; Array.prototype.forEach.call(host._chips.querySelectorAll("button"), function (b) { var on = +b.dataset.i === S.outcome; b.className = on ? "primary" : ""; b.setAttribute("aria-pressed", String(on)); }); host._head[0].textContent = hl.h; host._head[1].textContent = hl.d; parts.forEach(function (x) { x.update(); }); if (window.AlmDashSync) window.AlmDashSync(); }
  window.AlmStory = { drawOverview: drawOverview, drawSpec: drawSpec, render: function (h, st) { S = st; host = h; if (h.__st !== st) { h.__st = st; build(h); } update(); } };
})();
