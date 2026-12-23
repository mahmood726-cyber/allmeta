// median-to-mean/shape-sensitivity.js -- "how much does the SD depend on the assumed shape?" (B8, beyond R).
// Method: Kumaranathunga, De Livera & Prendergast (2026), arXiv 2606.17424, section 4.1 (read in full): fit several
// two-parameter families to the reported quantiles by least squares (the QE fit of McGrath et al. 2020, here
// M2MEstmeansd.shapeFits), then a parametric-bootstrap goodness-of-fit p-value per family (their Algorithm 1):
// generate n observations from the fitted family, take the sample quantiles, refit, compare SSE_i >= SSE_0.
// The answer is a RANGE of SDs over the plausible families, not one number. R's conv.fivenum / estmeansd return one.
// Beyond the paper (this page's addition, tested in benchmark/beyond-r/shape-sensitivity): row.sdLo/sdHi are the 2.5% and
// 97.5% percentiles of the refitted SDs in the bootstrap, and band = their union over the plausible families, so the
// band carries sampling noise as well as shape uncertainty.
// Choices of this page (not the paper's): families = the five estmeansd QE families (beta only if all values are in
// (0, 1)); plausible = bootstrap p >= alpha (default 0.05); sample quantiles by R's default type 7; seeded mulberry32.
(function (root) {
  "use strict";
  var E = (typeof module === "object" && module.exports) ? require("./fivenum-estmeansd.js") : root.M2MEstmeansd;
  function rng(seed) {
    var a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function q7(sorted, p) { var h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]); }
  function summaryOf(sc, sorted) {
    var n = sorted.length, o = { n: n, median: q7(sorted, 0.5) };
    if (sc === "S1" || sc === "S3") { o.min = sorted[0]; o.max = sorted[n - 1]; }
    if (sc === "S2" || sc === "S3") { o.q1 = q7(sorted, 0.25); o.q3 = q7(sorted, 0.75); }
    return o;
  }
  function pOf(sc, n) { return sc === "S1" ? [1 / n, 0.5, 1 - 1 / n] : sc === "S2" ? [0.25, 0.5, 0.75] : [1 / n, 0.25, 0.5, 0.75, 1 - 1 / n]; }
  function xOf(s, sc) { return sc === "S1" ? [s.min, s.median, s.max] : sc === "S2" ? [s.q1, s.median, s.q3] : [s.min, s.q1, s.median, s.q3, s.max]; }
  function sse(fam, par, p, x) { var e = 0; for (var j = 0; j < p.length; j++) { var d = E.QF[fam](p[j], par[0], par[1]) - x[j]; e += d * d; } return e; }

  function analyse(s, opt) {
    opt = opt || {};
    var B = opt.B == null ? 200 : opt.B, alpha = opt.alpha == null ? 0.05 : opt.alpha, seed = opt.seed == null ? 20261223 : opt.seed;
    if (!(B >= 20 && B <= 5000)) throw new Error("B must be between 20 and 5000");
    var base = E.shapeFits(s), sc = base.scenario, n = base.n, p = pOf(sc, n), rows = [], rand = rng(seed);
    var famList = base.families.filter(function (f) { return f !== "beta" || (xOf(s, sc).every(function (v) { return v > 0 && v < 1; })); });
    famList.forEach(function (fam) {
      var f = base.fits[fam], row = { family: fam, ok: !!f.ok };
      if (!f.ok) { row.error = f.error || "fit not finite"; rows.push(row); return; }
      row.sse = f.sse; row.mean = f.mean; row.sd = f.sd; row.par = f.par;
      var ge = 0, used = 0, failed = 0, bsd = [];
      for (var b = 0; b < B; b++) {
        var xs = new Array(n);
        try { for (var i = 0; i < n; i++) xs[i] = E.QF[fam](Math.min(Math.max(rand(), 1e-12), 1 - 1e-12), f.par[0], f.par[1]); } catch (e) { failed++; continue; }
        xs.sort(function (a, c) { return a - c; });
        var sb = summaryOf(sc, xs), fb;
        try { fb = E.shapeFits(sb, fam).fits[fam]; } catch (e) { failed++; continue; }
        if (!fb || !fb.ok || !isFinite(fb.sse)) { failed++; continue; }
        used++; if (fb.sse >= f.sse) ge++; if (isFinite(fb.sd)) bsd.push(fb.sd);
      }
      row.p = used ? ge / used : NaN;
      bsd.sort(function (a, c) { return a - c; });
      row.sdLo = bsd.length >= 20 ? bsd[Math.floor(0.025 * (bsd.length - 1))] : NaN; row.sdHi = bsd.length >= 20 ? bsd[Math.ceil(0.975 * (bsd.length - 1))] : NaN; row.bootUsed = used; row.bootFailed = failed;
      rows.push(row);
    });
    var ok = rows.filter(function (r) { return r.ok && isFinite(r.p); });
    var plaus = ok.filter(function (r) { return r.p >= alpha; });
    var res = { scenario: sc, n: n, B: B, alpha: alpha, seed: seed, rows: rows, plausible: plaus.map(function (r) { return r.family; }) };
    if (plaus.length) {
      var sds = plaus.map(function (r) { return r.sd; }), ms = plaus.map(function (r) { return r.mean; });
      var los = plaus.map(function (r) { return r.sdLo; }).filter(isFinite), his = plaus.map(function (r) { return r.sdHi; }).filter(isFinite);
      res.bandLo = los.length ? Math.min.apply(null, los) : NaN; res.bandHi = his.length ? Math.max.apply(null, his) : NaN;
      res.sdMin = Math.min.apply(null, sds); res.sdMax = Math.max.apply(null, sds);
      res.meanMin = Math.min.apply(null, ms); res.meanMax = Math.max.apply(null, ms);
      res.sdRatio = res.sdMax / res.sdMin;
    } else { res.sdMin = res.sdMax = res.sdRatio = res.bandLo = res.bandHi = NaN; }
    var best = ok.slice().sort(function (a, c) { return a.sse - c.sse; })[0];
    res.qeFamily = best ? best.family : null;
    res.qeSd = best ? best.sd : NaN;
    return res;
  }
  var api = { analyse: analyse, summaryOf: summaryOf, q7: q7, rng: rng };
  if (typeof module === "object" && module.exports) module.exports = api; else root.M2MShapeSens = api;
})(typeof window !== "undefined" ? window : this);
