/* shared/fragility.js — fragility index for a binary-outcome meta-analysis.
 *
 * The minimum number of single-patient event-status modifications (added greedily across
 * studies) needed to flip the pooled result's statistical significance — a transparency
 * metric for how robust a significant (or non-significant) meta-analysis is.
 *
 * Greedy procedure (matches the `fragility` R package, frag.ma, for a SIGNIFICANT result):
 * with the effect below the null (CI upper < 0 on the log scale, "less"=TRUE) each step
 * tries, in every modifiable study, a single ±1 event change in the toward-null direction
 * — control events −1 or treatment events +1 — recomputes the DerSimonian-Laird pooled CI,
 * and permanently applies the modification that pushes the watched CI bound (upper, for
 * "less") furthest toward the null; it stops when that bound reaches the null. FI = number
 * of modifications (the flipping one included). Mirror logic for an effect above the null.
 *
 * Pooling reproduces metafor::rma.uni(measure, method="DL", test="z", drop00=FALSE) as called by
 * frag.ma, incl. escalc's add=1/2-to-zero-cell-studies convention; the DL pool delegates to ma-core.
 *
 * Verified vs fragility 2.0 frag.ma(measure="OR", method="DL"): the page's built-in 5-study
 * example (pooled OR<1, p=1.97e-5) → FI = 17 (RR 16, RD 21); full corpus in the paper-33
 * validation archive (fragility-reproducible) and fragility/tests/test_frag_ma_parity.py.
 *
 * opts.convention = "mh-peto-v1" selects the earlier convention that the MH/Peto page (paper 10) was validated
 * with and still reports (mh-peto/validate/corpus/fragility-reference.json): double-zero (or all-event) studies
 * dropped from the DL fit, candidates scanned study by study (control arm, then treatment arm), no k = 1 refusal.
 * It is kept so that page's published numbers stay reproducible; it is not frag.ma. Any other value is refused.
 *
 * A NON-SIGNIFICANT original result is handled as frag.ma(mod.dir = "both") does (_reverse below): the smallest greedy
 * count of single-event changes that makes the pooled result significant, in either direction.
 *
 * Reference: Atal I, Porcher R, Boutron I, Ravaud P (2019), J Clin Epidemiol 111:58-67;
 * Lin L (2021), R package `fragility`.
 */
(function (global) {
  "use strict";

  var Z975 = 1.959963984540054;
  var MAX_CHANGES = 100000;

  function _limitResult(pooled, mods) {
    return { FI: null, FQ: null, status: "computation-limit",
      dir: "computation limit reached (" + MAX_CHANGES + " changes per search); fragility index not determined",
      pooled: pooled, modifications: mods };
  }

  // escalc for one study (measure OR/RR/RD) with metafor add=1/2, to="only0", drop00=FALSE — the defaults that
  // fragility::frag.ma passes to rma.uni: studies with no events (or only events) in both arms are KEPT with the
  // 1/2 correction, never dropped (the greedy path can create such studies). rows: {a:e1, b:ne1, c:e0, d:ne0}.
  // drop00 = true (convention "mh-peto-v1" only): such a study is dropped (returns null) instead.
  function _escalc(a, b, c, d, measure, drop00) {
    if (drop00 && ((a === 0 && c === 0) || (b === 0 && d === 0))) return null;
    var aa = a, bb = b, cc = c, dd = d;
    if (a === 0 || b === 0 || c === 0 || d === 0) { aa += 0.5; bb += 0.5; cc += 0.5; dd += 0.5; }
    if (measure === "RD") {
      var p1 = aa / (aa + bb), p0 = cc / (cc + dd);
      return { yi: p1 - p0, vi: aa * bb / Math.pow(aa + bb, 3) + cc * dd / Math.pow(cc + dd, 3) };
    }
    if (measure === "RR") {
      return { yi: Math.log((aa / (aa + bb)) / (cc / (cc + dd))), vi: 1 / aa - 1 / (aa + bb) + 1 / cc - 1 / (cc + dd) };
    }
    return { yi: Math.log((aa * dd) / (bb * cc)), vi: 1 / aa + 1 / bb + 1 / cc + 1 / dd }; // OR
  }

  // DL pooled CI (z) on the kept studies. data: arrays a,b,c,d. → {mu, ciLo, ciHi} or null.
  // withPi: also the 95% prediction interval mu +/- t_{k-1} sqrt(tau2 + SE^2) (Cochrane Handbook v6.5) of the
  // original data's pool (not computed inside the greedy search).
  function _pool(a, b, c, d, measure, drop00, withPi) {
    var yi = [], vi = [];
    for (var i = 0; i < a.length; i++) {
      var e = _escalc(a[i], b[i], c[i], d[i], measure, drop00);
      if (e) { yi.push(e.yi); vi.push(e.vi); }
    }
    if (yi.length < 1) return null;
    if (yi.length === 1) { var se1 = Math.sqrt(vi[0]); return { mu: yi[0], ciLo: yi[0] - Z975 * se1, ciHi: yi[0] + Z975 * se1 }; }
    var r = global.AlmMaCore.pool(yi, vi, withPi ? { method: "DL", pi: true } : { method: "DL" });
    return { mu: r.mu, ciLo: r.mu - Z975 * r.se, ciHi: r.mu + Z975 * r.se,
      piLo: r.piLo != null ? r.piLo : null, piHi: r.piHi != null ? r.piHi : null };
  }

  // fragility(studies, {measure}) — studies: [{e1,n1,e0,n0}]. null.val = 0 (log) / 0 (RD).
  // Returns { FI, FQ, dir, pooled:{est,lo,hi}, modifications:[{study,arm,dir}] }.
  // A search stopped by MAX_CHANGES returns FI/FQ null and status = "computation-limit".
  function fragility(studies, opts) {
    opts = opts || {};
    var measure = opts.measure || "OR";
    if (opts.convention !== undefined && opts.convention !== "mh-peto-v1") throw new Error("fragility: unknown convention " + JSON.stringify(opts.convention));
    var v1 = opts.convention === "mh-peto-v1";
    var a = studies.map(function (s) { return s.e1; });          // treatment events
    var b = studies.map(function (s) { return s.n1 - s.e1; });   // treatment non-events
    var c = studies.map(function (s) { return s.e0; });          // control events
    var d = studies.map(function (s) { return s.n0 - s.e0; });   // control non-events
    var totalN = studies.reduce(function (t, s) { return t + s.n1 + s.n0; }, 0);
    // frag.ma stops for a single study (its FI is a trial-level index, fragility::frag.study).
    if (!v1 && studies.length < 2) return { FI: null, FQ: null, dir: "at least two studies are needed (a single trial has a trial-level fragility index)", pooled: { est: null, lo: null, hi: null }, modifications: [] };

    var ori = _pool(a, b, c, d, measure, v1, !v1);
    if (!ori) return { FI: null, FQ: null, dir: "undefined", pooled: { est: null, lo: null, hi: null } };
    var sig = (ori.ciHi < 0) || (ori.ciLo > 0);
    if (!sig && v1) return { FI: null, FQ: null, dir: "result is not significant (non-sig FI not computed)", pooled: { est: ori.mu, lo: ori.ciLo, hi: ori.ciHi, piLo: ori.piLo, piHi: ori.piHi } };
    if (!sig) return _reverse(a, b, c, d, measure, totalN, ori);
    var less = ori.ciHi < 0; // effect below null → move CI upper up toward 0
    var mods = [], moremod = true, guard = 0;

    while (sig && moremod && guard++ < MAX_CHANGES) {
      // modifiable candidates this step, in frag.ma's order: the control arm of every study first, then the
      // treatment arm of every study. The order decides which change wins a tie and, because the scan stops at
      // the first change that flips significance, which change is the last step.
      // (convention "mh-peto-v1": study by study instead, each study's control arm then its treatment arm.)
      var cand = [], i;
      if (v1) for (i = 0; i < a.length; i++) {
        if (less ? (c[i] > 0) : (d[i] > 0)) cand.push({ s: i, grp: 0 });
        // the earlier code's exact treatment-arm tests (equivalent to b > 0 for numeric counts)
        if ((less ? (a[i] < a[i] + b[i]) : (a[i] > 0)) && (less ? (a[i] < studies[i].n1) : (a[i] > 0))) cand.push({ s: i, grp: 1 });
      } else {
        for (i = 0; i < a.length; i++) if (less ? (c[i] > 0) : (d[i] > 0)) cand.push({ s: i, grp: 0 });   // control arm
        for (i = 0; i < a.length; i++) if (less ? (b[i] > 0) : (a[i] > 0)) cand.push({ s: i, grp: 1 });   // treatment arm has room
      }
      if (!cand.length) { moremod = false; break; }
      var best = null;
      for (var j = 0; j < cand.length; j++) {
        var k = cand[j];
        var aT = a.slice(), bT = b.slice(), cT = c.slice(), dT = d.slice();
        if (k.grp === 0) { var m0 = less ? -1 : 1; cT[k.s] += m0; dT[k.s] -= m0; }
        else { var m1 = less ? 1 : -1; aT[k.s] += m1; bT[k.s] -= m1; }
        var p = _pool(aT, bT, cT, dT, measure, v1);
        var bound = less ? p.ciHi : p.ciLo;
        var flip = less ? (p.ciHi >= 0) : (p.ciLo <= 0);
        // choose furthest toward null: max ciHi (less) / min ciLo (!less)
        if (best === null || (less ? bound > best.bound : bound < best.bound)) best = { k: k, bound: bound, flip: flip, aT: aT, bT: bT, cT: cT, dT: dT };
        if (flip) { best = { k: k, bound: bound, flip: true, aT: aT, bT: bT, cT: cT, dT: dT }; break; }
      }
      a = best.aT; b = best.bT; c = best.cT; d = best.dT;
      mods.push({ study: best.k.s + 1, arm: best.k.grp === 0 ? "control" : "treatment", dir: best.k.grp === 0 ? (less ? -1 : 1) : (less ? 1 : -1) });
      if (best.flip) sig = false;
    }
    var FI = sig ? null : mods.length;
    if (sig && moremod) return _limitResult({ est: ori.mu, lo: ori.ciLo, hi: ori.ciHi, piLo: ori.piLo, piHi: ori.piHi }, mods);
    return {
      FI: FI, FQ: sig ? null : FI / totalN, dir: sig ? "significance cannot be altered" : "significance altered to non-significance",
      pooled: { est: ori.mu, lo: ori.ciLo, hi: ori.ciHi, piLo: ori.piLo, piHi: ori.piHi }, modifications: mods,
    };
  }

  // Non-significant original result: frag.ma(mod.dir = "both"). Two greedy searches, each of single-event changes in
  // one direction only, until the pooled result becomes significant:
  //   "left"  (pooled effect pushed below the null): control events +1 or treatment events -1; each step keeps the
  //           change giving the smallest CI upper bound; done when that bound is < null;
  //   "right" (pushed above the null): control events -1 or treatment events +1; largest CI lower bound; done when
  //           it is > null.
  // Candidates are scanned in frag.ma's order (control arm of every study, then treatment arm), the scan stops at
  // the first change that reaches significance, and ties keep the first candidate. FI is the smaller of the two
  // counts; with equal counts frag.ma reports the "right" search. A search that runs out of possible changes has
  // no FI; if both do, "non-significance cannot be altered". Hitting the computation limit
  // is distinct from exhausting possible changes and leaves the index undetermined.
  // (frag.ma caps the second search at the first one's FI + 1 steps to save time; the answer is the same.)
  function _reverseOne(a0, b0, c0, d0, measure, left, cap) {
    var a = a0.slice(), b = b0.slice(), c = c0.slice(), d = d0.slice(), mods = [], guard = 0;
    while (guard++ < MAX_CHANGES && mods.length <= cap) {
      var cand = [], i;
      for (i = 0; i < a.length; i++) if (left ? (d[i] > 0) : (c[i] > 0)) cand.push({ s: i, grp: 0 });   // control arm
      for (i = 0; i < a.length; i++) if (left ? (a[i] > 0) : (b[i] > 0)) cand.push({ s: i, grp: 1 });   // treatment arm
      if (!cand.length) return { mods: null, limited: false };
      var best = null;
      for (var j = 0; j < cand.length; j++) {
        var k = cand[j], aT = a.slice(), bT = b.slice(), cT = c.slice(), dT = d.slice();
        if (k.grp === 0) { var m0 = left ? 1 : -1; cT[k.s] += m0; dT[k.s] -= m0; }
        else { var m1 = left ? -1 : 1; aT[k.s] += m1; bT[k.s] -= m1; }
        var p = _pool(aT, bT, cT, dT, measure, false);
        var bound = left ? p.ciHi : p.ciLo;
        var flip = left ? (p.ciHi < 0) : (p.ciLo > 0);
        if (best === null || (left ? bound < best.bound : bound > best.bound)) best = { k: k, bound: bound, flip: flip, aT: aT, bT: bT, cT: cT, dT: dT };
        if (flip) break;
      }
      a = best.aT; b = best.bT; c = best.cT; d = best.dT;
      mods.push({ study: best.k.s + 1, arm: best.k.grp === 0 ? "control" : "treatment", dir: best.k.grp === 0 ? (left ? 1 : -1) : (left ? -1 : 1) });
      if (best.flip) return { mods: mods, limited: false };
    }
    return { mods: null, limited: mods.length >= MAX_CHANGES && mods.length <= cap };
  }
  function _reverse(a, b, c, d, measure, totalN, ori) {
    var pooled = { est: ori.mu, lo: ori.ciLo, hi: ori.ciHi, piLo: ori.piLo, piHi: ori.piHi };
    var left = _reverseOne(a, b, c, d, measure, true, Infinity), L = left.mods;
    var right = _reverseOne(a, b, c, d, measure, false, L ? L.length + 1 : Infinity), R = right.mods;
    if (!L && !R) {
      if (left.limited || right.limited) return _limitResult(pooled, []);
      return { FI: null, FQ: null, dir: "non-significance cannot be altered", pooled: pooled, modifications: [] };
    }
    // A successful search uses <= MAX_CHANGES steps; a limited search cannot beat it.
    var useLeft = L && (!R || L.length < R.length), mods = useLeft ? L : R;
    return { FI: mods.length, FQ: mods.length / totalN, dir: "non-significance altered to significance",
      toward: useLeft ? "below the null" : "above the null", pooled: pooled, modifications: mods };
  }

  var api = { fragility: fragility, _pool: _pool, _escalc: _escalc };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmFragility = api;
})(typeof window !== "undefined" ? window : globalThis);
