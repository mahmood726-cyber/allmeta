/* evalue/evalue-bias.js -- additional E-value panels of the E-value page (batch 1).
 *
 * Panels: sel (selection-bias E-values), rdopt (risk difference with alpha and grid),
 * rr22 (risk ratio from a 2x2 table), biasplot (bias-factor curve). Written from the frozen
 * pre-registration addendum (PREREG_ADDENDUM.md, sha256 cbf3d46a...; contract.json,
 * sha256 223ce538...) and the papers below; the EValue package source was not opened.
 * Independent of shared/evalue.js: nothing here calls it and the old form is not touched.
 *
 * Papers: Smith LH, VanderWeele TJ (2019) Epidemiology 30:509-516, 10.1097/EDE.0000000000001032;
 * Ding P, VanderWeele TJ (2016) Epidemiology 27:368-377; VanderWeele TJ, Ding P (2017)
 * Ann Intern Med 167:268-274; Wichura MJ (1988) Appl Stat 37:477-484 (AS 241).
 *
 * API (Node and browser): compute(panel, inputs) -> { results, notes }, or throws RangeError.
 * Text inputs are the raw field text (blank = absent); flags are booleans.
 */
(function (global) {
  "use strict";

  var MAX_STEPS = 5e7;
  var CURVE_POINTS = 200;
  function refuse(msg) { throw new RangeError(msg); }

  // ---- number grammar: plain decimal or exponent text, finite; blank = absent (null) ----
  var NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  function parse(raw, label) {
    var t = raw == null ? "" : String(raw).trim();
    if (t === "") return null;
    var v = NUMBER.test(t) ? Number(t) : NaN;
    if (!isFinite(v)) refuse(label + " must be a finite number in plain decimal or exponent form, without separators.");
    if (v === 0 && /[1-9]/.test(t.split(/e/i)[0])) refuse(label + " is too close to 0 to be represented.");
    return v;
  }
  // The typed decimal as an exact fraction [numerator, denominator] (blank = 0). Only for text parse() accepted.
  function fraction(raw) {
    var t = raw == null ? "" : String(raw).trim(), m = /^([+-]?)(\d*)\.?(\d*)(?:[eE]([+-]?\d+))?$/.exec(t);
    var digits = BigInt((m[2] + m[3]) || "0"), e = Number(m[4] || 0) - m[3].length, ten = BigInt(10);
    if (digits === BigInt(0)) return [digits, BigInt(1)];
    if (m[1] === "-") digits = -digits;
    return e < 0 ? [digits, ten ** BigInt(-e)] : [digits * ten ** BigInt(e), BigInt(1)];
  }
  function need(raw, label) {
    var v = parse(raw, label);
    if (v === null) refuse(label + " is required.");
    return v;
  }

  // ---- formulas ----
  function g(w) { return w + Math.sqrt(w * (w - 1)); }

  // Standard normal quantile, AS 241 (PPND16).
  function qnorm(p) {
    var q = p - 0.5, r, v;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r
        + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r
        + 3.387132872796366608)
        / (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r
        + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    r = q < 0 ? p : 1 - p;
    if (r === 0) return q < 0 ? -Infinity : Infinity;
    r = Math.sqrt(-Math.log(r));
    if (r <= 5) {
      r -= 1.6;
      v = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r
        + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r
        + 1.42343711074968357734)
        / (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r
        + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      v = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r
        + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r
        + 6.6579046435011037772)
        / (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r
        + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -v : v;
  }

  function mapRR(measure, x, rare) {
    if (measure === "RR" || rare) return x;
    if (measure === "OR") return Math.sqrt(x);
    return (1 - Math.pow(0.5, Math.sqrt(x))) / (1 - Math.pow(0.5, Math.sqrt(1 / x)));
  }

  // ---- shared input rules ----
  var CELLS = [["n11", "Exposed, event"], ["n10", "Exposed, no event"], ["n01", "Unexposed, event"], ["n00", "Unexposed, no event"]];
  function cells(inp) {
    var c = {};
    CELLS.forEach(function (d) {
      var v = need(inp[d[0]], d[1]);
      if (!(v >= 0 && Math.floor(v) === v)) refuse("cell counts must be whole numbers of 0 or more.");
      if (!Number.isSafeInteger(v)) refuse("cell counts must not exceed " + Number.MAX_SAFE_INTEGER + ", the largest count held exactly.");
      c[d[0]] = v;
    });
    c.N1 = c.n11 + c.n10; c.N0 = c.n01 + c.n00;
    if (!(c.N1 > 0 && c.N0 > 0)) refuse("both exposure groups need at least one participant.");
    return c;
  }
  function alphaOf(raw) {
    var a = parse(raw, "Alpha");
    if (a === null) a = 0.05;
    if (!(a > 0 && a < 1)) refuse("alpha must lie between 0 and 1 (exclusive).");
    return a;
  }
  // Refuse whenever a displayed quantity is non-finite (null = dash, allowed).
  function finite(results, keys) {
    keys.forEach(function (k) {
      if (results[k] !== null && !isFinite(results[k])) refuse("a derived quantity (" + k + ") is non-finite or out of numerical range.");
    });
    return results;
  }

  // ---- panels ----
  function rr22(inp) {
    var c = cells(inp), a = alphaOf(inp.alpha);
    if (c.n11 === 0 || c.n01 === 0) refuse("the risk ratio and its interval need at least one event in each exposure group.");
    var rr = (c.n11 / c.N1) / (c.n01 / c.N0);
    var se = Math.sqrt((1 / c.n11 - 1 / c.N1) + (1 / c.n01 - 1 / c.N0)), z = qnorm(1 - a / 2);
    return { results: finite({ rr: rr, lo: Math.exp(Math.log(rr) - z * se), hi: Math.exp(Math.log(rr) + z * se) }, ["rr", "lo", "hi"]), notes: [] };
  }

  // a / b for positive integers of any size (about 17 significant digits; a < b).
  function ratio(a, b) {
    var k = Math.max(0, b.toString().length - a.toString().length + 17);
    return Number(a * BigInt(10) ** BigInt(k) / b) / Math.pow(10, Math.min(k, 300)) / Math.pow(10, Math.max(k - 300, 0));
  }

  // Number of grid intervals of R's documented seq(1, to, by): floor((to - 1)/by + 1e-10).
  function rdopt(inp) {
    var c = cells(inp), tv = parse(inp["true"], "True value"), a = alphaOf(inp.alpha), grid = parse(inp.grid, "Grid step"), notes = [];
    if (tv === null) tv = 0;
    if (grid === null) grid = 1e-4;
    if (!(tv > -1 && tv < 1)) refuse("a risk-difference true value must lie between -1 and 1 (exclusive).");
    if (!(grid > 0)) refuse("the grid step must be greater than 0.");
    var p1 = c.n11 / c.N1, p0 = c.n01 / c.N0, n = c.N1 + c.N0, f = c.N1 / n, rd = p1 - p0;
    // RD and the typed true value are compared exactly: RD = a / b, true = tr[0] / tr[1].
    var n11 = BigInt(c.n11), n01 = BigInt(c.n01), M1 = n11 + BigInt(c.n10), M0 = n01 + BigInt(c.n00), tr = fraction(inp["true"]);
    var a0 = n11 * M0 - n01 * M1, b0 = M1 * M0, over = a0 * tr[1] - tr[0] * b0;
    if (a0 < 0) refuse("RD < 0: relabel the exposure so that the risk difference is positive.");
    if (p0 === 0) refuse("the bias factor is undefined when the unexposed risk is 0.");
    if (!(over > 0)) refuse("the true value must be below the risk difference.");
    var z = qnorm(1 - a / 2), v1 = p1 * (1 - p1) / c.N1, v0 = p0 * (1 - p0) / c.N0;
    var half = z * Math.sqrt(v1 + v0), lo = rd - half, hi = rd + half;
    // (p1 - p0 B)(f + (1-f)/B) = true, solved for t = B - 1:
    // p0 f t^2 + h t - (rd - true) = 0, h = p0 (1 + f) + true - p1 f.
    var gap = rd - tv;
    if (!(gap > 0)) gap = ratio(over, b0 * tr[1]);   // a difference below double rounding
    var h = p0 * (1 + f) + tv - p1 * f, root = Math.sqrt(h * h + 4 * p0 * f * gap);
    var t = h > 0 ? 2 * gap / (h + root) : (root - h) / (2 * p0 * f);
    var bf = 1 + t, eLower;
    var res = { e_point: g(bf), e_lower: 1, rd: rd, rd_lo: lo, rd_hi: hi, bf: bf, alpha: a, grid: grid };
    finite(res, ["e_point", "rd", "rd_lo", "rd_hi", "bf", "alpha", "grid"]);
    var steps = Math.floor((bf - 1) / grid + 1e-10);   // section 5: refused whether or not the search is needed
    if (steps > MAX_STEPS) refuse("the grid would have " + steps + " steps; this page stops at " + MAX_STEPS + ". Use a larger grid step.");
    if (lo > tv) {
      eLower = null;
      for (var i = 0; i <= steps; i++) {
        var B = Math.min(1 + i * grid, bf), q = f + (1 - f) / B, r = p1 - p0 * B, k = 1 - 1 / B;
        var V = (v1 + B * B * v0) * q * q + r * r * k * k * f * (1 - f) / n;
        if (r * q - z * Math.sqrt(V) <= tv) { eLower = g(B); break; }
      }
      res.e_lower = eLower;
      if (eLower === null) notes.push("grid step too coarse: no grid point reaches the true value");
    }
    return { results: finite(res, ["e_lower"]), notes: notes };
  }

  function biasplot(inp) {
    var rr = need(inp.rr, "Risk ratio"), xmax = need(inp.xmax, "Largest x"), x = [], y = [], i;
    if (!(rr > 0)) refuse("the risk ratio must be greater than 0.");
    if (rr === 1) refuse("the curve is undefined for a risk ratio of 1.");
    var w = Math.max(rr, 1 / rr);
    if (!(xmax > w)) refuse("the largest x must be greater than the risk ratio used (" + fmtShort(w) + ").");
    for (i = 1; i <= CURVE_POINTS; i++) {
      var xi = w + (xmax - w) * i / CURVE_POINTS;
      x.push(xi);
      y.push(w + w * (w - 1) / (xi - w));
    }
    if (!x.concat(y).every(isFinite)) refuse("a derived quantity (curve) is non-finite or out of numerical range.");
    return { results: finite({ rr_used: w, e: g(w), x: x, y: y }, ["rr_used", "e"]), notes: [] };
  }

  var P = { uyS: "RR_UY|S=1", auS: "RR_AU|S=1", uy1: "RR_UY|A=1", su1: "RR_SU|A=1", uy0: "RR_UY|A=0", su0: "RR_SU|A=0" };
  function sel(inp) {
    var m = inp.measure, rare = !!inp.rare;
    if (m !== "RR" && m !== "OR" && m !== "HR") refuse("the measure must be a risk, odds or hazard ratio.");
    var est = need(inp.est, "Estimate"), lo = parse(inp.lo, "CI lower"), hi = parse(inp.hi, "CI upper"), tv = parse(inp["true"], "True value");
    if (tv === null) tv = 1;
    if (!(est > 0 && tv > 0 && (lo === null || lo > 0) && (hi === null || hi > 0))) refuse("the estimate, confidence limits and true value must be greater than 0.");
    if ((lo === null) !== (hi === null)) refuse("give both confidence limits or neither.");
    if (lo !== null && lo > hi) refuse("the lower confidence limit must not exceed the upper limit.");
    if (lo !== null && (est < lo || est > hi)) refuse("the confidence interval must contain the estimate.");
    if (inp.risk_inc && inp.risk_dec) refuse("assume either increased or decreased risk in the selected, not both.");
    if (inp.sel_pop && (inp.s_eq_u || inp.risk_inc || inp.risk_dec)) refuse("the selected-population option cannot be combined with another selection assumption.");
    var rr = mapRR(m, est, rare), t = mapRR(m, tv, rare), L = lo === null ? null : mapRR(m, lo, rare), U = hi === null ? null : mapRR(m, hi, rare);
    var risk = !!(inp.risk_inc || inp.risk_dec), summary, params;
    if (inp.sel_pop) { summary = g; params = [P.auS, P.uyS]; }
    else if (inp.s_eq_u && risk) { summary = function (w) { return w; }; params = [inp.risk_inc ? P.uy1 : P.uy0]; }
    else if (inp.s_eq_u) { summary = Math.sqrt; params = [P.uy1, P.uy0]; }
    else if (risk) { summary = g; params = inp.risk_inc ? [P.uy1, P.su1] : [P.uy0, P.su0]; }
    else { summary = function (w) { return g(Math.sqrt(w)); }; params = [P.uy1, P.su1, P.uy0, P.su0]; }
    function e(x) { return summary(Math.max(x / t, t / x)); }
    var ci = null;
    if (L !== null) {
      if (rr > t) ci = L < t ? 1 : e(L);
      else if (rr < t) ci = U > t ? 1 : e(U);
      else ci = 1;
    }
    var notes = [];
    if (rr < t) notes.push("The estimate is below the true value, so the exposure is taken as recoded (Smith and VanderWeele 2019): A=1 in the parameter names is then the group coded unexposed.");
    var res = finite({ rr: rr, rr_lo: L, rr_hi: U, s_point: e(rr), s_ci: ci }, ["rr", "rr_lo", "rr_hi", "s_point", "s_ci"]);
    res.params = params;
    return { results: res, notes: notes };
  }

  var ENGINE = { sel: sel, rdopt: rdopt, rr22: rr22, biasplot: biasplot };
  function compute(panel, inputs) {
    if (!Object.prototype.hasOwnProperty.call(ENGINE, panel)) refuse("unknown panel.");
    return ENGINE[panel](inputs || {});
  }

  // Display rule for results: exactly 4 decimals; exactly 4 significant digits outside [1e-4, 1e6); dash for null.
  function fmt(x) {
    if (x == null || !isFinite(x)) return "—";
    var a = Math.abs(x);
    return x !== 0 && (a < 1e-4 || a >= 1e6) ? x.toExponential(3) : x.toFixed(4);
  }
  // Axis tick labels and refusal text only: the same rule without trailing zeros.
  function fmtShort(x) {
    if (x == null || !isFinite(x)) return "—";
    var a = Math.abs(x);
    if (x !== 0 && (a < 1e-4 || a >= 1e6)) return x.toExponential(3).replace(/\.?0+e/, "e");
    return x.toFixed(4).replace(/\.?0+$/, "");
  }

  var api = { compute: compute, fmt: fmt, qnorm: qnorm, schema: "allmeta-evalue-bias/1" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmEValueBias = api;

  // ---- page: four independent panels; nothing runs at load and the old form is never read or written ----
  if (typeof document === "undefined") return;
  var UI = {
    sel: {
      text: { measure: "sel-measure", est: "sel-est", lo: "sel-lo", hi: "sel-hi", "true": "sel-true" },
      flag: { rare: "sel-rare", sel_pop: "sel-sel-pop", s_eq_u: "sel-s-eq-u", risk_inc: "sel-risk-inc", risk_dec: "sel-risk-dec" },
      rows: [["s_point", "Selection-bias E-value (estimate)"], ["s_ci", "Selection-bias E-value (CI limit nearest the true value)"], ["params", "It refers to"],
        ["rr", "Approx. risk ratio used"], ["rr_lo", "Approx. risk ratio, CI lower"], ["rr_hi", "Approx. risk ratio, CI upper"]]
    },
    rdopt: {
      text: { n11: "rdopt-n11", n10: "rdopt-n10", n01: "rdopt-n01", n00: "rdopt-n00", "true": "rdopt-true", alpha: "rdopt-alpha", grid: "rdopt-grid" }, flag: {},
      rows: [["e_point", "E-value (risk difference)"], ["e_lower", "E-value (lower CI limit)"], ["rd", "Risk difference"], ["rd_lo", "Risk difference, CI lower"],
        ["rd_hi", "Risk difference, CI upper"], ["bf", "Bias factor to reach the true value"], ["alpha", "Alpha"], ["grid", "Grid step"]]
    },
    rr22: {
      text: { n11: "rr22-n11", n10: "rr22-n10", n01: "rr22-n01", n00: "rr22-n00", alpha: "rr22-alpha" }, flag: {},
      rows: [["rr", "Risk ratio"], ["lo", "CI lower"], ["hi", "CI upper"]]
    },
    biasplot: {
      text: { rr: "biasplot-rr", xmax: "biasplot-xmax" }, flag: {},
      rows: [["rr_used", "Risk ratio used (the larger of RR and 1/RR)"], ["e", "E-value (the point where both parameters are equal)"]]
    }
  };
  var last = {};
  function el(id) { return document.getElementById(id); }
  global.__almLastEValueBias = function (panel) {
    return Object.prototype.hasOwnProperty.call(last, panel) && last[panel] ? JSON.parse(JSON.stringify(last[panel].results)) : null;
  };

  function echo(raw) {  // inputs as read: numbers where the text is a number, null where blank (blank alpha: the 0.05 used)
    var out = {};
    Object.keys(raw).forEach(function (k) {
      var v = raw[k], t = typeof v === "string" ? v.trim() : v;
      out[k] = typeof v !== "string" || k === "measure" ? v : t === "" ? (k === "alpha" ? alphaOf("") : null) : Number(t);
    });
    return out;
  }

  function drawCurve(res) {
    var W = 600, H = 360, l = 56, r = 16, top = 16, b = 46, xs = res.x, ys = res.y, w = res.rr_used;
    var xHi = xs[xs.length - 1], yHi = Math.max(xHi, ys[ys.length - 1] * 1.05), iw = W - l - r, ih = H - top - b;
    var X = function (v) { return (v - 1) / (xHi - 1) * iw; }, Y = function (v) { return ih - (v - 1) / (yHi - 1) * ih; };
    var pts = xs.map(function (v, i) { return X(v) + "," + Y(ys[i]); }).join(" ");
    var s = "<line x1='" + l + "' y1='" + (top + ih) + "' x2='" + (W - r) + "' y2='" + (top + ih) + "' stroke='var(--muted)'/>"
      + "<line x1='" + l + "' y1='" + top + "' x2='" + l + "' y2='" + (top + ih) + "' stroke='var(--muted)'/>";
    [0, 0.25, 0.5, 0.75, 1].forEach(function (k) {
      var vx = 1 + k * (xHi - 1), vy = 1 + k * (yHi - 1);
      s += "<text x='" + (l + X(vx)) + "' y='" + (top + ih + 16) + "' text-anchor='middle' font-size='11' fill='var(--muted)'>" + fmtShort(vx) + "</text>"
        + "<text x='" + (l - 6) + "' y='" + (top + Y(vy) + 4) + "' text-anchor='end' font-size='11' fill='var(--muted)'>" + fmtShort(vy) + "</text>";
    });
    s += "<text x='" + (l + iw / 2) + "' y='" + (H - 8) + "' text-anchor='middle' font-size='12' fill='var(--ink)'>RR_EU (exposure–confounder risk ratio)</text>"
      + "<text x='12' y='" + (top + ih / 2) + "' text-anchor='middle' font-size='12' fill='var(--ink)' transform='rotate(-90 12 " + (top + ih / 2) + ")'>RR_UD (confounder–outcome risk ratio)</text>";
    s += "<svg x='" + l + "' y='" + top + "' width='" + iw + "' height='" + ih + "' overflow='hidden'><polyline points='" + pts + "' fill='none' stroke='var(--accent)' stroke-width='2'/>";
    var right = X(res.e) > 0.75 * iw, font = "font-size='12' font-weight='700' fill='var(--warn)'>E = " + fmt(res.e);
    if (res.e <= xHi) {  // near the right edge the label goes below left of the point, where it is not cut off
      s += "<circle cx='" + X(res.e) + "' cy='" + Y(res.e) + "' r='5' fill='var(--warn)'/>"
        + "<text x='" + (X(res.e) + (right ? -8 : 8)) + "' y='" + (Y(res.e) + (right ? 20 : -8)) + "' text-anchor='" + (right ? "end" : "start") + "' " + font + "</text>";
    } else {
      s += "<text x='8' y='" + (ih - 8) + "' " + font + " is beyond the largest x plotted</text>";
    }
    return s + "</svg>";
  }

  function read(panel) {
    var u = UI[panel], raw = {};
    Object.keys(u.text).forEach(function (k) { raw[k] = el(u.text[k]).value; });
    Object.keys(u.flag).forEach(function (k) { raw[k] = !!el(u.flag[k]).checked; });
    return raw;
  }

  var NO_PLOT = "No plot drawn yet", lastRaw = {};
  function status(panel, text) {
    var node = el(panel + "-status");
    if (node.textContent !== text) node.textContent = text;
  }
  // Out of date is marked, not cleared: the accessor and the JSON keep the last accepted result, with its own inputs.
  function edited(panel) {
    if (!last[panel]) return;
    status(panel, JSON.stringify(read(panel)) === lastRaw[panel] ? "" : "Out of date: the inputs have changed since this result was computed. Run the panel again.");
  }

  function runPanel(panel) {
    var u = UI[panel], raw = read(panel), out;
    last[panel] = null;
    status(panel, "");
    el(panel + "-tbody").innerHTML = "";
    el(panel + "-refusal").textContent = "";
    el(panel + "-json").disabled = true;
    if (panel === "biasplot") { el("biasplot-plot").innerHTML = ""; el("biasplot-plot").setAttribute("aria-label", NO_PLOT); }
    try { out = compute(panel, raw); } catch (e) {
      el(panel + "-refusal").textContent = "Analysis refused: " + (e && e.message || e);
      return;
    }
    lastRaw[panel] = JSON.stringify(raw);
    last[panel] = { schema: api.schema, inputs: echo(raw), results: out.results, notes: out.notes };
    el(panel + "-tbody").innerHTML = u.rows.map(function (d) {
      var v = out.results[d[0]];
      return "<tr><td>" + d[1] + "</td><td data-key='" + d[0] + "'>" + (Array.isArray(v) ? v.join(", ") : fmt(v)) + "</td></tr>";
    }).join("") + out.notes.map(function (n) { return "<tr><td colspan='2'>Note: " + n + "</td></tr>"; }).join("");
    if (panel === "biasplot") {
      var r = out.results, xEnd = r.x[r.x.length - 1];
      el("biasplot-plot").innerHTML = drawCurve(r);
      el("biasplot-plot").setAttribute("aria-label", "Curve of the exposure-confounder and confounder-outcome risk ratios that together could explain away a risk ratio of "
        + fmt(r.rr_used) + "; E-value " + fmt(r.e) + (r.e <= xEnd ? ", marked where they are equal" : ", beyond the largest x plotted"));
    }
    el(panel + "-json").disabled = false;
    status(panel, "Result updated.");
  }

  function saveJson(panel) {
    if (!last[panel]) return;
    var url = URL.createObjectURL(new Blob([JSON.stringify(last[panel], null, 2) + "\n"], { type: "application/json" }));
    var a = document.createElement("a");
    a.href = url; a.download = "evalue-" + panel + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  Object.keys(UI).forEach(function (panel) {
    el(panel + "-run").addEventListener("click", function () { runPanel(panel); });
    el(panel + "-json").addEventListener("click", function () { saveJson(panel); });
    [UI[panel].text, UI[panel].flag].forEach(function (ids) {
      Object.keys(ids).forEach(function (k) {
        el(ids[k]).addEventListener("input", function () { edited(panel); });
        el(ids[k]).addEventListener("change", function () { edited(panel); });
      });
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
