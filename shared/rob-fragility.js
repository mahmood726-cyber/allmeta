/* rob-fragility.js: how many risk-of-bias ratings would have to change before a sensitivity analysis that leaves out
 * studies by risk of bias reaches a different conclusion, and how likely that is given a chance of rater disagreement.
 * Conclusion = the pooled 95% interval is above, below or across no difference. Random effects, REML, Wald interval
 * ("z") or Hartung-Knapp with a floor of 1 ("hk", metafor test = "adhoc"). A set with fewer than two studies has no
 * conclusion and is counted apart. Checked against brute force in metafor: validation/b12-rob-fragility/. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./ma-core.js"));
  else root.RobFragility = factory(root.AlmMaCore);
})(typeof self !== "undefined" ? self : this, function (MaCore) {
  "use strict";
  var EXACT_MAX = 12, DRAWS = 4000;
  function need(ok, msg) { if (!ok) throw new RangeError(msg); }
  function rng(a) { return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function pool(o, keep) {
    var y = [], v = [];
    for (var i = 0; i < keep.length; i++) if (keep[i]) { y.push(o.y[i]); v.push(o.se[i] * o.se[i]); }
    if (y.length < 2) return null;
    var f = MaCore.pool(y, v, { method: "REML", knha: o.ci === "hk", knhaFloor: true });
    return { k: y.length, mu: f.mu, lo: f.ciLo, hi: f.ciHi, tau2: f.tau2, conclusion: f.ciLo > 0 ? 1 : f.ciHi < 0 ? -1 : 0 };
  }

  function check(o) {
    var k = o.y.length;
    need(o.se.length === k && o.keep.length === k, "effects, standard errors and ratings must have the same length");
    need(o.y.every(isFinite), "every effect must be a number");
    need(o.se.every(function (s) { return isFinite(s) && s > 0; }), "every standard error must be a positive number");
    need(o.keep.filter(Boolean).length >= 2, "at least two studies must remain after the exclusion");
    need(o.d === undefined || (o.d >= 0 && o.d <= 1), "the chance of a different rating must be between 0 and 1");
  }

  /* o: y, se, keep (true = stays in), ci "z" | "hk", d = chance that another rater puts a study on the other side of
   * the exclusion line, maxFlips. */
  function analyse(o) {
    check(o);
    var k = o.y.length, d = o.d === undefined ? 0.1 : o.d, base = pool(o, o.keep), cache = {}, i;
    function flipped(set) { // conclusion with these ratings changed; null when fewer than two studies stay
      var key = set.join(), keep, p;
      if (!(key in cache)) { keep = o.keep.slice(); set.forEach(function (j) { keep[j] = !keep[j]; }); p = pool(o, keep); cache[key] = p ? p.conclusion : null; }
      return cache[key];
    }
    var sets = [], frag = null, max = Math.min(o.maxFlips || 3, k);
    function walk(set, from, m) {
      if (set.length === m) { var c = flipped(set); if (c !== null && c !== base.conclusion) sets.push(set.slice()); return; }
      for (var j = from; j < k; j++) { set.push(j); walk(set, j + 1, m); set.pop(); }
    }
    for (var m = 1; m <= max && frag === null; m++) { walk([], 0, m); if (sets.length) frag = m; }

    var pChange = 0, pNone = 0, exact = k <= EXACT_MAX, c, set, n;
    if (exact) for (var b = 0; b < (1 << k); b++) {
      set = []; for (i = 0; i < k; i++) if (b & (1 << i)) set.push(i);
      var w = Math.pow(d, set.length) * Math.pow(1 - d, k - set.length);
      if (!w) continue;
      c = flipped(set); if (c === null) pNone += w; else if (c !== base.conclusion) pChange += w;
    } else {
      var u = rng(20261223);
      for (n = 0; n < DRAWS; n++) {
        set = []; for (i = 0; i < k; i++) if (u() < d) set.push(i);
        c = flipped(set); if (c === null) pNone++; else if (c !== base.conclusion) pChange++;
      }
      pChange /= DRAWS; pNone /= DRAWS;
    }
    return { all: pool(o, o.keep.map(function () { return true; })), base: base, fragility: frag, sets: sets, searched: max,
      d: d, pChange: pChange, pNone: pNone, exact: exact, mcse: exact ? 0 : Math.sqrt(pChange * (1 - pChange) / DRAWS) };
  }

  function rScript(o) {
    check(o);
    function vec(a) { return "c(" + a.join(", ") + ")"; }
    return [
      "library(metafor)",
      "id   <- " + vec((o.labels || o.y.map(function (_, i) { return "Study " + (i + 1); })).map(function (s) { return JSON.stringify(String(s)); })),
      "y    <- " + vec(o.y), "se   <- " + vec(o.se),
      "keep <- " + vec(o.keep.map(function (x) { return x ? "TRUE" : "FALSE"; })) + "   # stays in after the risk-of-bias exclusion",
      "concl <- function(q) { m <- rma(y[q], se[q]^2, method = \"REML\", test = \"" + (o.ci === "hk" ? "adhoc" : "z") + "\", control = list(threshold = 1e-10, maxiter = 1000)); (m$ci.lb > 0) - (m$ci.ub < 0) }",
      "base <- concl(keep)",
      "for (m in 1:" + Math.min(o.maxFlips || 3, o.y.length) + ") {",
      "  sets <- combn(length(y), m, simplify = FALSE)",
      "  hit  <- Filter(function(i) { q <- keep; q[i] <- !q[i]; sum(q) >= 2 && concl(q) != base }, sets)",
      "  if (length(hit)) { cat(\"Fewest rating changes that alter the conclusion:\", m, \"\\n\"); print(lapply(hit, function(i) id[i])); break }",
      "}"
    ].join("\n") + "\n";
  }
  return { analyse: analyse, rScript: rScript };
});
