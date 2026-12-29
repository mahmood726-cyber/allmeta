/* Fixed-assumption sensitivity fits; Vevea & Hedges (1995) step likelihood.
 * Only mu is fitted. tau2 and delta=(1,d) are FIXED, not profiled/estimated.
 * Selection favours positive effects: one-sided p < .025, regardless of benefit.
 * Wald SE is the inverse observed mu information conditional on both assumptions.
 */
(function (global) {
  'use strict';
  var Z = 1.959963984540054;
  function finite(x) { return typeof x === 'number' && Number.isFinite(x); }
  // Integral of the normal density, convergent positive series (no erf approximation).
  function phiCDF(x) {
    if (x <= -8.3) return 0;
    if (x >= 8.3) return 1;
    var a = Math.abs(x), term = a, sum = a;
    for (var n = 1; n < 200; n++) {
      term *= a * a / (2 * n + 1); sum += term;
      if (term <= sum * 1e-16) break;
    }
    var p = sum * Math.exp(-a * a / 2) / Math.sqrt(2 * Math.PI);
    return Math.max(0, Math.min(1, .5 + (x < 0 ? -p : p)));
  }
  function pool(studies, options) {
    var tau2 = options && options.tau2, d = options && options.d;
    if (!Array.isArray(studies) || studies.length < 2 || !finite(tau2) || tau2 < 0 || !finite(d) || d < .05 || d > 1)
      throw new Error('Need at least two studies, finite tau-squared >= 0 and selection weight from 0.05 to 1.');
    var sw = 0, sy = 0, spread = 0;
    var rows = studies.map(function (s) {
      if (!s || !finite(s.yi) || !finite(s.vi) || s.vi <= 0) throw new Error('Every effect must be finite and every variance positive.');
      var v = s.vi + tau2, sd = Math.sqrt(v); sw += 1 / v; sy += s.yi / v; spread += 1 / sd;
      return { y: s.yi, v: v, sd: sd, cut: Z * Math.sqrt(s.vi) };
    });
    var mu0 = sy / sw;
    function at(mu) {
      var loss = 0, score = 0, info = 0;
      rows.forEach(function (s) {
        var t = (mu - s.cut) / s.sd, density = Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
        var norm = d + (1 - d) * phiCDF(t), r = (1 - d) * density / norm;
        // log weight of observed y and log(2*pi*v)/2 are constant in mu.
        loss += (s.y - mu) * (s.y - mu) / (2 * s.v) + Math.log(norm);
        score += (s.y - mu) / s.v - r / s.sd;
        info += (1 - t * r - r * r) / s.v;
      });
      return { loss: loss, score: score, info: info };
    }
    var mu = mu0, info = sw;
    if (d < 1) {
      // All stationary points lie below mu0 and above this bound because
      // 0 <= (1-d)*phi(t)/A <= (1-d)/(d*sqrt(2*pi)). Scan for minima,
      // then polish each bracket; do not assume the likelihood is convex.
      var left = mu0 - (1 - d) / (d * Math.sqrt(2 * Math.PI)) * spread / sw;
      var prev = left, ps = at(prev).score, best = Infinity;
      for (var j = 1; j <= 128; j++) {
        var right = left + (mu0 - left) * j / 128, rs = at(right).score;
        if (ps >= 0 && rs <= 0) {
          var lo = prev, hi = right;
          for (var it = 0; it < 80 && hi - lo > 1e-13 * Math.max(1, Math.abs(mu0)); it++) {
            var mid = (lo + hi) / 2;
            if (at(mid).score > 0) lo = mid; else hi = mid;
          }
          var candidate = (lo + hi) / 2, a = at(candidate);
          if (a.loss < best) { best = a.loss; mu = candidate; info = a.info; }
        }
        prev = right; ps = rs;
      }
      if (!finite(best)) throw new Error('Selection fit could not be bracketed.');
    }
    if (!finite(mu) || !finite(info) || info <= 0) throw new Error('No finite positive information for a Wald interval.');
    var se = Math.sqrt(1 / info);
    return { mu: mu, se: se, lo: mu - Z * se, hi: mu + Z * se, tau2: tau2, d: d };
  }
  function bisect(f, lo, hi) {
    var fl = f(lo);
    if (fl === 0) return lo;
    if (f(hi) === 0) return hi;
    for (var i = 0; i < 100 && Math.abs(hi - lo) > 1e-8; i++) {
      var m = (lo + hi) / 2, fm = f(m);
      if (fm === 0) return m;
      if (fl * fm <= 0) hi = m; else { lo = m; fl = fm; }
    }
    return (lo + hi) / 2;
  }
  // First entry of the CI into the target, scanning outwards in BOTH directions.
  // Resolution of root refinement is not a guarantee against arbitrarily narrow
  // excursions between scan nodes. UI discloses the 256-bracket search explicitly.
  function find(o) {
    if (!o || typeof o.fit !== 'function' || ![o.from,o.min,o.max,o.target].every(finite) || o.min > o.from || o.max < o.from)
      throw new Error('Invalid tipping-point range or target.');
    function interval(x) {
      var r = o.fit(x);
      if (!r || !finite(r.lo) || !finite(r.hi) || r.lo > r.hi) throw new Error('Invalid interval during tipping search.');
      return r;
    }
    var base = interval(o.from), target = o.target;
    if (base.lo <= target && base.hi >= target) return { status: 'already', value: o.from, change: 0, direction: 'none' };
    var edge = base.lo > target ? 'lo' : 'hi';
    function f(x) { return interval(x)[edge] - target; }
    var hits = [];
    [o.min,o.max].forEach(function (end) {
      if (end === o.from) return;
      var prev = o.from, fp = base[edge] - target;
      for (var i = 1; i <= 256; i++) {
        var x = o.from + (end - o.from) * i / 256, fx = f(x);
        if (fp * fx <= 0) {
          var value = bisect(f, Math.min(prev,x), Math.max(prev,x));
          hits.push({ status: 'found', value: value, change: Math.abs(value - o.from), direction: end < o.from ? 'decrease' : 'increase' }); break;
        }
        prev = x; fp = fx;
      }
    });
    hits.sort(function (a,b) { return a.change - b.change; });
    return hits[0] || { status: 'none', value: null, change: null, direction: 'none' };
  }
  var api = { pool: pool, find: find, Z: Z };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmTipping = api;
})(typeof window !== 'undefined' ? window : globalThis);
