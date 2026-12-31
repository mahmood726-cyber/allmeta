/* shared/vibration-of-effects.js - vibration of effects (VoE) for pairwise meta-analysis.
 *
 * Enumerates every combination of analytic decisions (study inclusion criteria given as
 * study-level tags, effect measure, continuity correction, fixed vs random effects, tau2
 * estimator, CI method), pools each specification with the audited shared/ma-core.js and
 * reports the VoE metrics as the source defines them:
 *   Patel CJ, Burford B, Ioannidis JPA. J Clin Epidemiol 2015;68:1046-1058 (RHR/ROR =
 *     99th / 1st percentile of the ratio estimate, RP = range of -log10 p between the 1st
 *     and 99th percentiles, Janus effect = 1st and 99th percentiles on opposite sides of
 *     the null), with percentiles as in the authors' R code (github.com/chiragjp/voe,
 *     R/post_process.R::summary_vibration: quantile() type 7; RP from the quantiles of p).
 *   Palpacuer C et al. BMC Med 2019;17:174 (VoE in meta-analysis: inclusion/exclusion
 *     criteria and fixed vs random effects as vibration factors).
 *
 * The specifications re-use the same studies: they are NOT independent and must never be
 * pooled as if they were (see spec-collapse / P64). Every metric here is descriptive.
 *
 * Browser: window.AlmVoE (needs window.AlmMaCore loaded first). Node: require().
 */
(function (global) {
  "use strict";

  var MaCore = (typeof module !== "undefined" && module.exports && typeof require === "function")
    ? require("./ma-core.js") : global.AlmMaCore;

  var TAU2_METHODS = ["REML", "PM", "DL", "ML", "SJ", "HE"];
  var CI_METHODS = ["wald", "hksj", "hksj-floor"];
  var MEASURES = ["OR", "RR"];
  var CC_LEVELS = ["0.5", "0.25", "0.1", "drop"];
  var DEFAULT_LIMIT = 20000;
  var LN10 = Math.LN10;

  // ---------- special functions (log-space tails so tiny p-values stay exact) ----------
  // Lanczos (g = 7, n = 9) log-gamma, ~1e-15 relative.
  var LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7];
  function lnGamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
    x -= 1;
    var a = LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // log of the regularised upper incomplete gamma Q(a, x).
  function logGammaQ(a, x) {
    if (x <= 0) return 0;
    var gln = lnGamma(a), i;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (i = 0; i < 1000; i++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
      var P = sum * Math.exp(-x + a * Math.log(x) - gln);
      return Math.log1p(-P);
    }
    var FPMIN = 1e-300, b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
    for (i = 1; i < 1000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; var del2 = d * c; h *= del2;
      if (Math.abs(del2 - 1) < 1e-16) break;
    }
    return -x + a * Math.log(x) - gln + Math.log(h);
  }
  // natural log of the two-sided normal p-value 2 * P(Z > |z|) = erfc(|z| / sqrt 2) = Q(1/2, z^2/2).
  function logPNorm2(z) {
    var x = 0.5 * z * z;
    if (x === 0) return 0;
    return logGammaQ(0.5, x);
  }
  function betacf(a, b, x) {
    var FPMIN = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; var h = d;
    for (var m = 1; m <= 1000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  // log of the regularised incomplete beta I_x(a, b).
  function logBetaI(a, b, x) {
    if (x <= 0) return -Infinity; if (x >= 1) return 0;
    var lbt = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
    if (x < (a + 1) / (a + b + 2)) return lbt + Math.log(betacf(a, b, x) / a);
    return Math.log1p(-Math.exp(lbt) * betacf(b, a, 1 - x) / b);
  }
  // natural log of the two-sided Student-t p-value 2 * P(T_df > |t|) = I_{df/(df+t^2)}(df/2, 1/2).
  function logPT2(t, df) {
    if (t === 0) return 0;
    return logBetaI(df / 2, 0.5, df / (df + t * t));
  }

  // ---------- percentiles: R quantile(type = 7) ----------
  function quantile7(sorted, p) {
    var n = sorted.length;
    if (n === 0) return null;
    if (n === 1) return sorted[0];
    var h = (n - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, n - 1);
    return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
  }
  // log10 of quantile7 of p, given sorted log10 p (exact log-space linear interpolation)
  function log10Quantile7(sortedLog10, p) {
    var n = sortedLog10.length;
    if (n === 0) return null;
    if (n === 1) return sortedLog10[0];
    var h = (n - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, n - 1), w = h - lo, a = sortedLog10[lo], b = sortedLog10[hi];
    if (w === 0 || a === b) return a;
    // log10((1-w) 10^a + w 10^b) with b >= a
    return b + Math.log10(w + (1 - w) * Math.pow(10, a - b));
  }
  function sortNum(a) { return a.slice().sort(function (x, y) { return x - y; }); }

  // ---------- seeded PRNG (xoshiro128**, seeded through splitmix32) ----------
  function makeRng(seed) {
    var s = (seed >>> 0) || 0;
    function sm() { s = (s + 0x9e3779b9) >>> 0; var z = s; z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0; return (z ^ (z >>> 16)) >>> 0; }
    var a = sm(), b = sm(), c = sm(), d = sm();
    function rotl(x, k) { return ((x << k) | (x >>> (32 - k))) >>> 0; }
    function next32() {
      var r = Math.imul(rotl(Math.imul(b, 5) >>> 0, 7), 9) >>> 0, t = (b << 9) >>> 0;
      c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = rotl(d, 11);
      return r;
    }
    return function () { return ((next32() >>> 5) * 67108864 + (next32() >>> 6)) / 9007199254740992; };
  }

  // ---------- parsing ----------
  // CSV-aware: fields in double quotes keep separators and '#', and "" is a literal quote; the quotes are removed
  // (Codex #792: "low" was compared with the quotes on and silently matched nothing).
  function unquoted(line) { var out = "", q = false; for (var i = 0; i < line.length; i++) { var ch = line[i]; if (ch === '"') q = !q; else if (!q) out += ch; } return out; }
  function splitLine(line) {
    var bare = unquoted(line);
    var sep = bare.indexOf("\t") >= 0 ? "\t" : (bare.indexOf(";") >= 0 && bare.indexOf(",") < 0 ? ";" : ",");
    var out = [], cur = "", q = false, wasQ = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"' && cur.trim() === "") { q = true; wasQ = true; cur = ""; }
      else if (ch === sep) { out.push(wasQ ? cur : cur.trim()); cur = ""; wasQ = false; }
      else if (!(wasQ && /\s/.test(ch))) cur += ch;
    }
    if (q) throw new Error("Unclosed double quote in line: " + line);
    out.push(wasQ ? cur : cur.trim());
    return out;
  }
  function stripComment(line) { var q = false; for (var i = 0; i < line.length; i++) { if (line[i] === '"') q = !q; else if (line[i] === "#" && !q) return line.slice(0, i); } return line; }
  function isMissing(s) { return s === "" || s === "NA" || s === "." || s == null; }
  function num(s) { if (isMissing(s)) return NaN; var v = Number(s); return isFinite(v) ? v : NaN; }

  // CSV/TSV with a header. Binary: study,ai,n1i,ci,n2i,<tags>. Generic: study,yi,vi,<tags>
  // (or sei instead of vi). Every other column is a study-level tag (missing: empty or NA).
  function parseTable(text) {
    var lines = String(text || "").split(/\r?\n/).map(function (l) { return stripComment(l).trim(); })
      .filter(function (l) { return l.length > 0; });
    if (lines.length < 2) throw new Error("Need a header line and at least one study.");
    var head = splitLine(lines[0]).map(function (h) { return h.toLowerCase(); });
    var idx = function (n) { return head.indexOf(n); };
    var type;
    if (idx("ai") >= 0 && idx("n1i") >= 0 && idx("ci") >= 0 && idx("n2i") >= 0) type = "binary";
    else if (idx("yi") >= 0 && (idx("vi") >= 0 || idx("sei") >= 0)) type = "generic";
    else throw new Error("Header must contain ai,n1i,ci,n2i (binary) or yi,vi / yi,sei (generic).");
    var core = type === "binary" ? ["study", "ai", "n1i", "ci", "n2i"] : ["study", "yi", "vi", "sei"];
    var origHead = splitLine(lines[0]);
    // The same name twice: a tag column would silently take the last one's values, yi / ai the first one's.
    for (var h1 = 0; h1 < head.length; h1++) for (var h0 = 0; h0 < h1; h0++) {
      var bothCore = core.indexOf(head[h1]) >= 0 && head[h1] === head[h0];
      if (bothCore || origHead[h1] === origHead[h0]) throw new Error("The header has the column \"" + origHead[h1] + "\" more than once; give every column its own name.");
    }
    var tagCols = [];
    head.forEach(function (h, j) { if (core.indexOf(h) < 0) tagCols.push({ j: j, name: origHead[j] }); });
    var rows = [];
    for (var r = 1; r < lines.length; r++) {
      var f = splitLine(lines[r]);
      // A label or decimal comma splits a row into too many fields and would shift every later column.
      if (f.length !== head.length) throw new Error("Line " + (r + 1) + ": " + f.length + " values for " + head.length +
        " columns. Put a label that contains a comma in double quotes, use a point for decimals, and leave an empty value for a missing one.");
      var row = { study: idx("study") >= 0 ? f[idx("study")] : "Study " + r, tags: {} };
      if (type === "binary") {
        row.ai = num(f[idx("ai")]); row.n1i = num(f[idx("n1i")]); row.ci = num(f[idx("ci")]); row.n2i = num(f[idx("n2i")]);
        if (![row.ai, row.n1i, row.ci, row.n2i].every(function (v) { return isFinite(v) && v >= 0 && Math.floor(v) === v; }))
          throw new Error("Line " + (r + 1) + ": counts must be non-negative integers.");
        if (row.ai > row.n1i || row.ci > row.n2i || row.n1i === 0 || row.n2i === 0)
          throw new Error("Line " + (r + 1) + ": events must not exceed a positive arm size.");
      } else {
        row.yi = num(f[idx("yi")]);
        // Both a vi and a sei column: vi was used and sei dropped without a word, so two columns that disagree gave a result from the one that was wrong.
        if (idx("vi") >= 0 && idx("sei") >= 0) {
          var v0 = num(f[idx("vi")]), s0 = num(f[idx("sei")]);
          if (isFinite(v0) && isFinite(s0) && v0 > 0 && s0 > 0 && Math.abs(s0 * s0 - v0) > 1e-3 * Math.max(v0, s0 * s0))
            throw new Error("Line " + (r + 1) + ": vi (" + v0 + ") and sei (" + s0 + ") disagree: sei squared is " + Number((s0 * s0).toPrecision(6)) + ". Give only one of them, or fix the one that is wrong.");
        }
        var se = idx("vi") >= 0 ? NaN : num(f[idx("sei")]);
        row.vi = idx("vi") >= 0 ? num(f[idx("vi")]) : se > 0 ? se * se : NaN;
        if (!isFinite(row.yi) || !(row.vi > 0) || !isFinite(1 / row.vi) || !isFinite(row.vi)) throw new Error("Line " + (r + 1) + ": need a finite yi and a positive vi/sei.");
      }
      tagCols.forEach(function (c) { var s = f[c.j]; row.tags[c.name] = isMissing(s) ? null : s; });
      rows.push(row);
    }
    return { type: type, rows: rows, tagColumns: tagCols.map(function (c) { return c.name; }) };
  }

  // One inclusion factor per line:  column: all | exclude v1,v2 | only v1
  function parseFactors(text) {
    var out = [];
    String(text || "").split(/\r?\n/).forEach(function (line, n) {
      line = line.replace(/#.*$/, "").trim(); if (!line) return;
      var m = line.match(/^([^:]+):(.*)$/);
      if (!m) throw new Error("Factor line " + (n + 1) + ": expected 'column: all | exclude v | only v'.");
      var col = m[1].trim(), levels = [];
      m[2].split("|").forEach(function (part) {
        part = part.trim(); if (!part) return;
        var lm = part.match(/^(all|exclude|only)\b\s*(.*)$/i);
        if (!lm) throw new Error("Factor '" + col + "': level '" + part + "' must start with all, exclude or only.");
        var type = lm[1].toLowerCase(), vals = lm[2] ? lm[2].split(",").map(function (s) { return s.trim(); }).filter(Boolean) : [];
        if (type !== "all" && vals.length === 0) throw new Error("Factor '" + col + "': '" + type + "' needs at least one value.");
        levels.push({ label: type === "all" ? "all" : type + " " + vals.join(","), type: type, values: vals });
      });
      if (levels.length < 1) throw new Error("Factor '" + col + "' has no levels.");
      out.push({ column: col, levels: levels });
    });
    return out;
  }

  // ---------- grid ----------
  function hasZeroCell(r) { return r.ai === 0 || r.ci === 0 || r.ai === r.n1i || r.ci === r.n2i; }

  // Columns of the specification table that are not inclusion factors; a data column with one of these names, or used
  // by two inclusion factors, gets a name of its own, so its labels are not overwritten.
  var RESERVED = ["measure", "correction", "analysis", "model", "tau2", "ci"];

  function buildGrid(data, cfg) {
    cfg = cfg || {};
    // an explicitly empty selection is refused, never replaced by a default the user did not choose
    var EMPTY = { measures: "effect measure", cc: "continuity correction", tau2: "tau2 estimator", ci: "CI method" };
    var needRE = !Array.isArray(cfg.models) || cfg.models.indexOf("RE") >= 0;
    var need = { measures: data.type === "binary", cc: data.type === "binary" && data.rows.some(hasZeroCell), tau2: needRE, ci: needRE };
    Object.keys(EMPTY).forEach(function (key) {
      if (need[key] && Array.isArray(cfg[key]) && cfg[key].length === 0) throw new Error("Choose at least one " + EMPTY[key] + ".");
    });
    var factors = [], notes = [];
    (cfg.inclusion || []).forEach(function (f) {
      if (data.tagColumns.indexOf(f.column) < 0) throw new Error("Inclusion factor '" + f.column + "' is not a column of the data.");
      // a mistyped value matches no study: 'exclude' would then repeat the 'all' analyses under another name, so say so
      var present = [];
      data.rows.forEach(function (r) { var v = r.tags[f.column]; if (v !== null && present.indexOf(v) < 0) present.push(v); });
      f.levels.forEach(function (l) { l.values.forEach(function (v) {
        if (present.indexOf(v) < 0) notes.push("Check inclusion factor '" + f.column + "': no study has the value '" + v + "' (upper and lower case count), so '" + l.label + "' " +
          (l.type === "exclude" ? "does not exclude it and may repeat other analyses" : "keeps no study for it") + ". Values: " + present.join(", ") + ".");
      }); });
      var name = f.column, taken = function (s) { return RESERVED.indexOf(s) >= 0 || factors.some(function (g) { return g.name === s; }); };
      if (taken(name)) { name = "inclusion: " + f.column; for (var dup = 2; taken(name); dup++) name = "inclusion: " + f.column + " (" + dup + ")"; }
      factors.push({ name: name, column: f.column, kind: "inclusion", levels: f.levels.map(function (l) { return { label: l.label, type: l.type, values: l.values }; }) });
    });
    if (data.type === "binary") {
      var ms = (cfg.measures && cfg.measures.length ? cfg.measures : ["OR"]);
      ms.forEach(function (m) { if (MEASURES.indexOf(m) < 0) throw new Error("Unknown effect measure " + m); });
      factors.push({ name: "measure", kind: "measure", levels: ms.map(function (m) { return { label: m }; }) });
      var anyZero = data.rows.some(hasZeroCell);
      var ccs = (cfg.cc && cfg.cc.length ? cfg.cc : ["0.5"]);
      ccs.forEach(function (c) { if (CC_LEVELS.indexOf(String(c)) < 0) throw new Error("Unknown continuity correction " + c); });
      if (anyZero) factors.push({ name: "correction", kind: "cc", levels: ccs.map(function (c) { return { label: String(c) }; }) });
      else if (ccs.length > 1) notes.push("No study has a zero cell, so the continuity-correction factor was removed (its levels would give identical analyses).");
    }
    // an explicit empty selection is refused below, never replaced by the defaults (Codex #792)
    var models = Array.isArray(cfg.models) ? cfg.models : ["FE", "RE"];
    var taus = cfg.tau2 && cfg.tau2.length ? cfg.tau2 : ["REML"];
    var cis = cfg.ci && cfg.ci.length ? cfg.ci : ["wald"];
    taus.forEach(function (t) { if (TAU2_METHODS.indexOf(t) < 0) throw new Error("Unknown tau2 estimator " + t); });
    cis.forEach(function (c) { if (CI_METHODS.indexOf(c) < 0) throw new Error("Unknown CI method " + c); });
    var an = [];
    if (models.indexOf("FE") >= 0) an.push({ label: "FE", model: "FE", tau2: null, ci: "wald" });
    if (models.indexOf("RE") >= 0) taus.forEach(function (t) { cis.forEach(function (c) { an.push({ label: "RE/" + t + "/" + c, model: "RE", tau2: t, ci: c }); }); });
    if (an.length === 0) throw new Error("Choose at least one model (FE and/or RE).");
    factors.push({ name: "analysis", kind: "analysis", levels: an });
    var size = factors.reduce(function (p, f) { return p * f.levels.length; }, 1);
    return { factors: factors, size: size, notes: notes, type: data.type };
  }

  function decode(grid, index) {
    var out = [], rem = index;
    for (var j = grid.factors.length - 1; j >= 0; j--) {
      var n = grid.factors[j].levels.length; out[j] = rem % n; rem = Math.floor(rem / n);
    }
    return out;
  }

  // ---------- one specification ----------
  function includeRow(row, factor, level) {
    if (level.type === "all") return true;
    var v = row.tags[factor.column];
    if (level.type === "exclude") return v === null || level.values.indexOf(v) < 0; // missing tag: kept
    return v !== null && level.values.indexOf(v) >= 0;                              // only: missing dropped
  }

  function effectSizes(rows, measure, cc) {
    var yi = [], vi = [], used = [];
    rows.forEach(function (r) {
      var a = r.ai, b = r.n1i - r.ai, c = r.ci, d = r.n2i - r.ci;
      if (hasZeroCell(r)) {
        if (cc === "drop") return;
        var add = Number(cc); a += add; b += add; c += add; d += add;
      }
      if (measure === "OR") { yi.push(Math.log((a * d) / (b * c))); vi.push(1 / a + 1 / b + 1 / c + 1 / d); }
      else { yi.push(Math.log((a / (a + b)) / (c / (c + d)))); vi.push(1 / a - 1 / (a + b) + 1 / c - 1 / (c + d)); }
      used.push(r.study);
    });
    return { yi: yi, vi: vi, studies: used };
  }

  function fitSpec(data, grid, levelIdx, cfg) {
    var rows = data.rows, spec = {}, i;
    for (i = 0; i < grid.factors.length; i++) {
      var f = grid.factors[i], l = f.levels[levelIdx[i]];
      spec[f.name] = l.label;
      if (f.kind === "inclusion") rows = rows.filter(function (r) { return includeRow(r, f, l); });
    }
    var an = grid.factors[grid.factors.length - 1].levels[levelIdx[grid.factors.length - 1]];
    var es;
    if (data.type === "binary") es = effectSizes(rows, spec.measure, spec.correction != null ? spec.correction : "0.5");
    else es = { yi: rows.map(function (r) { return r.yi; }), vi: rows.map(function (r) { return r.vi; }), studies: rows.map(function (r) { return r.study; }) };
    var res = { levels: levelIdx.slice(), spec: spec, k: es.yi.length, model: an.model, tau2Method: an.tau2, ciMethod: an.ci,
      yi: es.yi, vi: es.vi, studies: es.studies };
    var kMin = Math.max(2, cfg.kMin || 2);
    if (res.k < kMin) { res.status = "refused"; res.reason = "k = " + res.k + " < " + kMin + " studies"; return res; }
    var fit;
    try {
      fit = an.model === "FE" ? MaCore.pool(es.yi, es.vi, { method: "FE" })
        : MaCore.pool(es.yi, es.vi, { method: an.tau2, knha: an.ci !== "wald", knhaFloor: an.ci === "hksj-floor" });
    } catch (e) { res.status = "refused"; res.reason = "pooling failed: " + e.message; return res; }
    if (!isFinite(fit.mu) || !isFinite(fit.se) || !(fit.se > 0)) { res.status = "refused"; res.reason = "non-finite pooled estimate"; return res; }
    // HKSJ without the floor: estimates identical up to rounding have residual variance 0, so the SE is 0, not the
    // ~1e-17 rounding leaves (which gave p ~1e-32, Codex #792); refused as the zero SE is.
    if (an.model === "RE" && an.ci === "hksj") {
      var lo = Math.min.apply(null, es.yi), hi = Math.max.apply(null, es.yi);
      if (hi - lo <= 64 * 2.220446049250313e-16 * Math.max(Math.abs(lo), Math.abs(hi))) { res.status = "refused"; res.reason = "non-finite pooled estimate"; return res; }
    }
    var stat = fit.mu / fit.se, lnp;
    if (an.model === "RE" && an.ci !== "wald") { res.df = res.k - 1; lnp = logPT2(stat, res.k - 1); }
    else lnp = logPNorm2(stat);
    res.status = "fit";
    res.estimate = fit.mu; res.se = fit.se; res.ciLo = fit.ciLo; res.ciHi = fit.ciHi; res.tau2 = fit.tau2;
    res.stat = stat; res.p = Math.exp(lnp); res.mlog10p = -lnp / LN10;
    res.dlWarn = an.tau2 === "DL" && res.k < 10;
    return res;
  }

  // ---------- summaries ----------
  function summarise(fits, scale, alpha) {
    var n = fits.length;
    if (n === 0) return null;
    var est = sortNum(fits.map(function (f) { return f.estimate; }));
    var ps = sortNum(fits.map(function (f) { return f.p; }));
    var ml = sortNum(fits.map(function (f) { return f.mlog10p; }));
    var lp = sortNum(fits.map(function (f) { return -f.mlog10p; }));   // log10 p, ascending
    var P1 = quantile7(est, 0.01), P50 = quantile7(est, 0.5), P99 = quantile7(est, 0.99);
    var p01 = quantile7(ps, 0.01), p50 = quantile7(ps, 0.5), p99 = quantile7(ps, 0.99);
    var nSig = 0, nBelow = 0, nAbove = 0, nAt = 0, nSigBelow = 0, nSigAbove = 0;
    fits.forEach(function (f) {
      var s = f.p < alpha;
      if (s) nSig++;
      if (f.estimate < 0) { nBelow++; if (s) nSigBelow++; } else if (f.estimate > 0) { nAbove++; if (s) nSigAbove++; } else nAt++;
    });
    var ratio = scale === "ratio";
    return {
      n: n, P1: P1, P50: P50, P99: P99,
      P1bt: ratio ? Math.exp(P1) : P1, P50bt: ratio ? Math.exp(P50) : P50, P99bt: ratio ? Math.exp(P99) : P99,
      ROR: ratio ? Math.exp(P99 - P1) : null, range: P99 - P1,
      p01: p01, p50: p50, p99: p99,
      // p-percentiles interpolated as in the authors' code, but evaluated in log space so p-values that underflow
      // to 0 still give a finite RP (Codex #792: two identical tiny p-values gave NaN instead of 0)
      RP: log10Quantile7(lp, 0.99) - log10Quantile7(lp, 0.01),
      RP_text: quantile7(ml, 0.99) - quantile7(ml, 0.01),
      mlog10p_P1: quantile7(ml, 0.01), mlog10p_P50: quantile7(ml, 0.5), mlog10p_P99: quantile7(ml, 0.99),
      janus: P1 < 0 && P99 > 0,
      shareSig: nSig / n, shareBelow: nBelow / n, shareAbove: nAbove / n, shareAt: nAt / n,
      shareSigBelow: nSigBelow / n, shareSigAbove: nSigAbove / n,
    };
  }

  // One sentence on direction, from the shares themselves: with few specifications the 1st and 99th percentiles are
  // interpolated and can agree in sign although a specification points the other way.
  function directionText(S, nul) {
    var pc = function (x) { return (100 * x).toFixed(1) + "%"; };
    if (S.janus) return "The direction itself depends on the choices (a Janus effect): some analyses point below " + nul + ", others above.";
    if (S.shareBelow > 0 && S.shareAbove > 0) return pc(S.shareBelow) + " of them point below " + nul + " and " + pc(S.shareAbove) + " above it, but the 1st and 99th percentiles are on the same side (no Janus effect).";
    if (S.shareAt > 0) return "None of them point in opposite directions.";
    return "All of them point " + (S.shareBelow > 0 ? "below " : "above ") + nul + ".";
  }

  function factorContributions(grid, specs, scale, alpha) {
    var out = [];
    function add(name, note, levelOf, labels) {
      var rows = labels.map(function (lab) {
        var sub = specs.filter(function (s) { return levelOf(s) === lab; });
        var fits = sub.filter(function (s) { return s.status === "fit"; });
        var est = sortNum(fits.map(function (f) { return f.estimate; }));
        var med = quantile7(est, 0.5);
        return {
          level: lab, n: sub.length, nFit: fits.length,
          median: med, P1: quantile7(est, 0.01), P99: quantile7(est, 0.99),
          medianBt: med == null ? null : (scale === "ratio" ? Math.exp(med) : med),
          shareSig: fits.length ? fits.filter(function (f) { return f.p < alpha; }).length / fits.length : null,
          shareBelow: fits.length ? fits.filter(function (f) { return f.estimate < 0; }).length / fits.length : null,
        };
      });
      var meds = rows.map(function (r) { return r.median; }).filter(function (v) { return v != null; });
      var spread = meds.length ? Math.max.apply(null, meds) - Math.min.apply(null, meds) : null;
      out.push({ factor: name, note: note, levels: rows, spread: spread,
        spreadRatio: spread == null || scale !== "ratio" ? null : Math.exp(spread) });
    }
    grid.factors.forEach(function (f) {
      if (f.kind === "analysis") return;
      add(f.name, null, function (s) { return s.spec[f.name]; }, f.levels.map(function (l) { return l.label; }));
    });
    var an = grid.factors[grid.factors.length - 1].levels;
    var models = []; an.forEach(function (l) { if (models.indexOf(l.model) < 0) models.push(l.model); });
    if (models.length > 1) add("model", null, function (s) { return s.model; }, models);
    var taus = [], cis = [];
    an.forEach(function (l) { if (l.model === "RE") { if (taus.indexOf(l.tau2) < 0) taus.push(l.tau2); if (cis.indexOf(l.ci) < 0) cis.push(l.ci); } });
    if (taus.length > 1) add("tau2", "random-effects specifications only", function (s) { return s.model === "RE" ? s.tau2Method : null; }, taus);
    if (cis.length > 1) add("ci", "random-effects specifications only", function (s) { return s.model === "RE" ? s.ciMethod : null; }, cis);
    return out;
  }

  // ---------- run ----------
  // cfg: { scale: 'ratio'|'difference' (generic data; binary is always ratio), inclusion, measures, cc,
  //        models, tau2, ci, kMin (>=2), alpha (0.05), limit (20000), sample: { n, seed } }
  function run(data, cfg) {
    cfg = cfg || {};
    var scale = data.type === "binary" ? "ratio" : (cfg.scale === "difference" ? "difference" : "ratio");
    var alpha = cfg.alpha != null ? cfg.alpha : 0.05;
    if (!(alpha > 0 && alpha < 1)) throw new Error("alpha must be between 0 and 1.");
    var limit = cfg.limit != null ? cfg.limit : DEFAULT_LIMIT;
    var grid = buildGrid(data, cfg);
    var indices = [], sampled = null;
    if (grid.size > limit) {
      if (!cfg.sample || !(cfg.sample.n > 0)) {
        return { ok: false, reason: "The grid has " + grid.size + " specifications, above the enumeration limit of " + limit +
          ". Reduce the factors, raise the limit, or choose sampling with a stated seed.", grid: grid };
      }
      if (grid.size > 9007199254740991) return { ok: false, reason: "Grid too large to index exactly.", grid: grid };
      var nS = Math.min(Math.floor(cfg.sample.n), grid.size), seed = (cfg.sample.seed != null ? cfg.sample.seed : 20151) >>> 0;
      var rng = makeRng(seed), seen = new Set();
      while (seen.size < nS) seen.add(Math.floor(rng() * grid.size));
      indices = Array.from(seen).sort(function (a, b) { return a - b; });
      sampled = { n: nS, seed: seed, of: grid.size };
    } else {
      for (var i = 0; i < grid.size; i++) indices.push(i);
    }
    var specs = indices.map(function (ix) { var s = fitSpec(data, grid, decode(grid, ix), cfg); s.index = ix; return s; });
    var fits = specs.filter(function (s) { return s.status === "fit"; });
    var refused = specs.filter(function (s) { return s.status !== "fit"; });
    var reasons = {};
    refused.forEach(function (s) { reasons[s.reason] = (reasons[s.reason] || 0) + 1; });
    var summary = summarise(fits, scale, alpha);
    var out = {
      ok: summary !== null, scale: scale, alpha: alpha, grid: grid, sampled: sampled, specs: specs,
      nSpecs: specs.length, nFit: fits.length, nRefused: refused.length, refusalReasons: reasons,
      nDLsmallK: fits.filter(function (f) { return f.dlWarn; }).length,
      summary: summary, contributions: summary ? factorContributions(grid, specs, scale, alpha) : [],
      notes: grid.notes.slice(),
    };
    if (!summary) out.reason = "No specification could be fitted (" + Object.keys(reasons).join("; ") + ").";
    if (summary && fits.length < 100) out.notes.push("Only " + fits.length + " fitted specifications: the 1st and 99th percentiles are interpolated between the extreme estimates.");
    return out;
  }

  var api = {
    parseTable: parseTable, parseFactors: parseFactors, buildGrid: buildGrid, decode: decode, run: run, directionText: directionText,
    quantile7: quantile7, logPNorm2: logPNorm2, logPT2: logPT2, lnGamma: lnGamma, makeRng: makeRng,
    TAU2_METHODS: TAU2_METHODS, CI_METHODS: CI_METHODS, MEASURES: MEASURES, CC_LEVELS: CC_LEVELS, DEFAULT_LIMIT: DEFAULT_LIMIT,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmVoE = api;
})(typeof window !== "undefined" ? window : globalThis);
