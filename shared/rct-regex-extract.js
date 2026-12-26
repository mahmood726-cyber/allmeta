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
 *          effect_type, point_estimate, ci:{lower,upper}, ci_level, p_value,
 *          standard_error:null, confidence, automation_tier:"browser-regex",
 *          source_text }]
 */
(function (global) {
  "use strict";

  // A number: integer or decimal, accepting the Lancet middle dot (·) as a decimal point.
  var N = "(\\d+(?:[.\\u00B7]\\d+)?)";
  function num(s) { return s == null ? null : parseFloat(String(s).replace(/·/g, ".")); }

  // Measure families, most-specific first (SMD before MD, IRR before RR/rate ratio).
  // `name` is the spelled-out name (any case). `abbr` is matched in capitals only: in lower
  // case "or" is the conjunction and "hr" is hours, and a primary outcome such as "hazard ratio
  // for death or hospitalization ... 0.74" used to come out as an ODDS ratio.
  // In a sentence set in capitals "DEATH OR STROKE" is the conjunction too, so OR before another capital word is not read.
  var MEASURES = [
    { type: "SMD", ratio: false, name: "standardi[sz]ed\\s+mean\\s+difference", abbr: "SMD" },
    { type: "MD",  ratio: false, name: "mean\\s+difference|weighted\\s+mean\\s+difference", abbr: "MD|WMD" },
    { type: "IRR", ratio: true,  name: "incidence\\s+rate\\s+ratio", abbr: "IRR|aIRR" },
    { type: "HR",  ratio: true,  name: "hazards?\\s+ratio", abbr: "HR|aHR" },
    { type: "OR",  ratio: true,  name: "odds\\s+ratio", abbr: "OR(?!\\s+(?!FOR|OF|WAS|IS|IN|WITH|AND|TO)[A-Z]{2,})|aOR" },
    { type: "RR",  ratio: true,  name: "risk\\s+ratio|relative\\s+risk|rate\\s+ratio", abbr: "RR|aRR" },
    { type: "RD",  ratio: false, name: "risk\\s+difference|absolute\\s+risk\\s+(?:reduction|difference)", abbr: "ARR|RD" }
  ];

  // After the keyword: an optional connector + VALUE, then within a short window a
  // "95% CI" (or "confidence interval") and LOW (to|-|–) HIGH. The gap classes are
  // digit-free so a capture cannot leap over an intervening number (leap-over guard).
  // The connector is long enough for a composite outcome ("for cardiovascular death or
  // hospitalization for heart failure was"); extract() drops a match whose connector
  // names another measure.
  // A "relative risk reduction of 15%", also "relative risk (RR) reduction" or "RR reduction", is not a relative risk
  // of 15; "the relative risk increased to 1.5" is one.
  var NOT_CHANGE = "(?!\\)?\\s*(?:\\([A-Za-z]{2,4}\\)\\s*)?(?:reductions?|increases?)\\b)";
  // A connector over 40 characters that turns to another quantity ("..., whereas the average change was 3.1") is not
  // followed by this measure's number.
  var TURNS = /\b(?:whereas|while|but|although|however|mean|median|average|proportion|percentage|difference|change)\b/i;
  function buildRe(kw, flags) {
    return new RegExp(
      "(?:" + kw + ")" +                    // measure keyword (grouped so alternation binds)
      "([^\\d\\n.]{0,40}?|[^\\d\\n.;]{41,100}?)" + // (1) connector (was / , / ; / : / ( / =), no digit, no sentence end
      N +                                    // (2) point estimate
      "[^\\d\\n]{0,30}?" +                   // up to the CI label, no intervening number
      "(9[05]|99)\\s*%?\\s*(?:[Cc][Ii]|[Cc]onfidence\\s+[Ii]nterval|CONFIDENCE\\s+INTERVAL)" + // (3) CI level
      "[^\\d\\n]{0,12}?" +                   // "[CI]," / ", " / " " etc.
      N +                                    // (4) lower
      "\\s*(?:to|[-\\u2013\\u2014]|,)\\s*" +
      N,                                     // (5) upper
      flags
    );
  }
  var COMPILED = [];
  MEASURES.forEach(function (m) {
    var tail = m.ratio ? NOT_CHANGE : "";
    COMPILED.push({ m: m, named: true, re: buildRe("(?:" + m.name + ")" + tail, "gi") });
    COMPILED.push({ m: m, named: false, re: buildRe("\\b(?:" + m.abbr + ")\\b" + tail, "g") });
  });
  // Does the connector name a DIFFERENT measure ("the hazard ratio was similar and the odds ratio was 0.80")?
  MEASURES.forEach(function (m) {
    var others = MEASURES.filter(function (x) { return x !== m; });
    m.otherName = new RegExp(others.map(function (x) { return x.name; }).join("|"), "i");
    m.otherAbbr = new RegExp("\\b(?:" + others.map(function (x) { return x.abbr; }).join("|") + ")\\b");
  });

  // p-value near a match: "P<0.001", "P = 0.02", "p=0·03".
  var P_RE = /\bp\s*([<>=])\s*(\d+(?:[.·]\d+)?)/i;

  function pValueNear(text, idx) {
    var window = text.slice(idx, idx + 220);
    var m = P_RE.exec(window);
    if (!m) return null;
    var v = num(m[2]);
    return (m[1] === "<") ? v : v; // store the reported number; the operator is in source_text
  }

  function inYearRange(v) { return v >= 1900 && v <= 2099 && Number.isInteger(v); }

  function extract(text) {
    if (!text || typeof text !== "string") return [];
    var out = [], seen = {};
    COMPILED.forEach(function (c) {
      var re = c.re, m;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        if (c.m.otherName.test(m[1]) || c.m.otherAbbr.test(m[1]) || (c.m.ratio && m[1].length > 40 && TURNS.test(m[1]))) { re.lastIndex = m.index + 1; continue; } // the nearer measure owns the number
        var est = num(m[2]), level = parseInt(m[3], 10) / 100, lo = num(m[4]), hi = num(m[5]);
        if (est == null || lo == null || hi == null) continue;
        // ---- anti-fabrication guards ----
        if (inYearRange(est)) continue;                       // a year is not an estimate
        if (!(lo < hi)) continue;                             // degenerate / inverted CI
        if (c.m.ratio && est <= 0) continue;                  // ratio must be > 0
        // estimate must sit inside its own interval (allow tiny rounding slack)
        var slack = (hi - lo) * 0.05 + 1e-9;
        if (est < lo - slack || est > hi + slack) continue;
        var start = m.index, snippet = text.slice(start, Math.min(text.length, start + 160)).replace(/\s+/g, " ").trim();
        // dedupe identical (type, estimate, lo, hi)
        var key = c.m.type + "|" + est + "|" + lo + "|" + hi;
        if (seen[key]) continue; seen[key] = 1;
        // confidence: a fully-spelled measure name + a well-formed CI scores higher
        out.push({
          effect_type: c.m.type,
          point_estimate: est,
          ci: { lower: lo, upper: hi },
          ci_level: level,
          p_value: pValueNear(text, start),
          standard_error: null,
          confidence: c.named ? 0.9 : 0.75,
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
