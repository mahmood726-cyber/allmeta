/* rct-regex-extract.js — browser-native, offline effect-estimate extractor.
 *
 * A self-contained JavaScript port of the core pattern FAMILIES from the Python
 * `rct-extractor-v2` engine (src/core/extractor.py), generalized: instead of 180+
 * literal regexes, one robust pattern per measure family captures the shared shape
 *   <measure keyword> ... VALUE ( 95% CI LOW to HIGH )
 * across the JAMA / NEJM / Lancet reporting styles (incl. Lancet middle-dot decimals).
 *
 * Why this exists: Ahmadmeta's rct-extractor front-end POSTs to the rct-extractor-v2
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
  // Optional sign: hyphen-minus, U+2010/U+2011 hyphens, U+2212 minus, or U+2013 en dash (used for minus
  // by several journals), with up to three spaces before the digit ("− 0.4", as many PDFs give it).
  // A dash between two numbers is consumed as the range separator first, so "0.62-0.91" stays a range.
  var N = "((?:[-\\u2010\\u2011\\u2212\\u2013]\\s{0,3})?\\d+(?:[.\\u00B7]\\d+)?)";
  function num(s) { return s == null ? null : parseFloat(String(s).replace(/·/g, ".").replace(/^[-\u2010\u2011\u2212\u2013]\s*/, "-")); }
  // The dash may be punctuation rather than a sign ("95% CI – 0.4 to 2.8", "MD-2.3"): it stands apart from
  // the number or is glued to a word. U+2212 is always a minus.
  function unsure(whole, s) {
    if (!/^[-\u2010\u2011\u2013]/.test(s)) return false;
    return /^.\s/.test(s) || /[A-Za-z]/.test(whole.charAt(whole.indexOf(s) - 1));
  }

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
    { type: "OR",  ratio: true,  name: "odds\\s+ratio", abbr: "OR(?!\\s+(?!(?:FOR|OF|WAS|IS|IN|WITH|AND|TO)\\b)[A-Z]{2,})|aOR" },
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
  // The abbreviations are matched without the i flag, so the word is spelled for either case ("RR REDUCTION 15%").
  function anyCase(word) { return word.replace(/[a-z]/g, function (c) { return "[" + c.toUpperCase() + c + "]"; }); }
  var NOT_CHANGE = "(?!\\)?\\s*(?:\\([A-Za-z]{2,4}\\)\\s*)?(?:" + anyCase("reduction") + "[Ss]?|" + anyCase("increase") + "[Ss]?)\\b)";
  // A connector over 40 characters that turns to another quantity ("..., whereas the average change was 3.1") is not
  // followed by this measure's number, and neither is one that says the measure is missing or starts a second clause
  // ("could not be estimated, and the survival time was 15 months").
  var TURNS = /\b(?:whereas|while|but|although|however|mean|median|average|proportion|percentage|difference|change|not|cannot|could|unable|unavailable)\b|[,;]\s*and\s+(?:the|an?|its|their)\b/i;
  // At any length: the measure is said to be missing ("was not estimable; mean age was 65"), or the number after a comma or
  // semicolon is a mean, median or average of something else.
  var MISSING = /\b(?:cannot|unable|unavailable|not\s+(?:be\s+)?(?:estimable|estimated|calculable|calculated|computed|available|reported|reached))\b|[,;]\s*(?:(?:and|with|but)\s+)?(?:(?:the|a|an)\s+)?(?:mean|median|average)\b(?!\s+difference)/i;
  var TIME_UNIT = /^\s*[)\]]?\s*(?:hours?|days?|weeks?|months?|years?)\b/i;
  // A number followed by a unit is not a ratio ("15 months (95% CI 3 to 26)", "15% (95% CI ...)").
  var UNIT = /^\s*(?:%|per\s?cent\b|(?:hours?|days?|weeks?|months?|years?|minutes?|points?|kg|g|mg|cm|mm|mmHg|mmol|ml)\b)/i;
  function buildRe(kw, flags) {
    return new RegExp(
      "(?:" + kw + ")" +                    // measure keyword (grouped so alternation binds)
      "([^\\d\\n.]{0,40}?|[^\\d\\n.;]{41,100}?)" + // (1) connector (was / , / ; / : / ( / =), no digit, no sentence end
      N +                                    // (2) point estimate
      "[^\\d\\n]{0,30}?" +                   // up to the CI label, no intervening number
      "(9[05]|99)\\s*%?\\s*(?:[Cc][Ii]|[Cc]onfidence\\s+[Ii]nterval|CONFIDENCE\\s+INTERVAL)" + // (3) CI level
      "[^\\d\\n]{0,12}?" +                   // "[CI]," / ", " / " " etc.
      N +                                    // (4) lower
      "\\s*(?:[Tt][Oo]|[-\\u2013\\u2014]|,)\\s*" +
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
    m.logBefore = new RegExp("\\b(?:log|ln)(?:[\\s-]*transformed)?[\\s(-]*(?:(?:adjusted\\s+)?(?:" + m.name + ")[\\s(\\[,]*)?$", "i");
    m.otherAbbr = new RegExp("\\b(?:" + others.map(function (x) { return x.abbr; }).join("|") + ")\\b");
  });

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
    // "P=0,03" is read as 0, then ",03": a whole-number p followed by a comma and digits is a decimal comma; "P=0.2-0.8" is a range, not p = 0.2.
    // Neither is an exact p-value, so none is reported.
    var tail = window.slice(m.index + m[0].length);
    if ((!/[.\u00B7]/.test(m[2]) && /^,\d/.test(tail)) || /^\s*(?:[-\u2013\u2014]|to\b)\s*[.\u00B7]?\d/i.test(tail)) return { value: null, text: null };
    var v = num(m[2]), exp = m[3] || m[4], pow = P_POWER.exec(window.slice(m.index + m[0].length - m[2].length));
    if (exp) v = Number(v + "e-" + exp);
    else if (v === 10 && pow) v = Number("1e-" + pow[1]);
    if (!(v <= 1)) return { value: null, text: null }; // not a probability
    return { value: m[1] === ">" || m[1] === "\u2265" ? null : v, text: (m[1] === "=" ? "" : m[1]) + v };
  }

  // A dash written as a sign: after a space, bracket or "=", and against its digit ("HR -0.75", "CI -0.05 to 0.3").
  // Glued to a word ("HR-0.75", "CI\u20130.62") or standing apart it is punctuation.
  function writtenNegative(text, at, s) {
    return /^[-\u2010\u2011\u2013\u2212]\d/.test(s) && /[\s(\[=:,]/.test(text.charAt(at - 1));
  }

  function inYearRange(v) { return v >= 1900 && v <= 2099 && Number.isInteger(v); }

  function extract(text) {
    if (!text || typeof text !== "string") return [];
    var out = [], seen = {}, refused = [], refusedAt = {};
    COMPILED.forEach(function (c) {
      var re = c.re, m;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        if (c.m.otherName.test(m[1]) || c.m.otherAbbr.test(m[1]) || MISSING.test(m[1]) || (c.m.ratio && m[1].length > 40 && TURNS.test(m[1]))) { re.lastIndex = m.index + 1; continue; } // the nearer measure owns the number
        var est = num(m[2]), level = parseInt(m[3], 10) / 100, lo = num(m[4]), hi = num(m[5]);
        if (est == null || lo == null || hi == null) continue;
        if (c.m.ratio && UNIT.test(m[0].slice(m[0].indexOf(m[2], m[0].indexOf(m[1]) + m[1].length) + m[2].length))) continue;
        if (c.m.ratio && TIME_UNIT.test(text.slice(m.index + m[0].length, m.index + m[0].length + 20))) continue;   // "65 (95% CI 60 to 70) years"
        var sEst = m[m.length - 4], sLo = m[m.length - 2], sHi = m[m.length - 1]; // as written, counted from the end
        // "0.8 to 2,5": the upper limit stops at the comma, so 2.5 was reported as 2. A limit with no decimal point that is followed by a comma
        // and digits is a decimal comma (or a thousands separator): nothing is taken from it, and it is named.
        if (!/[.\u00B7]/.test(sHi) && /^,\d/.test(text.slice(m.index + m[0].length))) {
          var cm = c.m.type + ": the upper limit is followed by a comma and digits (\"" + m[0].replace(/\s+/g, " ").trim() + text.slice(m.index + m[0].length, m.index + m[0].length + 4) + "\"), which is a decimal comma or thousands separator, so nothing was taken from it. Write decimals with a point.";
          if (refused.indexOf(cm) < 0) refused.push(cm);
          continue;
        }
        // A logarithm of a ratio is not a ratio, whatever its sign: "log hazard ratio (HR) 0.1 (95% CI -0.05 to 0.3)".
        if (c.m.ratio && c.m.logBefore.test(text.slice(Math.max(0, m.index - 60), m.index))) continue;
        if (c.m.ratio && (est < 0 || lo < 0 || hi < 0)) {
          // A ratio is never negative: a hyphen or en dash there is punctuation ("95% CI–0.62–0.91"). A true minus,
          // or an absolute risk reduction (ARR) read as "aRR" is not a ratio at all: drop it.
          if (/^ARR\b/.test(m[0])) continue;
          var estAt = m.index + m[0].indexOf(sEst, m[0].indexOf(m[1]) + m[1].length);
          var head = m[0].slice(0, m[0].length - sHi.length), sep = /\s*(?:to|[-\u2013\u2014]|,)\s*$/i.exec(head)[0];
          var loAt = m.index + head.length - sep.length - sLo.length;
          // Before a dash range a dash on the lower limit is punctuation ("95% CI -0.62-0.91").
          if (/\u2212/.test(sEst + sLo + sHi) || writtenNegative(text, estAt, sEst) || (!/^\s*[-\u2013\u2014]/.test(sep) && writtenNegative(text, loAt, sLo)) ||
              writtenNegative(text, m.index + m[0].length - sHi.length, sHi)) {
            var said = c.m.type + ": a ratio cannot be negative, so nothing was taken from \"" + m[0].replace(/\s+/g, " ").trim() + "\". Check the source.";
            if (!refusedAt[estAt]) { refusedAt[estAt] = 1; refused.push(said); } // one message per number
            continue;
          }
          est = Math.abs(est); lo = Math.abs(lo); hi = Math.abs(hi);
          // Without its dash the estimate must sit in the middle of the interval on the log scale. "HR 0.1 (95% CI -0.05
          // to 0.3)" does not: that is a log ratio or a misprint, and nothing is reported.
          if (!(lo > 0 && hi > lo && Math.abs(Math.log(est * est / (lo * hi))) / 2 <= Math.log(hi / lo) / 20)) continue;
        } else if (!c.m.ratio) {
          // A difference sits in the middle of its interval: that settles an unsure dash before the lower limit. When
          // neither reading, or both, put the estimate in the middle, the sign cannot be told and nothing is reported.
          if (lo < 0 && unsure(m[0].slice(m[0].indexOf(sEst) + sEst.length), sLo)) {
            var near = (hi - lo) / 20, plus = Math.abs((hi - lo) / 2 - est) <= near, minus = Math.abs((hi + lo) / 2 - est) <= near;
            if (plus === minus) continue;
            if (plus) lo = -lo;
          }
          if (est < 0 && unsure(m[0], sEst) && (est < lo || est > hi) && -est >= lo && -est <= hi) est = -est;
        }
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
        out.push({ family: MEASURES.indexOf(c.m), at: start, row: {
          effect_type: c.m.type,
          point_estimate: est,
          ci: { lower: lo, upper: hi },
          ci_level: level,
          p_value: p.value,
          p_text: p.text,
          standard_error: null,
          confidence: c.named ? 0.9 : 0.75,
          automation_tier: "browser-regex",
          source_text: snippet
        } });
      }
    });
    // If the same span produced several measures (e.g. both "RR" and a stray "OR"
    // abbreviation), prefer the highest-confidence per (estimate, lo, hi) triple.
    // By measure family and, within one, in the order of the text: the first is offered for the meta-analysis, and a
    // primary result written "HR 0.74" must not come after a secondary "hazard ratio 0.82".
    var rows = dedupeByValue(out).sort(function (a, b) { return a.family - b.family || a.at - b.at; }).map(function (r) { return r.row; });
    Object.defineProperty(rows, "refused", { value: refused }); // not a result: kept off the list itself
    return rows;
  }

  function dedupeByValue(rows) {
    var best = {};
    rows.forEach(function (r) {
      var k = r.row.point_estimate + "|" + r.row.ci.lower + "|" + r.row.ci.upper;
      if (!best[k] || r.row.confidence > best[k].row.confidence) best[k] = r;
    });
    return Object.keys(best).map(function (k) { return best[k]; });
  }

  var api = { extract: extract };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RctRegexExtract = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
