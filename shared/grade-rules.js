/* AlmGradeRules: rule checks for the GRADE wizard on the Summary-of-findings page.
 *   compute(g)             certainty arithmetic: start level (RCT 4, observational 2) minus the five downgrades, plus
 *                          upgrades only for observational evidence with no downgrade, kept between 1 (very low) and 4 (high).
 *   suggest(o, aux)        per-domain suggestion from the numbers the user gives, each with the rule and the numbers used.
 *   check(o)               prompts where the user's choices contradict the suggestions or the arithmetic.
 * The thresholds are explicit conventions (Cochrane Handbook / GRADE guidance ranges), shown to the user with their
 * numbers. They are PROMPTS for a reviewer's judgement, never overrides, and they are not an official GRADE algorithm. */
(function (global) {
  "use strict";
  var LEVELS = { 4: "high", 3: "moderate", 2: "low", 1: "verylow" };
  var DOMAINS = { rob: "risk of bias", inc: "inconsistency", ind: "indirectness", imp: "imprecision", pub: "publication bias" };
  function int(x) { return x | 0; }
  // A number must be written as one. parseFloat read "12%" as 12, "0.2-0.8" as 0.2, and deleting every comma turned a decimal comma
  // ("0,25", "1,5") into 25 and 15. A comma is accepted only as a thousands separator (1,234 / 12,345.6).
  var PLAIN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, THOUSANDS = /^[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/;   // "0,250" is a decimal comma
  function num(x) { if (x === undefined || x === null) return NaN; var t = String(x).trim(); if (t === "") return NaN; if (THOUSANDS.test(t)) t = t.replace(/,/g, ""); if (!PLAIN.test(t)) return NaN; var v = Number(t); return isFinite(v) ? v : NaN; }
  // Inputs that were typed but cannot be read as numbers: named, never dropped without a word.
  function unreadable(o, aux) {
    var out = [], f = [["effect", o.effect], ["lower limit", o.ciLo], ["upper limit", o.ciHi], ["participants", o.participants], ["I-squared", aux.i2], ["prediction interval lower", aux.piLo], ["prediction interval upper", aux.piHi], ["optimal information size", aux.ois], ["events (high risk)", aux.nHigh], ["events (total)", aux.nTotal], ["number of studies", aux.k], ["Egger p", aux.eggerP]];
    f.forEach(function (p) { if (p[1] !== undefined && p[1] !== null && String(p[1]).trim() !== "" && !isFinite(num(p[1]))) out.push(p[0] + ' "' + String(p[1]).trim() + '"'); });
    return out;
  }
  function compute(g) {
    var obs = g && g.design === "obs", start = obs ? 2 : 4;
    var down = int(g.rob) + int(g.inc) + int(g.ind) + int(g.imp) + int(g.pub), up = 0;
    if (obs && down === 0) up = int(g.large) + (g.dose ? 1 : 0) + (g.conf ? 1 : 0);
    var score = Math.max(1, Math.min(4, start - down + up));
    return { score: score, level: LEVELS[score], start: start, down: down, up: up };
  }
  // RR, OR and HR are ratios (no effect = 1); RD, MD and SMD are differences (no effect = 0).
  function isRatio(type) { return type === "RR" || type === "OR" || type === "HR"; }
  function nullValue(type) { return isRatio(type) ? 1 : 0; }
  // An interval that ends exactly at no effect ("-0.5 to 0", "0.6 to 1") includes it.
  function includes(lo, hi, nv) { return lo <= nv && hi >= nv; }
  function suggest(o, aux) {
    aux = aux || {};
    var type = o.effectType || "RR", nv = nullValue(type), est = num(o.effect), lo = num(o.ciLo), hi = num(o.ciHi), out = {};
    // inconsistency
    var i2 = num(aux.i2), pl = num(aux.piLo), ph = num(aux.piHi), piOk = isFinite(pl) && isFinite(ph), ciOk = isFinite(lo) && isFinite(hi);
    if (isFinite(i2) || piOk) {
      var lvl = 0, why = [];
      if (isFinite(i2)) { if (i2 >= 75) { lvl = 1; why.push("I-squared " + i2 + "% is 75% or more (considerable heterogeneity)"); } else why.push("I-squared " + i2 + "% is below 75%"); }
      var piCrosses = piOk && includes(pl, ph, nv), ciCrosses = ciOk && includes(lo, hi, nv);
      if (piOk && piCrosses && ciOk && !ciCrosses) { lvl = Math.max(lvl, 1); why.push("the prediction interval " + pl + " to " + ph + " crosses the null (" + nv + ") although the confidence interval does not"); }
      if (isFinite(i2) && i2 >= 90 && piOk && piCrosses) { lvl = 2; why.push("I-squared is 90% or more and the prediction interval crosses the null"); }
      out.inc = { level: lvl, rule: why.join("; ") + "." };
    }
    // imprecision
    if (ciOk) {
      var ml = num(aux.mcidLo), mh = num(aux.mcidHi), mOk = isFinite(ml) && isFinite(mh), lv = 0, w = [];
      var crosses = includes(lo, hi, nv), atNull = (!isFinite(est) && crosses) || est === nv;
      if (mOk && ml <= nv && mh >= nv && lo >= ml && hi <= mh) {
        w.push("the interval " + lo + " to " + hi + " lies between the thresholds " + ml + " and " + mh + ", so it excludes both appreciable benefit and appreciable harm");
      } else if (mOk && atNull && lo < ml && hi > mh) {
        lv = 2; w.push("the interval " + lo + " to " + hi + " reaches appreciable benefit (" + ml + ") as well as appreciable harm (" + mh + ")");
      } else if (mOk && atNull && (lo < ml || hi > mh)) {
        lv = 1; w.push("the interval " + lo + " to " + hi + " includes no effect (" + nv + ") and reaches appreciable " + (lo < ml ? "benefit (" + ml : "harm (" + mh) + ")");
      } else if (mOk && isFinite(est) && est !== nv) {
        // judge the side the point estimate is on: for a benefit, does the interval still reach past the threshold of appreciable benefit
        // (or on to appreciable harm); for a harm, the mirror image.
        if (est < nv) {
          if (hi > mh) { lv = 2; w.push("the interval " + lo + " to " + hi + " reaches appreciable harm (" + mh + ") as well as no effect"); }
          else if (hi > ml) { lv = 1; w.push("the upper limit " + hi + " is above the threshold of appreciable benefit " + ml); }
          else w.push("the interval " + lo + " to " + hi + " stays beyond the appreciable-benefit threshold " + ml);
        } else {
          if (lo < ml) { lv = 2; w.push("the interval " + lo + " to " + hi + " reaches appreciable benefit (" + ml + ") as well as no effect"); }
          else if (lo < mh) { lv = 1; w.push("the lower limit " + lo + " is below the threshold of appreciable harm " + mh); }
          else w.push("the interval " + lo + " to " + hi + " stays beyond the appreciable-harm threshold " + mh);
        }
      } else if (crosses) { lv = 1; w.push("the confidence interval " + lo + " to " + hi + " includes no effect (" + nv + ") and no appreciable-effect thresholds were given"); }
      else w.push("the confidence interval " + lo + " to " + hi + " excludes no effect (" + nv + ")");
      var ois = num(aux.ois), n = num(o.participants);
      if (isFinite(ois) && isFinite(n) && n < ois) { lv = Math.min(2, lv + 1); w.push(n + " participants are fewer than the optimal information size " + ois); }
      out.imp = { level: lv, rule: w.join("; ") + "." };
    }
    // risk of bias
    var nh = num(aux.nHigh), nt = num(aux.nTotal);
    if (isFinite(nh) && isFinite(nt) && nt > 0 && nh >= 0 && nh <= nt) {
      var sh = nh / nt, l = sh >= 0.8 ? 2 : sh >= 0.5 ? 1 : 0;
      out.rob = { level: l, rule: nh + " of " + nt + " studies at high risk of bias (" + Math.round(sh * 100) + "%); 50% or more suggests serious, 80% or more very serious. Weighting by study size and by domain is a reviewer judgement." };
    }
    // publication bias
    var k = num(aux.k), p = num(aux.eggerP);
    if (isFinite(k)) {
      if (k < 10) out.pub = { level: 0, noTest: true, rule: "Only " + k + " studies: a funnel-plot test cannot be relied on below 10, so none is suggested (judge from the search and registries)." };
      else if (isFinite(p)) out.pub = { level: p < 0.1 ? 1 : 0, rule: "Egger test p = " + p + " with " + k + " studies; p below 0.10 suggests funnel asymmetry (which can have other causes)." };
    }
    // large effect (observational)
    if (isFinite(est) && est > 0 && ciOk && isRatio(type)) {
      var excl = !includes(lo, hi, nv), r = est < 1 ? 1 / est : est, lg = 0;
      if (excl) lg = r >= 5 ? 2 : r >= 2 ? 1 : 0;
      out.large = { level: lg, rule: "Ratio " + est + " (CI " + lo + " to " + hi + "): " + (excl ? "effect of " + (Math.round(r * 100) / 100) + "-fold; 2-fold or more suggests +1, 5-fold or more +2 for observational evidence" : "the interval includes no effect, so no upgrade") + "." };
    }
    return out;
  }
  function check(o) {
    var g = o.grade || {}, aux = g.aux || {}, sug = suggest(o, aux), msgs = [], c = compute(g);
    Object.keys(DOMAINS).forEach(function (d) {
      var s = sug[d]; if (!s) return; var chosen = int(g[d]);
      if (chosen < s.level) msgs.push({ kind: "prompt", domain: d, text: "The rule suggests " + (s.level === 1 ? "serious (-1)" : "very serious (-2)") + " " + DOMAINS[d] + ": " + s.rule + " You chose " + (chosen === 0 ? "not serious" : "-" + chosen) + ". Keep it only if you have a reason, and write the reason in Comments." });
      else if (chosen > s.level) msgs.push({ kind: "note", domain: d, text: "You chose a larger downgrade for " + DOMAINS[d] + " (-" + chosen + ") than the rule suggests (" + (s.level === 0 ? "none" : "-" + s.level) + "): " + s.rule + " Record why in Comments." });
    });
    if (g.design === "obs" && sug.large) {
      var ch = int(g.large);
      if (ch > sug.large.level) msgs.push({ kind: "prompt", domain: "large", text: "You chose an upgrade of +" + ch + " for large effect but the rule suggests +" + sug.large.level + ": " + sug.large.rule });
      else if (ch < sug.large.level && c.down === 0) msgs.push({ kind: "note", domain: "large", text: "The numbers allow an upgrade of +" + sug.large.level + " for large effect: " + sug.large.rule + " Upgrading is a judgement about residual confounding as well." });
    }
    if (g.design !== "obs" && (int(g.large) || g.dose || g.conf)) msgs.push({ kind: "prompt", domain: "design", text: "Upgrades apply only to observational evidence; they are ignored for an RCT start." });
    if (g.design === "obs" && c.down > 0 && (int(g.large) || g.dose || g.conf)) msgs.push({ kind: "prompt", domain: "design", text: "An upgrade is ignored when any domain is downgraded (the arithmetic counts upgrades only with no downgrade)." });
    if (o.certainty && o.certainty !== "notassessed" && o.certainty !== c.level) msgs.push({ kind: "prompt", domain: "certainty", text: "The certainty shown (" + o.certainty + ") differs from the level the five domains give (" + c.level + ": start " + c.start + ", downgrades " + c.down + ", upgrades " + c.up + ")." });
    var bad = unreadable(o, aux);
    if (bad.length) msgs.unshift({ kind: "prompt", domain: "input", text: "Not read as a number, so no rule used it: " + bad.join("; ") + ". Write plain numbers with a decimal point (a percent sign, a range and a decimal comma are not read)." });
    return { suggestions: sug, messages: msgs, computed: c };
  }
  var api = { compute: compute, suggest: suggest, check: check, LEVELS: LEVELS };
  global.AlmGradeRules = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
