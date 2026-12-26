/* rct-regex-extract.js — browser-native, offline effect-estimate extractor.
 *
 * A self-contained JavaScript port of the core pattern FAMILIES from the Python
 * `rct-extractor-v2` engine (src/core/extractor.py), generalized: instead of 180+
 * literal regexes, one robust pattern per measure family captures the shared shape
 *   <measure keyword> ... VALUE ( 95% CI LOW to HIGH )
 * across the JAMA / NEJM / Lancet reporting styles (incl. Lancet middle-dot decimals).
 *
 * Why this exists: allmeta's rct-extractor front-end POSTs to the rct-extractor-v2
 * FastAPI server for extraction and falls back to *demo* data when that server is
 * offline. This module lets the browser do REAL extraction with no backend, so the
 * PDF/text extractor works fully offline (GitHub Pages, file://).
 *
 * Anti-fabrication guards (RapidMeta Paper Studio integrity pattern + v2 spirit):
 *   - ratio measures must be > 0; degenerate/inverted CIs (low >= high) are rejected;
 *   - the point estimate must lie within [low, high] (else the match is spurious);
 *   - 4-digit years (1900-2099) are never taken as an estimate;
 *   - the number↔CI gap may not leap over another number (no cross-clause capture).
 * Nothing is emitted at "confidently wrong" — a failed guard drops the candidate.
 *
 * API:  RctRegexExtract.extract(text) -> [{
 *          effect_type, point_estimate, ci:{lower,upper}, ci_level, p_value, p_text,
 *          standard_error:null, confidence, automation_tier:"browser-regex",
 *          source_text }]
 */
(function (global) {
  "use strict";

  // A number: integer or decimal, accepting the Lancet middle dot (·) as a decimal point.
  var N = "(\\d+(?:[.\\u00B7]\\d+)?)";
  function num(s) { return s == null ? null : parseFloat(String(s).replace(/·/g, ".")); }

  // Measure families, most-specific first (SMD before MD, IRR before RR/rate ratio).
  // `kw` matches the spelled-out name OR a bracketed/standalone abbreviation.
  var MEASURES = [
    { type: "SMD", ratio: false, kw: "standardi[sz]ed\\s+mean\\s+difference|\\bSMD\\b" },
    { type: "MD",  ratio: false, kw: "mean\\s+difference|weighted\\s+mean\\s+difference|\\bMD\\b|\\bWMD\\b" },
    { type: "IRR", ratio: true,  kw: "incidence\\s+rate\\s+ratio|\\bIRR\\b" },
    { type: "HR",  ratio: true,  kw: "hazard\\s+ratio|\\baHR\\b|\\bHR\\b" },
    { type: "OR",  ratio: true,  kw: "odds\\s+ratio|\\baOR\\b|\\bOR\\b" },
    { type: "RR",  ratio: true,  kw: "risk\\s+ratio|relative\\s+risk|rate\\s+ratio|\\bRR\\b|\\baRR\\b" },
    { type: "RD",  ratio: false, kw: "risk\\s+difference|absolute\\s+risk\\s+(?:reduction|difference)|\\bARR\\b|\\bRD\\b" }
  ];

  // After the keyword: an optional connector + VALUE, then within a short window a
  // "95% CI" (or "confidence interval") and LOW (to|-|–) HIGH. The gap classes are
  // digit-free so a capture cannot leap over an intervening number (leap-over guard).
  function buildRe(kw) {
    return new RegExp(
      "(?:" + kw + ")" +                    // measure keyword (grouped so alternation binds)
      "[^\\d\\n.]{0,40}?" +                  // connector (was / , / ; / : / ( / =), no digit, no sentence end
      N +                                    // (1) point estimate
      "[^\\d\\n]{0,30}?" +                   // up to the CI label, no intervening number
      "(9[05]|99)\\s*%?\\s*(?:CI|confidence\\s+interval)" + // (2) CI level
      "[^\\d\\n]{0,12}?" +                   // "[CI]," / ", " / " " etc.
      N +                                    // (3) lower
      "\\s*(?:to|[-\\u2013\\u2014]|,)\\s*" +
      N,                                     // (4) upper
      "gi"
    );
  }
  var COMPILED = MEASURES.map(function (m) { return { m: m, re: buildRe(m.kw) }; });

  // p-value of a match: "P<0.001", "P = .02" (JAMA omits the leading zero), "p=0\u00B703", "P-value = 0.004",
  // "P = 3.2 \u00D7 10\u22128", "P=3.2e-8", "P<10^-8".
  var P_RE = /\bp(?:[\s-]*value)?\s*([<>=\u2264\u2265])\s*(\d+(?:[.\u00B7]\d+)?|[.\u00B7]\d+)(?:\s*[x\u00D7*]\s*10\s*\^?\s*[-\u2212\u2013]\s*(\d+)|e[-\u2212](\d+))?/i;
  var P_POWER = /^10\s*\^?\s*[-\u2212\u2013]\s*(\d+)/;
  // The P value of one estimate stands after its interval and before the next result: stop at the
  // next interval, the next named measure, the next sentence, or the next clause ("; median age was similar (P=0.60)",
  // ", and bleeding ..."), unless what follows is the P value itself ("; two-sided P=.02").
  var P_STOP = /\d\s*%?\s*(?:CI\b|confidence\s+interval)|\b(?:a?[HO]R|a?I?RR|S?MD|WMD|RD|ARR)\b|(?:hazards?|odds|risk|rate)\s+ratio|relative\s+risk|(?:mean|risk)\s+difference|\.\s+(?![Pp](?:[\s-]*value)?\s*[<>=\u2264\u2265])[A-Z]|;(?!\s*(?:[\w-]+\s+){0,2}[Pp]\b)|,\s+(?:and|but|whereas|while)\b(?!\s+(?:[\w-]+\s+){0,2}[Pp]\b)/;

  // { value, text }: text keeps the operator, because "P>0.05" and "P<0.001" are not P = 0.05 and
  // P = 0.001. value is null for a lower bound (P>0.05), which is no value at all.
  function pValueAfter(text, end) {
    var window = text.slice(end, end + 160), stop = P_STOP.exec(window);
    if (stop) window = window.slice(0, stop.index);
    var m = P_RE.exec(window);
    if (!m) return { value: null, text: null };
    var v = num(m[2]), exp = m[3] || m[4], pow = P_POWER.exec(window.slice(m.index + m[0].length - m[2].length));
    if (exp) v = Number(v + "e-" + exp);
    else if (v === 10 && pow) v = Number("1e-" + pow[1]);
    if (!(v <= 1)) return { value: null, text: null }; // not a probability
    return { value: m[1] === ">" || m[1] === "\u2265" ? null : v, text: (m[1] === "=" ? "" : m[1]) + v };
  }

  function inYearRange(v) { return v >= 1900 && v <= 2099 && Number.isInteger(v); }

  function extract(text) {
    if (!text || typeof text !== "string") return [];
    var out = [], seen = {};
    COMPILED.forEach(function (c) {
      var re = c.re, m;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        var est = num(m[1]), level = parseInt(m[2], 10) / 100, lo = num(m[3]), hi = num(m[4]);
        if (est == null || lo == null || hi == null) continue;
        // ---- anti-fabrication guards ----
        if (inYearRange(est)) continue;                       // a year is not an estimate
        if (!(lo < hi)) continue;                             // degenerate / inverted CI
        if (c.m.ratio && est <= 0) continue;                  // ratio must be > 0
        // estimate must sit inside its own interval (allow tiny rounding slack)
        var slack = (hi - lo) * 0.05 + 1e-9;
        if (est < lo - slack || est > hi + slack) continue;
        var start = m.index, p = pValueAfter(text, start + m[0].length), snippet = text.slice(start, Math.min(text.length, start + 160)).replace(/\s+/g, " ").trim();
        // dedupe identical (type, estimate, lo, hi)
        var key = c.m.type + "|" + est + "|" + lo + "|" + hi;
        if (seen[key]) continue; seen[key] = 1;
        // confidence: a fully-spelled measure name + a well-formed CI scores higher
        var named = /[a-z]{4}/i.test(m[0].slice(0, 12));
        out.push({
          effect_type: c.m.type,
          point_estimate: est,
          ci: { lower: lo, upper: hi },
          ci_level: level,
          p_value: p.value,
          p_text: p.text,
          standard_error: null,
          confidence: named ? 0.9 : 0.75,
          automation_tier: "browser-regex",
          source_text: snippet
        });
      }
    });
    // If the same span produced several measures (e.g. both "RR" and a stray "OR"
    // abbreviation), prefer the highest-confidence per (estimate, lo, hi) triple.
    return dedupeByValue(out);
  }

  function dedupeByValue(rows) {
    var best = {};
    rows.forEach(function (r) {
      var k = r.point_estimate + "|" + r.ci.lower + "|" + r.ci.upper;
      if (!best[k] || r.confidence > best[k].confidence) best[k] = r;
    });
    return Object.keys(best).map(function (k) { return best[k]; });
  }

  var api = { extract: extract };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RctRegexExtract = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
