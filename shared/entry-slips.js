/* shared/entry-slips.js - which typed numbers to double-check first.
 *
 * Every number the analysis uses is replaced, one at a time, by each value it could have been if ONE typing slip had
 * been made, and the whole meta-analysis is run again each time. Numbers whose slips change the conclusion come first.
 *
 * Slips tried (from the number as typed back to the number that was meant):
 *   digit     one digit was mistyped                       41 <- 11, 21, ..., 40, 42, ...
 *   swap      two neighbouring digits were exchanged       41 <- 14
 *   doubled   a digit was typed twice                      441 <- 41
 *   missed    one digit was left out                       41 <- 141, 401, 410, ...
 *   point     the decimal point is one place out           4.1 <- 0.41, 41      (numbers typed with a decimal point)
 *   sign      the minus sign was lost or added             0.42 <- -0.42        (means, effects, correlations)
 *   se        a standard error was typed as an SD          SD <- SD * sqrt(n)
 * Values the page could not use (events above the total, an SD of zero, limits not around the estimate) are not tried:
 * the page already refuses those rows.
 *
 * "Conclusion" is the side of no effect on which the confidence interval lies: below, includes, above.
 * Numbers with at least one such slip are listed; the others are not, and none of their slips changes the conclusion.
 * Order: each slip that changes the conclusion counts by how much better (or worse) the study would agree with the other
 * studies if the slip were undone, exp((z typed^2 - z corrected^2) / 2) with z the distance from the others' pooled
 * mean. Averaged within each kind of slip, then over the kinds that apply, so a kind with many variants (a missed
 * digit) does not swamp the rest. Chosen on one half of the benchmark datasets and tested on the other half:
 * benchmark/beyond-r/check-first. It orders the checking. It is NOT the probability that a number is wrong.
 *
 * Needs shared/analyse-my-data.js (window.AlmAnalyse / require). No DOM.
 */
(function (global) {
  "use strict";
  function engine() { return global.AlmAnalyse || (typeof require !== "undefined" ? require("./analyse-my-data.js") : null); }
  var ROLES = {
    binary: ["ev1", "n1", "ev0", "n0"], continuous: ["m1", "sd1", "n1", "m0", "sd0", "n0"], correlation: ["r", "n"],
    proportion: ["events", "total"], "effect-se": ["est", "se", "vi"], "effect-ci": ["est", "lo", "hi"]
  };
  var SIGNED = { m1: 1, m0: 1, est: 1, r: 1, lo: 1, hi: 1 };
  var KIND_TEXT = { digit: "one digit mistyped", swap: "two digits exchanged", doubled: "a digit typed twice", missed: "a digit left out",
    point: "decimal point one place out", sign: "minus sign lost or added", se: "a standard error typed as an SD" };

  // Every value the typed text could stand for after one slip: [{ text, kind }], without repeats and without the typed value.
  function candidates(raw, role, n) {
    var s = String(raw).trim(), m = /^([+-]?)(\d*)(\.(\d*))?$/.exec(s), out = [], seen = {};
    if (!m || (m[2] === "" && !m[4])) return out;
    var neg = m[1] === "-", ip = m[2], fp = m[4] || "", dot = !!m[3], typed = Number(s);
    seen[typed] = 1;
    function push(i, f, kind, flip) {
      if (i.length > 1 && i[0] === "0") return;           // nobody writes 041
      var t = ((flip ? !neg : neg) ? "-" : "") + (i === "" ? "0" : i) + (f !== "" ? "." + f : ""), v = Number(t);
      if (!isFinite(v) || seen[v]) return;
      seen[v] = 1; out.push({ text: t, kind: kind });
    }
    var d = ip + fp, p = ip.length, i, c;
    function at(str, cut, kind) { push(str.slice(0, cut), str.slice(cut), kind); }
    for (i = 0; i < d.length; i++) for (c = 0; c < 10; c++) if (String(c) !== d[i]) at(d.slice(0, i) + c + d.slice(i + 1), p, "digit");
    for (i = 0; i + 1 < d.length; i++) if (d[i] !== d[i + 1]) at(d.slice(0, i) + d[i + 1] + d[i] + d.slice(i + 2), p, "swap");
    for (i = 0; i + 1 < d.length; i++) if (d[i] === d[i + 1] && (i + 1 < p || i >= p)) at(d.slice(0, i) + d.slice(i + 1), i < p ? p - 1 : p, "doubled");
    for (i = 0; i <= d.length; i++) for (c = 0; c < 10; c++) {
      at(d.slice(0, i) + c + d.slice(i), i <= p ? p + 1 : p, "missed");
      if (i === p && dot) at(d.slice(0, i) + c + d.slice(i), p, "missed"); // straight after the point as well as before it
    }
    if (dot) { at(d, p + 1, "point"); if (p > 0) at(p === 1 ? "0" + d : d, p === 1 ? 1 : p - 1, "point"); }
    if (SIGNED[role]) push(ip, fp, "sign", true);
    if ((role === "sd1" || role === "sd0") && n > 1 && typed > 0) {
      var v = typed * Math.sqrt(n); if (!seen[v]) out.push({ text: String(Number(v.toPrecision(12))), kind: "se" });
    }
    return out;
  }

  function side(an) { return an.lo > 0 ? 1 : an.hi < 0 ? -1 : 0; }

  // The work as a list of small steps, so a page can run it without freezing.
  function plan(table, det, opts) {
    opts = opts || {}; var A = engine(), m = det.mapping, roles = ROLES[det.type];
    if (!roles) throw new RangeError("Not available for this kind of data.");
    var eo = { measure: opts.measure }, ao = opts.analyse || {}, base = A.toEffects(table, det, eo), an0 = A.analyse(base, ao);
    var hasNull = base.scale !== "logit", cells = [], skipped = [], seenCol, pos = {};
    base.studies.forEach(function (s, i) { pos[s.row] = i; });
    if (det.type === "effect-se" && m.se !== undefined) roles = ["est", "se"];
    base.studies.forEach(function (s) {
      seenCol = {};
      var row = table.rows[s.row - 1];
      roles.forEach(function (role) {
        var j = m[role]; if (j === undefined || seenCol[j]) return; seenCol[j] = 1;
        var n = role === "sd1" ? Number(row[m.n1]) : role === "sd0" ? Number(row[m.n0]) : NaN, cs = candidates(row[j], role, n);
        if (!cs.length) { skipped.push({ row: s.row, study: s.label, column: table.headers[j], typed: row[j] }); return; }
        cells.push({ row: s.row, study: s.label, role: role, col: j, column: table.headers[j], typed: row[j], cands: cs });
      });
    });
    function refit(row, newRow) {
      var one = A.toEffects({ headers: table.headers, rows: [newRow], widthErrors: [] }, det, eo);
      if (!one.studies.length) return null;
      var st = base.studies.slice(), q = one.studies[0]; st[pos[row]] = { label: base.studies[pos[row]].label, yi: q.yi, vi: q.vi, row: row, zero: q.zero, group: null };
      try { var an = A.analyse({ type: base.type, measure: base.measure, scale: base.scale, studies: st, dropped: [] }, ao); an._study = q; return isFinite(an.mu) && isFinite(an.lo) && isFinite(an.hi) ? an : null; } catch (e) { return null; }
    }
    // How well a value of one study's effect fits the other studies: standardised distance from their pooled mean,
    // over the study's own variance, the between-study variance and the error of that mean.
    var rest = {};
    function dist2(row, yi, vi) {
      var i = pos[row], o = rest[row];
      if (o === undefined) {
        try { o = A.analyse({ type: base.type, measure: base.measure, scale: base.scale, studies: base.studies.filter(function (_, j) { return j !== i; }), dropped: [] }, { knha: false, method: ao.method }); } catch (e) { o = null; }
        rest[row] = o;
      }
      return o ? (yi - o.mu) * (yi - o.mu) / (vi + o.tau2 + o.se * o.se) : 0;
    }
    function doCell(c) {
      var row = table.rows[c.row - 1], kinds = {}, tried = 0, flips = 0, maxShift = 0, near = null, log = opts.detail ? [] : null, typed = Number(c.typed), s0 = base.studies[pos[c.row]], d0 = dist2(c.row, s0.yi, s0.vi);
      c.cands.forEach(function (cd) {
        var r = row.slice(); r[c.col] = cd.text; var an = refit(c.row, r); if (!an) return;
        tried++; var k = kinds[cd.kind] || (kinds[cd.kind] = [0, 0]); k[0]++;
        var q = an._study, lr = Math.exp((d0 - dist2(c.row, q.yi, q.vi)) / 2);
        if (log) log.push([cd.kind, hasNull && side(an) !== side(an0) ? 1 : 0, lr]);
        var sh = Math.abs(an.mu - an0.mu) / an0.se; if (sh > maxShift) maxShift = sh;
        if (hasNull && side(an) !== side(an0)) {
          flips++; k[1] += lr;
          var dist = Math.abs(Number(cd.text) - typed);
          if (!near || dist < near.dist) near = { dist: dist, text: cd.text, kind: cd.kind, shown: an.shown, lo: an.lo, hi: an.hi, mu: an.mu };
        }
      });
      var ks = Object.keys(kinds), score = ks.length ? ks.reduce(function (a, k) { return a + kinds[k][1] / kinds[k][0]; }, 0) / ks.length : 0;
      return { row: c.row, study: c.study, role: c.role, col: c.col, column: c.column, typed: c.typed, tried: tried, flips: flips, score: score, maxShift: maxShift, example: near, detail: log };
    }
    function armsSwap() {
      var pairs = det.type === "binary" ? [["ev1", "ev0"], ["n1", "n0"]] : det.type === "continuous" ? [["m1", "m0"], ["sd1", "sd0"], ["n1", "n0"]] : null, out = [];
      if (!pairs || !hasNull) return out;
      base.studies.forEach(function (s) {
        var r = table.rows[s.row - 1].slice(); pairs.forEach(function (p) { var t = r[m[p[0]]]; r[m[p[0]]] = r[m[p[1]]]; r[m[p[1]]] = t; });
        var an = refit(s.row, r); if (an && side(an) !== side(an0)) out.push({ row: s.row, study: s.label, shown: an.shown });
      });
      return out;
    }
    function finish(res) {
      res = res.map(function (r, i) { r._i = i; return r; }).sort(function (a, b) { return b.score - a.score || b.maxShift - a.maxShift || a._i - b._i; });
      res.forEach(function (r) { delete r._i; });
      return { base: an0, side: side(an0), hasNull: hasNull, scale: base.scale, cells: res, total: res.length, decisive: res.filter(function (r) { return r.flips > 0; }).length,
        tried: res.reduce(function (a, r) { return a + r.tried; }, 0), flips: res.reduce(function (a, r) { return a + r.flips; }, 0), arms: armsSwap(), skipped: skipped };
    }
    return { cells: cells, step: doCell, finish: finish };
  }
  function run(table, det, opts) { var p = plan(table, det, opts); return p.finish(p.cells.map(p.step)); }
  // Same result in slices of about 30 ms; stops (resolves null) when opts.cancelled() is true.
  function runAsync(table, det, opts) {
    opts = opts || {};
    return new Promise(function (ok, no) {
      var p, res = [], i = 0; try { p = plan(table, det, opts); } catch (e) { no(e); return; }
      (function slice() {
        try {
          if (opts.cancelled && opts.cancelled()) { ok(null); return; }
          var t = Date.now(); while (i < p.cells.length && Date.now() - t < 30) res.push(p.step(p.cells[i++]));
          if (opts.progress) opts.progress(i, p.cells.length);
          if (i < p.cells.length) setTimeout(slice, 0); else ok(p.finish(res));
        } catch (e) { no(e); }
      })();
    });
  }
  // What the result says, in sentences. fmt formats a number for display.
  function summary(r, fmt) {
    var S = [], where = { "-1": "lies wholly below no effect", "0": "includes no effect", "1": "lies wholly above no effect" };
    S.push("Each of the " + r.total + " numbers used was replaced by every value it could have been after one typing slip, and the analysis was run again each time (" + r.tried + " re-runs).");
    if (!r.hasNull) S.push("A pooled proportion has no 'no effect' value, so the list is in order of how far a slip could move the pooled result.");
    else if (r.decisive) S.push("As typed, the confidence interval " + where[r.side] + ". A single slip could change that in " + r.decisive + " of the " + r.total + " numbers. Check " + (r.decisive === 1 ? "that one" : "those " + r.decisive) + " against the papers first, in the order below (first, slips whose correction would bring a study back into line with the others); a slip of these kinds in any one of the other " + (r.total - r.decisive) + " would not change it.");
    else S.push("As typed, the confidence interval " + where[r.side] + ", and no single slip in any of the " + r.total + " numbers changes that. The list below is in order of how far a slip could move the pooled result.");
    if (r.arms.length) S.push("Entering the two arms the wrong way round would also change it in: " + r.arms.map(function (a) { return a.study; }).join(", ") + ".");
    if (r.skipped.length) S.push(r.skipped.length + " number(s) are written in a form this check does not read (for example with an exponent or a % sign) and were not tried.");
    var noPoint = r.cells.filter(function (c) { return /^(m|sd)[10]$|^(est|se|vi|lo|hi|r)$/.test(c.role) && !/\./.test(c.typed) && Number(c.typed) !== 0; }).length;
    if (noPoint) S.push("A decimal point left out altogether (15 for 1.5) was not tried: " + noPoint + " of the measured values are typed without one.");
    S.push("This says which mistakes would matter, not how likely any number is to be wrong. It covers one slip at a time, not a wrong table, a wrong outcome or two errors together.");
    return S;
  }
  var api = { candidates: candidates, plan: plan, run: run, runAsync: runAsync, summary: summary, KIND_TEXT: KIND_TEXT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmEntrySlips = api;
})(typeof window !== "undefined" ? window : globalThis);
