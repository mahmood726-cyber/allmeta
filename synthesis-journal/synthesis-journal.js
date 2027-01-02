/* synthesis-journal.js — render an Ahmadmeta review as a Synthēsis journal article.
 * Browser port of the synthesis-paper-spec/metapaper STANDARD (typography, figure
 * house rules, structured abstract, how-to-cite). Truth-first: every number is read
 * from the synthesis buses (ma-studies / ma-pooled); nothing is invented. When the
 * buses are empty the page renders a clearly-labelled DEMO so it is usable
 * standalone, and the demo banner says so.
 */
(function () {
  "use strict";
  var Z = 1.959963984540054;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var RATIO_MEASURES = { OR: 1, RR: 1, HR: 1, IRR: 1, ROM: 1, PETO_OR: 1 };
  // Measures whose no-effect value is 0 and which are never back-transformed with exp().
  var DIFFERENCE_MEASURES = { MD: 1, SMD: 1, RD: 1, IRD: 1 };
  function fnum(x, d) { d = d == null ? 2 : d; return (typeof x === "number" && isFinite(x)) ? x.toFixed(d) : "—"; }

  // ---- A clearly-labelled DEMO synthesis (only used when no bus data is present) ----
  var DEMO = {
    demo: true, scale: "ratio", measure: "RR",
    title: "Demonstration synthesis (illustrative data)",
    deck: "A demonstration synthesis — replace it by running a review in Ahmadmeta and returning here.",
    studies: [
      { label: "Study A", est: Math.log(0.79), se: 0.13 },
      { label: "Study B", est: Math.log(0.72), se: 0.11 },
      { label: "Study C", est: Math.log(0.83), se: 0.10 },
      { label: "Study D", est: Math.log(0.67), se: 0.18 },
      { label: "Study E", est: Math.log(0.80), se: 0.07 },
      { label: "Study F", est: Math.log(0.76), se: 0.09 },
      { label: "Study G", est: Math.log(0.88), se: 0.12 }
    ],
    pooled: null
  };

  function readBuses() {
    var studies = [];
    try { if (window.MaStudies) studies = (MaStudies.read() || []).filter(function (s) { return s && isFinite(s.est) && isFinite(s.se) && s.se > 0; }); } catch (e) {}
    var pooledList = [];
    try { if (window.MaPooled) pooledList = MaPooled.read() || []; } catch (e) {}
    if (!studies.length) { var d = DEMO; return { demo: true, scale: d.scale, measure: d.measure, title: d.title, deck: d.deck, studies: d.studies.slice(), pooled: pooled(d.studies, d.scale) }; }
    var pl = pooledList.length ? pooledList[pooledList.length - 1] : null;
    // The measure is read from the data, never guessed: the pooled result's own measure, else the
    // one measure every tagged study carries (ma-studies-v1 "measure"). Ratio measures sit on the
    // log scale on the studies bus, so a study tag also fixes the scale when no pooled result says it.
    var tags = {};
    studies.forEach(function (s) { if (typeof s.measure === "string" && s.measure) tags[s.measure] = true; });
    var tagList = Object.keys(tags).sort();
    var studyMeasure = tagList.length === 1 ? tagList[0] : null;
    var notes = [];
    if (tagList.length > 1) {
      notes.push("The studies carry different effect measures (" + tagList.join(", ") + "); pooling different measures is not valid (Cochrane Handbook 10.2). No summary across them is given here" + (pl ? ", and the saved pooled result is left out" : "") + "; check the extraction.");
      pl = null;
    }
    // The pooled result and the study list are separate stores. A ratio cannot summarise mean or risk differences, nor a
    // difference summarise ratios: exponentiating the studies, or testing the pooled value against the other null, would
    // print numbers that belong to neither analysis. Leave such a pooled result out and say so.
    if (pl && tagList.length) {
      var plRatio = pl.scale === "ratio" || !!RATIO_MEASURES[pl.measure];
      var plDiff = !plRatio && !!DIFFERENCE_MEASURES[pl.measure];
      var allDiff = tagList.every(function (t) { return DIFFERENCE_MEASURES[t]; });
      var allRatio = tagList.every(function (t) { return RATIO_MEASURES[t]; });
      var known = function (m) { return !!(RATIO_MEASURES[m] || DIFFERENCE_MEASURES[m]); };
      // Two different named measures (RR over OR studies) are different analyses too.
      var otherName = !!studyMeasure && known(studyMeasure) && known(pl.measure) && pl.measure !== studyMeasure;
      if (otherName || (plRatio && allDiff) || (plDiff && allRatio)) {
        notes.push("The saved pooled result (" + (pl.measure || "ratio scale, measure not named") + " " + fnum(pl.pointEstimate) + ", 95% CI " + fnum(pl.ciLo) + " to " + fnum(pl.ciHi) +
          ") is " + (otherName ? pl.measure === "PETO_OR" ? "a Peto OR" : "labelled " + pl.measure : plRatio ? "a ratio" : "a difference") + ", but the studies are tagged " + tagList.join(", ") +
          ". It cannot come from these studies, so it is left out; the summary below is computed here from the studies. Send the matching pooled result from the review.");
        pl = null;
      }
    }
    var untagged = studies.filter(function (s) { return !(typeof s.measure === "string" && s.measure); }).length;
    if (studyMeasure && untagged) {
      notes.push(untagged + " of " + studies.length + " studies name no effect measure; the other studies are tagged " + studyMeasure + ". Check that every study is on that measure.");
    }
    var scale = pl && pl.scale ? pl.scale : (studyMeasure ? (RATIO_MEASURES[studyMeasure] ? "ratio" : "linear") : "linear");
    var measure = pl && pl.measure ? pl.measure : studyMeasure;
    var logScale = false;
    if (pl && !pl.measure && scale !== "ratio" && studyMeasure && RATIO_MEASURES[studyMeasure]) {
      // A pooled result exported on the linear scale with no measure over ratio-tagged studies holds
      // log values (grade-push "linear (MD / SMD / log)"); read it verbatim but call it log OR/RR/HR.
      measure = "log " + studyMeasure;
      logScale = true;
      notes.push("The pooled result was sent on the log scale without naming a measure; the studies are tagged " + studyMeasure +
        ", so the values below are log " + studyMeasure + " (exponentiate for the " + studyMeasure + ").");
    }
    if (pl && pl.scale === "linear" && RATIO_MEASURES[pl.measure]) {
      // On the bus "linear" means that no effect is 0, so an entry named OR, RR or HR on that scale holds log values.
      measure = "log " + pl.measure;
      logScale = true;
      notes.push("The pooled result is named " + pl.measure + " but was sent on the linear scale, where no effect is 0, so it is read as log " + pl.measure + " (exponentiate for the " + pl.measure + ").");
    }
    if (pl && pl.measure && studyMeasure && pl.measure !== studyMeasure) {
      notes.push("The pooled result is labelled " + pl.measure + " but the studies are tagged " + studyMeasure + "; check that they come from the same analysis.");
    }
    var measureStated = !!measure;
    if (!measure) {
      measure = (scale === "ratio" ? "ratio" : "effect") + " (measure not stated)";
      notes.push("The effect measure is not stated on the data (" + (tagList.length > 1 ? "the studies carry different measures and the pooled result names none" : "no measure on the pooled result or the studies") + ")" +
        (scale === "ratio" ? "; values are ratios." : "; values are shown on the scale they were analysed on (for OR, RR or HR that is the log scale).") +
        " Name the measure in the app that produced the data.");
    }
    var p;
    if (pl && isFinite(pl.pointEstimate)) {
      // Pooled is read VERBATIM from the producer (never re-pooled — bus contract).
      p = { mu: scale === "ratio" ? Math.log(pl.pointEstimate) : pl.pointEstimate,
            lo: scale === "ratio" ? Math.log(pl.ciLo) : pl.ciLo,
            hi: scale === "ratio" ? Math.log(pl.ciHi) : pl.ciHi,
            natural: pl.pointEstimate, naturalLo: pl.ciLo, naturalHi: pl.ciHi,
            k: pl.k || studies.length, computed: false, model: pl.model || null };
    } else {
      p = tagList.length > 1 ? null : pooled(studies, scale);   // no producer estimate -> compute + label it; never across measures
    }
    return { demo: false, scale: scale, measure: measure, notes: notes, measureStated: measureStated, logScale: logScale,
      title: pl && pl.label ? pl.label : "Evidence synthesis", deck: "", studies: studies, pooled: p,
      asOf: pl && pl.asOf, builtAt: pl && pl.builtAt };
  }

  // Random-effects pool (REML via ma-core) — only used when the bus carries no
  // producer estimate; the result is explicitly labelled "computed here".
  function pooled(studies, scale) {
    var yi = studies.map(function (s) { return s.est; }), vi = studies.map(function (s) { return s.se * s.se; });
    var r;
    try { r = (window.AlmMaCore || {}).pool(yi, vi, { method: "REML", knha: true, knhaFloor: true }); }
    catch (e) { r = null; }
    if (!r) { // fixed-effect fallback
      var sw = 0, swy = 0; for (var i = 0; i < yi.length; i++) { var w = 1 / vi[i]; sw += w; swy += w * yi[i]; }
      var mu = swy / sw, se = Math.sqrt(1 / sw); r = { mu: mu, ciLo: mu - Z * se, ciHi: mu + Z * se, k: yi.length, knha: false, fallback: true };
    }
    var ex = scale === "ratio" ? Math.exp : function (x) { return x; };
    // Record which interval was produced so the label names it: ma-core applies
    // Hartung-Knapp only when df = k-1 >= 1, so at k=1 the interval is the single
    // study's own Wald z interval (as metafor::rma gives at k=1).
    var ciKind = r.knha ? "hk" : (r.k === 1 ? "single" : "z");
    return { mu: r.mu, lo: r.ciLo, hi: r.ciHi, natural: ex(r.mu), naturalLo: ex(r.ciLo), naturalHi: ex(r.ciHi), k: r.k, computed: true, ciKind: ciKind, fallback: !!r.fallback };
  }

  // ---- Inline forest figure, following the metapaper house rules: a single
  // baseline spine, direct study labels (no legend), one brand accent for the
  // study marks and ONE red diamond for the pooled estimate. ----
  function forestSVG(d) {
    var studies = d.studies, ratio = d.scale === "ratio", p = d.pooled;
    var rows = studies.map(function (s) { return { label: s.label, est: s.est, lo: s.est - Z * s.se, hi: s.est + Z * s.se, w: 1 / (s.se * s.se) }; });
    var allLo = Math.min.apply(null, rows.map(function (r) { return r.lo; }).concat([p.lo, 0]));
    var allHi = Math.max.apply(null, rows.map(function (r) { return r.hi; }).concat([p.hi, 0]));
    var pad = (allHi - allLo) * 0.08 || 0.1; allLo -= pad; allHi += pad;
    var W = 760, padL = 168, padR = 92, plotW = W - padL - padR;
    var rowH = 24, top = 26, H = top + rows.length * rowH + 54;
    function X(v) { return padL + (v - allLo) / (allHi - allLo) * plotW; }
    var ex = ratio ? Math.exp : function (x) { return x; };
    var nullX = X(0);
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Forest plot of study and pooled estimates" font-family="Segoe UI, system-ui, sans-serif">';
    // null reference line (dotted)
    svg += '<line x1="' + nullX.toFixed(1) + '" y1="' + (top - 6) + '" x2="' + nullX.toFixed(1) + '" y2="' + (top + rows.length * rowH + 4) + '" stroke="#a7a7a2" stroke-width="1" stroke-dasharray="2 3"/>';
    rows.forEach(function (r, i) {
      var y = top + i * rowH + rowH / 2;
      var sz = 4 + 5 * Math.sqrt(r.w / Math.max.apply(null, rows.map(function (q) { return q.w; })));
      svg += '<text x="8" y="' + (y + 3.5) + '" font-size="11.5" fill="#1d1d1b">' + esc(r.label) + '</text>';
      svg += '<line x1="' + X(r.lo).toFixed(1) + '" y1="' + y + '" x2="' + X(r.hi).toFixed(1) + '" y2="' + y + '" stroke="#054f16" stroke-width="1.3"/>';
      svg += '<rect x="' + (X(r.est) - sz).toFixed(1) + '" y="' + (y - sz) + '" width="' + (2 * sz).toFixed(1) + '" height="' + (2 * sz).toFixed(1) + '" fill="#054f16"/>';
      svg += '<text x="' + (W - 8) + '" y="' + (y + 3.5) + '" font-size="10.5" fill="#6f6f6a" text-anchor="end">' + fnum(ex(r.est)) + ' (' + fnum(ex(r.lo)) + ', ' + fnum(ex(r.hi)) + ')</text>';
    });
    // pooled diamond (red — the one emphasis mark)
    var yD = top + rows.length * rowH + 16, c = X(p.mu), l = X(p.lo), h = X(p.hi);
    svg += '<polygon points="' + l.toFixed(1) + ',' + yD + ' ' + c.toFixed(1) + ',' + (yD - 7) + ' ' + h.toFixed(1) + ',' + yD + ' ' + c.toFixed(1) + ',' + (yD + 7) + '" fill="#9c2b27"/>';
    svg += '<text x="8" y="' + (yD + 3.5) + '" font-size="11.5" font-weight="700" fill="#1d1d1b">Pooled (' + esc(d.measure) + ')</text>';
    svg += '<text x="' + (W - 8) + '" y="' + (yD + 3.5) + '" font-size="10.5" font-weight="700" fill="#9c2b27" text-anchor="end">' + fnum(p.natural) + ' (' + fnum(p.naturalLo) + ', ' + fnum(p.naturalHi) + ')</text>';
    // baseline spine + a few ticks
    var axisY = yD + 22;
    svg += '<line x1="' + padL + '" y1="' + axisY + '" x2="' + (W - padR) + '" y2="' + axisY + '" stroke="#1d1d1b" stroke-width="1"/>';
    var ticks = ratio ? [0.5, 0.75, 1, 1.5, 2] : [allLo, (allLo + allHi) / 2, allHi];
    ticks.forEach(function (t) { var v = ratio ? Math.log(t) : t; if (v < allLo || v > allHi) return; var x = X(v);
      svg += '<line x1="' + x.toFixed(1) + '" y1="' + axisY + '" x2="' + x.toFixed(1) + '" y2="' + (axisY + 4) + '" stroke="#1d1d1b"/>';
      svg += '<text x="' + x.toFixed(1) + '" y="' + (axisY + 15) + '" font-size="9.5" fill="#6f6f6a" text-anchor="middle">' + fnum(ratio ? t : t, ratio ? 2 : 2) + '</text>'; });
    svg += '<text x="' + nullX.toFixed(1) + '" y="' + (axisY + 28) + '" font-size="9" fill="#a7a7a2" text-anchor="middle">no effect</text>';
    svg += "</svg>";
    return svg;
  }

  // ---- Funnel (contour-enhanced). Always rendered; interpretation gated at k<10
  // (the caption says small-study tests are underpowered), following the standard. ----
  function funnelSVG(d) {
    var ratio = d.scale === "ratio", ex = ratio ? Math.exp : function (x) { return x; };
    var studies = d.studies, p = d.pooled;
    var xs = studies.map(function (s) { return s.est; }), ys = studies.map(function (s) { return s.se; });
    var seMax = Math.max.apply(null, ys) * 1.2, mu = p.mu, z = Z;
    var lo = Math.min.apply(null, xs.concat([mu - z * seMax, 0])), hi = Math.max.apply(null, xs.concat([mu + z * seMax, 0]));
    var pad = (hi - lo) * 0.06 || 0.1; lo -= pad; hi += pad;
    var W = 760, padL = 56, padR = 18, padT = 18, padB = 40, plotW = W - padL - padR, plotH = 300;
    function X(v) { return padL + (v - lo) / (hi - lo) * plotW; }
    function Y(se) { return padT + (se / seMax) * plotH; }   // SE increases downward
    var svg = '<svg viewBox="0 0 ' + W + ' ' + (plotH + padT + padB) + '" role="img" aria-label="Funnel plot" font-family="Segoe UI, system-ui, sans-serif">';
    // pseudo 95% CI funnel (dashed grey) from apex (se=0) to se_max
    var axApex = X(mu), bl = X(mu - z * seMax), br = X(mu + z * seMax);
    svg += '<line x1="' + axApex.toFixed(1) + '" y1="' + Y(0) + '" x2="' + bl.toFixed(1) + '" y2="' + Y(seMax) + '" stroke="#a7a7a2" stroke-width="1" stroke-dasharray="4 3"/>';
    svg += '<line x1="' + axApex.toFixed(1) + '" y1="' + Y(0) + '" x2="' + br.toFixed(1) + '" y2="' + Y(seMax) + '" stroke="#a7a7a2" stroke-width="1" stroke-dasharray="4 3"/>';
    // pooled vertical (red) + no-effect dotted
    svg += '<line x1="' + axApex.toFixed(1) + '" y1="' + Y(0) + '" x2="' + axApex.toFixed(1) + '" y2="' + Y(seMax) + '" stroke="#9c2b27" stroke-width="1.1"/>';
    var nx = X(0); svg += '<line x1="' + nx.toFixed(1) + '" y1="' + Y(0) + '" x2="' + nx.toFixed(1) + '" y2="' + Y(seMax) + '" stroke="#a7a7a2" stroke-width="1" stroke-dasharray="1 3"/>';
    // axes: SE on y (label), effect on x
    svg += '<line x1="' + padL + '" y1="' + Y(0) + '" x2="' + padL + '" y2="' + Y(seMax) + '" stroke="#1d1d1b"/>';
    svg += '<text x="14" y="' + ((Y(0) + Y(seMax)) / 2) + '" font-size="10" fill="#6f6f6a" transform="rotate(-90 14 ' + ((Y(0) + Y(seMax)) / 2) + ')" text-anchor="middle">Standard error</text>';
    // study points (brand, white edge)
    studies.forEach(function (s) {
      svg += '<circle cx="' + X(s.est).toFixed(1) + '" cy="' + Y(s.se).toFixed(1) + '" r="5" fill="#054f16" stroke="#fff" stroke-width="0.8"/>';
    });
    // x ticks
    var axisY = Y(seMax) + 4;
    var ticks = ratio ? [0.5, 0.75, 1, 1.5, 2] : [lo, (lo + hi) / 2, hi];
    ticks.forEach(function (t) { var v = ratio ? Math.log(t) : t; if (v < lo || v > hi) return; var x = X(v);
      svg += '<line x1="' + x.toFixed(1) + '" y1="' + axisY + '" x2="' + x.toFixed(1) + '" y2="' + (axisY + 4) + '" stroke="#1d1d1b"/>';
      svg += '<text x="' + x.toFixed(1) + '" y="' + (axisY + 15) + '" font-size="9.5" fill="#6f6f6a" text-anchor="middle">' + fnum(t) + '</text>'; });
    svg += '<text x="' + X(mu).toFixed(1) + '" y="' + (Y(0) + 12) + '" font-size="9.5" font-weight="700" fill="#9c2b27" text-anchor="middle">pooled ' + esc(d.measure) + ' ' + fnum(p.natural) + '</text>';
    svg += "</svg>";
    return svg;
  }

  // ---- Shared mini-forest for leave-one-out and cumulative: rows of est + CI
  // against a shaded reference band (the comparison pooled). ----
  function miniForestSVG(rows, ref, d) {
    var ratio = d.scale === "ratio";
    function toPlot(v) { return ratio ? Math.log(v) : v; }
    var all = rows.reduce(function (a, r) { return a.concat([r.lo, r.hi]); }, [ref.lo, ref.hi, ratio ? 1 : 0]).map(toPlot);
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.08 || 0.1; lo -= pad; hi += pad;
    var W = 760, padL = 200, padR = 96, top = 14, rowH = 22, plotW = W - padL - padR;
    var bandTop = top - 6, bandBot = top + rows.length * rowH + 2;
    function X(v) { return padL + (toPlot(v) - lo) / (hi - lo) * plotW; }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + (bandBot + 34) + '" role="img" aria-label="Sensitivity mini-forest" font-family="Segoe UI, system-ui, sans-serif">';
    // reference band (the overall/current pooled) + its centre
    svg += '<rect x="' + X(ref.lo).toFixed(1) + '" y="' + bandTop + '" width="' + (X(ref.hi) - X(ref.lo)).toFixed(1) + '" height="' + (bandBot - bandTop) + '" fill="#efe4e2" opacity="0.7"/>';
    svg += '<line x1="' + X(ref.est).toFixed(1) + '" y1="' + bandTop + '" x2="' + X(ref.est).toFixed(1) + '" y2="' + bandBot + '" stroke="#9c2b27" stroke-width="1"/>';
    var nx = X(ratio ? 1 : 0); svg += '<line x1="' + nx.toFixed(1) + '" y1="' + bandTop + '" x2="' + nx.toFixed(1) + '" y2="' + bandBot + '" stroke="#a7a7a2" stroke-width="1" stroke-dasharray="2 3"/>';
    rows.forEach(function (r, i) {
      var y = top + i * rowH + rowH / 2;
      svg += '<text x="8" y="' + (y + 3.5) + '" font-size="10.5" fill="#1d1d1b">' + esc(r.label) + '</text>';
      svg += '<line x1="' + X(r.lo).toFixed(1) + '" y1="' + y + '" x2="' + X(r.hi).toFixed(1) + '" y2="' + y + '" stroke="#054f16" stroke-width="1.2"/>';
      svg += '<rect x="' + (X(r.est) - 3.2).toFixed(1) + '" y="' + (y - 3.2) + '" width="6.4" height="6.4" fill="#054f16"/>';
      svg += '<text x="' + (W - 8) + '" y="' + (y + 3.5) + '" font-size="10" fill="#6f6f6a" text-anchor="end">' + fnum(r.est) + ' (' + fnum(r.lo) + ', ' + fnum(r.hi) + ')</text>';
    });
    svg += '<line x1="' + padL + '" y1="' + (bandBot + 8) + '" x2="' + (W - padR) + '" y2="' + (bandBot + 8) + '" stroke="#1d1d1b"/>';
    var ticks = ratio ? [0.5, 0.75, 1, 1.5, 2] : [lo, (lo + hi) / 2, hi];
    ticks.forEach(function (t) { var v = ratio ? Math.log(t) : t; if (v < lo || v > hi) return; var x = X(ratio ? t : t);
      svg += '<line x1="' + x.toFixed(1) + '" y1="' + (bandBot + 8) + '" x2="' + x.toFixed(1) + '" y2="' + (bandBot + 12) + '" stroke="#1d1d1b"/>';
      svg += '<text x="' + x.toFixed(1) + '" y="' + (bandBot + 23) + '" font-size="9.5" fill="#6f6f6a" text-anchor="middle">' + fnum(t) + '</text>'; });
    svg += "</svg>";
    return svg;
  }
  function looRows(d) {
    return d.studies.map(function (_, i) {
      var sub = d.studies.filter(function (__, j) { return j !== i; });
      var p = pooled(sub, d.scale);
      return { label: "Omitting " + d.studies[i].label, est: p.natural, lo: p.naturalLo, hi: p.naturalHi };
    });
  }
  function cumulativeRows(d) {
    var rows = [];
    for (var j = 1; j <= d.studies.length; j++) {
      var sub = d.studies.slice(0, j);
      var p = pooled(sub, d.scale);
      rows.push({ label: "+ " + d.studies[j - 1].label, est: p.natural, lo: p.naturalLo, hi: p.naturalHi });
    }
    return rows;
  }

  function studyTable(d) {
    var ratio = d.scale === "ratio", ex = ratio ? Math.exp : function (x) { return x; };
    var body = d.studies.map(function (s) {
      var lo = ex(s.est - Z * s.se), hi = ex(s.est + Z * s.se), w = 1 / (s.se * s.se);
      return "<tr><td>" + esc(s.label) + "</td><td>" + fnum(ex(s.est)) + "</td><td>" + fnum(lo) + " to " + fnum(hi) + "</td><td>" + fnum(s.se, 3) + "</td></tr>";
    }).join("");
    return '<table class="booktabs"><caption><span class="fnum">Table 1.</span> Included studies and their effect estimates (' + esc(d.measure) + ').</caption>'
      + "<thead><tr><th>Study</th><th>" + esc(d.measure) + "</th><th>95% CI</th><th>SE</th></tr></thead><tbody>" + body + "</tbody></table>";
  }

  var HK_LABEL = "REML, Hartung–Knapp CI with variance floor";
  function computedLabel(p) {
    if (p.ciKind === "single") return "single study (k=1): no pooling; the interval is that study’s own 95% Wald z CI, computed here";
    if (p.fallback) return "fixed-effect (inverse-variance, 95% Wald z CI; random-effects engine unavailable), computed here";
    if (p.ciKind === "hk") return "random-effects (" + HK_LABEL + ", computed here)";
    return "random-effects (REML, 95% Wald z CI, computed here)";
  }

  // Studies on different effect measures: list them, each on its analysis scale, and give no summary or conclusion.
  function renderUnpooled(d) {
    document.getElementById("demoBanner").hidden = true;
    var html = '<div class="letterhead"><span class="wordmark">Synthēsis</span></div><h1 class="title">' + esc(d.title) + "</h1>";
    (d.notes || []).forEach(function (n) { html += '<p class="integrity" role="alert"><b>Check:</b> ' + esc(n) + "</p>"; });
    html += '<h2 class="section">Results</h2><p>No pooled result, figures or conclusion are given, because the ' + d.studies.length + " studies are not on one effect measure.</p>";
    html += '<table class="booktabs"><caption><span class="fnum">Table 1.</span> Included studies as analysed (ratio measures are log values).</caption>'
      + "<thead><tr><th>Study</th><th>Measure</th><th>Estimate</th><th>95% CI</th><th>SE</th></tr></thead><tbody>"
      + d.studies.map(function (s) {
        var m = typeof s.measure === "string" && s.measure ? (RATIO_MEASURES[s.measure] ? "log " : "") + s.measure : "not stated";
        return "<tr><td>" + esc(s.label) + "</td><td>" + esc(m) + "</td><td>" + fnum(s.est) + "</td><td>" + fnum(s.est - Z * s.se) + " to " + fnum(s.est + Z * s.se) + "</td><td>" + fnum(s.se, 3) + "</td></tr>";
      }).join("") + "</tbody></table>";
    document.getElementById("article").innerHTML = html;
  }

  // A 64-bit non-cryptographic content hash, not an article identity or signature. Sort object keys so insertion order does not change it.
  function contentHash(data) {
    function canonical(value) {
      if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
      if (value && typeof value === 'object') return '{' + Object.keys(value).sort().filter(function (k) { return value[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + canonical(value[k]); }).join(',') + '}';
      return JSON.stringify(value);
    }
    var text = canonical(data), hash = 2166136261, hash2 = 2246822507;
    for (var i = 0; i < text.length; i++) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
      hash2 = Math.imul(hash2 ^ text.charCodeAt(i), 3266489909);
    }
    return (hash >>> 0).toString(16).padStart(8, '0') + (hash2 >>> 0).toString(16).padStart(8, '0');
  }
  // Only data-carried ISO dates supply a year; never use the viewing clock or app build.
  function dataYear(d) {
    var stamps = [d.asOf, d.builtAt];
    for (var i = 0; i < stamps.length; i++) {
      var stamp = stamps[i];
      if (typeof stamp !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(stamp)) continue;
      var day = new Date(stamp.slice(0, 10) + "T00:00:00Z");
      if (!isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== stamp.slice(0, 10)) continue;
      if (!isFinite(Date.parse(stamp))) continue;
      return stamp.slice(0, 4);
    }
    return "year not stated";
  }
  function render() {
    var d = readBuses();
    if (!d.pooled) { renderUnpooled(d); return; }
    var ratio = d.scale === "ratio", p = d.pooled, k = d.studies.length;
    var dir = p.natural < (ratio ? 1 : 0) ? "lower" : "higher";
    var sig = (p.naturalLo > (ratio ? 1 : 0)) || (p.naturalHi < (ratio ? 1 : 0));
    var poolWord = p.model === "random" ? "random-effects model" : p.model === "fixed" ? "fixed-effect model"
      : (p.computed ? computedLabel(p) : "as reported by the review");

    var banner = document.getElementById("demoBanner");
    if (d.demo) { banner.hidden = false; banner.textContent = "DEMO — no live synthesis is on the bus. Run a review in Ahmadmeta, then return and press “Refresh from review”."; }
    else if (p.k !== k) {
      // The pooled result and the study list are separate shared stores; they can come from different analyses.
      banner.hidden = false;
      banner.textContent = "Check before using: the pooled estimate was saved for k = " + p.k + " studies, but the shared study list has " + k + ". They may not be from the same analysis; the text below says " + k + " studies.";
    }
    else { banner.hidden = true; }

    var html = "";
    html += '<div class="letterhead"><span class="wordmark">Synthēsis</span>'
      + '<span class="issue-line">Living Evidence Synthesis<br>Content hash: ALM-' + contentHash(d) + ' · ' + (d.demo ? "DEMONSTRATION" : "Living dashboard") + '<br>DOI: not yet assigned</span></div>';
    html += '<p class="kicker">Systematic review &amp; meta-analysis</p>';
    html += '<h1 class="title">' + esc(d.title) + "</h1>";
    if (d.deck) html += '<p class="deck">' + esc(d.deck) + "</p>";
    html += '<p class="byline">Generated by Ahmadmeta · every figure and number is read from the synthesis data, not invented.</p>';
    (d.notes || []).forEach(function (n) { html += '<p class="integrity" role="alert"><b>Check:</b> ' + esc(n) + "</p>"; });

    // Structured abstract
    var absResult = "The pooled " + esc(d.measure) + " across " + k + " studies was <b>" + fnum(p.natural)
      + "</b> (95% CI " + fnum(p.naturalLo) + " to " + fnum(p.naturalHi) + "), " + poolWord + "."
      + (sig ? " The interval excludes no effect." : " The interval includes no effect.");
    html += '<div class="abstract"><h2>Abstract</h2>'
      + '<p><span class="lead">Background.</span> ' + esc(d.title) + " is assessed by pooling the available randomised evidence.</p>"
      + '<p><span class="lead">Methods.</span> ' + k + " studies were combined; the summary effect is reported on the "
      + (d.logScale ? "log" : d.measureStated === false ? (ratio ? "ratio" : "analysis") : (ratio ? "ratio" : "difference")) + " scale (" + esc(d.measure) + "), with a 95% confidence interval.</p>"
      + '<p><span class="lead">Results.</span> ' + absResult + "</p>"
      + '<p><span class="lead">Conclusions.</span> The pooled estimate indicates a ' + dir + " value than the comparator"
      + (sig ? ", with an interval that excludes no effect" : ", though the interval is compatible with no effect") + ".</p></div>";

    // Key finding pull-quote
    html += '<div class="keyfinding"><div class="bar"></div><div><div class="stmt">'
      + esc(d.measure) + " " + fnum(p.natural) + " <span style=\"font-size:.7em;color:#6f6f6a\">(95% CI " + fnum(p.naturalLo) + "–" + fnum(p.naturalHi) + ")</span></div>"
      + '<div class="sub">Pooled across ' + k + " studies · " + poolWord + "</div></div></div>";

    html += '<h2 class="section">Results</h2>';
    html += "<p>The " + k + " included studies and their effect estimates are listed in <b>Table 1</b>; the forest plot in <b>Figure 1</b> shows each study estimate with its 95% confidence interval and the pooled summary. " + absResult.replace(/<\/?b>/g, "") + "</p>";
    html += studyTable(d);
    // Figure catalogue in the fixed order (forest, L'Abbé, RoB, leave-one-out,
    // cumulative, funnel); only the SUPPORTED figures are rendered and numbered,
    // the rest are surfaced honestly in a figure inventory (metapaper SPEC 3.2).
    var fnum2 = 0; function nextFig() { return ++fnum2; }
    function figure(svg, caption) { return '<figure class="fig">' + svg + '<figcaption><span class="fnum">Figure ' + nextFig() + '.</span> ' + caption + "</figcaption></figure>"; }
    var skipped = [];
    html += figure(forestSVG(d), "Forest plot of the " + k + " study estimates (brand squares, sized by precision) and the pooled estimate (red diamond). The dotted line marks no effect" + (ratio ? " (" + esc(d.measure) + " = 1)" : " (" + esc(d.measure) + " = 0)") + ".");
    // L'Abbé and RoB need data the effect-size bus doesn't carry — never fabricated.
    skipped.push("<b>L’Abbé plot</b> — no per-arm event counts on the bus (effect estimates were entered directly).");
    skipped.push("<b>Risk-of-bias traffic light</b> — no per-study RoB judgements on the bus.");
    if (k >= 3) {
      // The reference band must use the SAME engine (REML, floored Hartung-Knapp) as the
      // LOO/cumulative rows so the all-trials cumulative row coincides with the
      // band by construction. The abstract/keyfinding/forest headline keep the
      // verbatim bus value (p.natural) per the bus contract.
      var refP = pooled(d.studies, d.scale);
      var miniRef = { est: refP.natural, lo: refP.naturalLo, hi: refP.naturalHi };
      var sensNote = p.computed ? "" : " These sensitivity panels are recomputed here (" + HK_LABEL + ") and may differ from the summary above, which is read verbatim from the review.";
      html += figure(miniForestSVG(looRows(d), miniRef, d),
        "Leave-one-out sensitivity: the " + esc(d.measure) + " re-pooled with each trial removed in turn, against the all-trials estimate (red band). A row far from the band marks an influential trial." + sensNote);
      html += figure(miniForestSVG(cumulativeRows(d), miniRef, d),
        "Cumulative meta-analysis: the " + esc(d.measure) + " as trials accrue in the order they appear in the review, against the current estimate (red band)." + sensNote);
    } else {
      skipped.push("<b>Leave-one-out</b> and <b>cumulative</b> sensitivity — too few trials (k=" + k + "; needs k≥3).");
    }
    var funnelNote = k < 10 ? " With k=" + k + " (<10), small-study/asymmetry tests are underpowered and are not used for inference here." : "";
    html += figure(funnelSVG(d), "Funnel plot: each study’s effect against its standard error, with the pooled estimate (red) and the 95% pseudo-confidence funnel (dashed)." + funnelNote);

    html += '<p style="font-family:var(--sans);font-size:11px;color:#6f6f6a"><b style="color:#054f16">Figures not shown (data-gated, never fabricated):</b> ' + skipped.join(" ") + "</p>";

    html += '<h2 class="section">Included studies</h2>';
    html += '<ol class="refs">' + d.studies.map(function (s) { return "<li>" + esc(s.label) + ". (Full citation from the review’s extraction record.)</li>"; }).join("") + "</ol>";
    if (d.demo) html += '<p class="integrity">Demonstration data — not a real synthesis. The “included studies” above are illustrative labels.</p>';

    // Open access + how to cite
    var year = dataYear(d);
    html += '<div class="howtocite"><h3>How to cite</h3><div class="cite">Ahmadmeta living evidence synthesis. <i>'
      + esc(d.title) + "</i>. Synthēsis (living dashboard), " + year + ". DOI: not yet assigned.</div></div>";
    html += '<div class="oa"><span>© ' + year + " · CC BY 4.0 (diamond open access). Figures and numbers traced to the synthesis data.</span>"
      + '<span style="text-align:right">Published in <b>Synthēsis</b> · synthesis-medicine.org</span></div>';

    document.getElementById("article").innerHTML = html;
  }

  function importRapidMeta(text) {
    if (!window.RapidMetaImport) { alert("RapidMeta bridge not loaded."); return; }
    var cfg; try { cfg = JSON.parse(text); } catch (e) { alert("That file is not valid JSON."); return; }
    var res;
    try { res = RapidMetaImport.loadToBus(cfg); } catch (e) { alert("Import failed: " + e.message); return; }
    if (!res.studies.length) { alert("No usable trials found (need publishedHR+CI or 2×2 counts)."); return; }
    render();
    if (res.skipped.length) {
      var banner = document.getElementById("demoBanner");
      banner.hidden = false;
      banner.textContent = "Imported " + res.studies.length + " trial(s) from RapidMeta; skipped " + res.skipped.length + " with no usable effect.";
    }
  }

  function boot() {
    render();
    var p = document.getElementById("btnPrint"); if (p) p.addEventListener("click", function () { window.print(); });
    var r = document.getElementById("btnRefresh"); if (r) r.addEventListener("click", render);
    var imp = document.getElementById("btnImportRM"), file = document.getElementById("rmFile");
    if (imp && file) {
      imp.addEventListener("click", function () { file.click(); });
      file.addEventListener("change", function () {
        var f = file.files && file.files[0]; if (!f) return;
        var rd = new FileReader();
        rd.onload = function () { importRapidMeta(String(rd.result)); file.value = ""; };
        rd.readAsText(f);
      });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
