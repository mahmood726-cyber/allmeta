/* AlmRoB2Check: consistency checker for RoB 2 (Sterne 2019, effect of assignment to intervention).
 * derive(domain, answers) -> { judgement: 'low'|'some'|'high'|'ni', path:[{q,a}], unanswered:[q], unreached:[q] }
 *   the judgement the signalling answers lead to by the algorithm, with the exact questions the algorithm read (the path).
 * check({answers, manual}) -> { derived, issues[] } where manual = {D1..D5, overall} are the reviewer's own judgements.
 * The domain algorithm is the same as the one on the rob2 page (kept equal by an exhaustive test over every answer combination).
 * NOTE: written from the page's implementation of the RoB 2 guidance tables; the official decision figures could not be
 * fetched when this was written, so it checks consistency with this implementation, not with the Cochrane Excel tool. */
(function (global) {
  "use strict";
  var Y = "Y", PY = "PY", PN = "PN", N = "N", NI = "NI";
  function yy(v) { return v === Y || v === PY; }
  function nn(v) { return v === N || v === PN; }
  function worse(p, q) { return (p === "high" || q === "high") ? "high" : (p === "some" || q === "some") ? "some" : "low"; }
  var D = {
    D1: { name: "Randomization process", qs: ["1.1", "1.2", "1.3"], judge: function (g) {
      var c = g("1.2"); if (nn(c)) return "high";
      if (c === NI) return yy(g("1.3")) ? "high" : "some";
      if (yy(g("1.3"))) return "some";
      if (nn(g("1.1"))) return "some";
      return "low"; } },
    D2: { name: "Deviations from intended interventions", qs: ["2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7"], judge: function (g) {
      var p1;
      if (nn(g("2.1")) && nn(g("2.2"))) p1 = "low";
      else { var dev = g("2.3");
        if (nn(dev)) p1 = "low"; else if (dev === NI) p1 = "some"; else if (nn(g("2.4"))) p1 = "some"; else p1 = yy(g("2.5")) ? "some" : "high"; }
      var p2 = yy(g("2.6")) ? "low" : (nn(g("2.7")) ? "some" : "high");
      return worse(p1, p2); } },
    D3: { name: "Missing outcome data", qs: ["3.1", "3.2", "3.3", "3.4"], judge: function (g) {
      if (yy(g("3.1"))) return "low"; if (yy(g("3.2"))) return "low"; if (nn(g("3.3"))) return "low"; return nn(g("3.4")) ? "some" : "high"; } },
    D4: { name: "Measurement of the outcome", qs: ["4.1", "4.2", "4.3", "4.4", "4.5"], judge: function (g) {
      if (yy(g("4.1"))) return "high"; var diff = g("4.2"); if (yy(diff)) return "high";
      var ok = nn(diff) ? "low" : "some"; if (nn(g("4.3"))) return ok; if (nn(g("4.4"))) return ok; return nn(g("4.5")) ? "some" : "high"; } },
    D5: { name: "Selection of the reported result", qs: ["5.1", "5.2", "5.3"], judge: function (g) {
      // a Y/PY on either 5.2 or 5.3 is High on its own, also while the other is unanswered (Table 14; same as the page)
      var yes = function (q) { try { return yy(g(q)); } catch (e) { if (e === MISSING) return false; throw e; } };
      if (yes("5.2") || yes("5.3")) return "high";
      var m = g("5.2"), an = g("5.3"); if (nn(m) && nn(an)) return yy(g("5.1")) ? "low" : "some"; return "some"; } }
  };
  var ORDER = ["D1", "D2", "D3", "D4", "D5"], LEVEL = { low: 0, some: 1, high: 2 }, NAME = { low: "Low", some: "Some concerns", high: "High", ni: "not judged" };
  // asked in every assessment, whatever the other answers: never report these as "not reached"
  var ALWAYS = ["1.1", "1.2", "1.3", "2.1", "2.2", "2.6", "3.1", "4.1", "4.2", "5.1", "5.2", "5.3"];
  var MISSING = {};
  function derive(dom, answers) {
    var spec = D[dom], path = [], unanswered = [];
    function g(q) { var v = answers ? answers[q] : null; if (v === undefined || v === null || v === "") { if (unanswered.indexOf(q) < 0) unanswered.push(q); throw MISSING; } path.push({ q: q, a: v }); return v; }
    var j; try { j = spec.judge(g); } catch (e) { if (e !== MISSING) throw e; j = "ni"; }
    var seen = {}; path = path.filter(function (p) { if (seen[p.q]) return false; seen[p.q] = 1; return true; });
    var read = path.map(function (p) { return p.q; });
    var unreached = spec.qs.filter(function (q) { return read.indexOf(q) < 0 && unanswered.indexOf(q) < 0 && answers && answers[q] != null && answers[q] !== ""; });
    return { judgement: j, path: path, unanswered: unanswered, unreached: unreached };
  }
  // Deterministic part: High if any domain is High, even when another is not judged yet; Low if all Low; otherwise Some concerns.
  function overall(vals) {
    if (vals.some(function (v) { return v === "high"; })) return "high";
    if (vals.some(function (v) { return v === "ni"; })) return "ni";
    if (vals.every(function (v) { return v === "low"; })) return "low";
    return "some";
  }
  function pathText(p) { return p.length ? p.map(function (x) { return x.q + "=" + x.a; }).join(", ") : "no questions answered"; }
  function check(a) {
    var answers = a.answers || {}, manual = a.manual || {}, issues = [], derived = {};
    ORDER.forEach(function (d) {
      var r = derive(d, answers[d]); derived[d] = r;
      var m = manual[d];
      if (r.unanswered.length && r.judgement === "ni") issues.push({ code: "INCOMPLETE", domain: d, severity: "info", msg: D[d].name + ": the algorithm needs an answer to " + r.unanswered.join(", ") + " before it can give a judgement." });
      if (m && r.judgement !== "ni" && m !== r.judgement) {
        var lower = LEVEL[m] < LEVEL[r.judgement];
        issues.push({ code: "DOMAIN_MISMATCH", domain: d, severity: lower ? "error" : "warn", manual: m, derived: r.judgement, path: r.path,
          msg: D[d].name + ": you judged " + NAME[m] + ", but the signalling answers (" + pathText(r.path) + ") lead to " + NAME[r.judgement] + " by the algorithm." + (lower ? " Your judgement is more favourable than the answers support." : " Your judgement is less favourable than the algorithm gives; the guidance allows a reviewer to override, so give the reason.") });
      }
      var skipped = r.unreached.filter(function (q) { return ALWAYS.indexOf(q) < 0; });
      if (skipped.length) issues.push({ code: "ANSWER_NOT_USED", domain: d, severity: "info", msg: D[d].name + ": " + skipped.join(", ") + " answered but not used by the algorithm for these answers (the guidance says these questions are not reached)." });
    });
    var mo = manual.overall;
    if (mo) {
      // per domain use the more severe of the reviewer's judgement and the algorithm's, so an overall that ignores either is caught
      var dv = ORDER.map(function (d) { var m = LEVEL[manual[d]] !== undefined ? manual[d] : null, a = derived[d].judgement; if (a === "ni") return m || "ni"; return m && LEVEL[m] > LEVEL[a] ? m : a; });
      var known = dv.filter(function (v) { return v !== "ni"; }), allKnown = known.length === dv.length;
      var floor = known.reduce(function (m, v) { return Math.max(m, LEVEL[v]); }, 0), floorName = ["low", "some", "high"][floor];
      var basis = ORDER.map(function (d, i) { return d + " " + NAME[dv[i]]; }).join(", ");
      if (LEVEL[mo] < floor && (allKnown ? true : floor >= 1)) issues.push({ code: "OVERALL_TOO_LOW", severity: "error", manual: mo, derived: floorName, msg: "Overall: you judged " + NAME[mo] + ", but the domains (" + basis + ") require at least " + NAME[floorName] + " (Low only if every domain is Low; High if any domain is High)." });
      else if (allKnown) {
        var o = overall(dv);
        if (mo === "high" && o === "low") issues.push({ code: "OVERALL_TOO_HIGH", severity: "warn", manual: mo, derived: o, msg: "Overall: you judged High but every domain is Low (" + basis + ")." });
        else if (mo === "high" && o === "some") issues.push({ code: "OVERALL_UPGRADED", severity: "info", manual: mo, derived: o, msg: "Overall: High with no domain High. The guidance allows this when several Some-concerns domains together lower confidence a lot; state that reason." });
        else if (mo === "some" && o === "low") issues.push({ code: "OVERALL_TOO_HIGH", severity: "warn", manual: mo, derived: o, msg: "Overall: Some concerns although every domain is Low (" + basis + ")." });
      }
    }
    return { derived: derived, issues: issues };
  }
  var api = { derive: derive, check: check, overall: overall, DOMAINS: D, ORDER: ORDER, NAME: NAME };
  global.AlmRoB2Check = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
