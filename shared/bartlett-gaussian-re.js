/* Gaussian random-effects mean: Hardy--Thompson (1996) profile LR and
 * Michael (2026), arXiv:2606.14837v1, Proposition 1 Bartlett correction.
 * c = 1 + 2 S3/(S1 S2) - S2/(2 S1^2), Sj = sum wi^j,
 * wi = 1/(vi + tau2 restricted to the tested mean). Noma (2011), for
 * comparison only, omits the subtraction; it can over-correct at small tau2.
 *
 * Pure deterministic functions; no DOM/network. Requires upper-tail.js.
 * y and v are effects and KNOWN variances on the analysis scale, k >= 2.
 * For ratios supply log(ratio) and its variance, not raw ratios/variances.
 * No HKSJ, prediction interval or automatic effect-size conversion is used.
 * fit(y,v); test(y,v,mu0=0); confidenceInterval(y,v,{level:.95,method:'bartlett'}).
 * Test returns plain/bartlett/noma statistics and chi-square(1) upper-tail p.
 * CI inverts the chosen test, recomputing restricted ML/c at each mean;
 * returns the interval component containing the global ML estimate.
 * Positive vi required; tau2=0 is permitted as a boundary extension, flagged
 * in results. The paper's interior higher-order guarantee does not cover it.
 */
(function (global) {
  'use strict';
  function fail(message) { throw new RangeError('Bartlett Gaussian RE: ' + message); }
  function finite(x, name) {
    if (typeof x !== 'number' || !Number.isFinite(x)) fail(name + ' must be a finite number');
    return x;
  }
  function tail(x) {
    const lib = typeof module !== 'undefined' && module.exports ? require('./upper-tail.js') : global.AlmTail;
    if (!lib || typeof lib.pchisqUpper !== 'function') fail('load shared/upper-tail.js first');
    const p = lib.pchisqUpper(x, 1);
    if (!Number.isFinite(p) || p < 0 || p > 1) fail('chi-square tail could not be computed');
    return p;
  }
  function prepare(y, v) {
    if (!Array.isArray(y) || !Array.isArray(v) || y.length < 2 || y.length !== v.length)
      fail('need k >= 2 effects and matching variances as arrays');
    let scale = 0;
    for (let i = 0; i < y.length; i++) {
      finite(y[i], 'effect[' + i + ']'); finite(v[i], 'variance[' + i + ']');
      if (!(v[i] > 0)) fail('variances must be strictly positive');
      scale = Math.max(scale, Math.sqrt(v[i]), Math.abs(y[i] - y[0]));
    }
    finite(scale, 'data scale');
    const yn = y.map(x => (x - y[0]) / scale), vn = v.map(x => x / scale / scale);
    // Explicit numerical domain: do not silently discard near-zero variances.
    if (vn.some(x => !Number.isFinite(x) || x < 1e-14))
      fail('variance/effect dynamic range exceeds supported numerical precision');
    return {y: yn, v: vn, origin: y[0], scale};
  }
  function coefficient(v, tau2) {
    const base = Math.min(...v) + tau2;
    let s1 = 0, s2 = 0, s3 = 0;
    for (const vi of v) {
      const w = base / (vi + tau2); // common scaling cancels from both ratios
      s1 += w; s2 += w * w; s3 += w * w * w;
    }
    const noma = 1 + 2 * s3 / (s1 * s2);
    return {c: noma - s2 / (2 * s1 * s1), noma};
  }
  function correction(v, tau2) {
    if (!Array.isArray(v) || v.length < 2) fail('correction needs k >= 2 variances');
    finite(tau2, 'tau2'); if (tau2 < 0) fail('tau2 must be nonnegative');
    let scale = tau2;
    for (const vi of v) { finite(vi, 'variance'); if (vi < 0) fail('variances must be nonnegative'); scale = Math.max(scale, vi); }
    if (!(scale > 0)) fail('total variances must be positive');
    const vn = v.map(x => x / scale), tn = tau2 / scale;
    if (vn.some(x => !(x + tn > 0))) fail('total variances must be positive');
    const result = coefficient(vn, tn);
    finite(result.c, 'correction'); finite(result.noma, 'Noma correction');
    return result;
  }
  // Both A(t)=sum w^2 residual^2 and B(t)=sum w decrease with t,
  // including when mu is profiled out. Hence [A(b)-B(a),A(a)-B(b)]/2
  // bounds the score on [a,b]. Branch and bound avoids assuming unimodality.
  function maximize(d, fixedMean) {
    const {y, v} = d, n = y.length;
    let lowerY = Infinity, upperY = -Infinity, upper = 0;
    for (const x of y) { lowerY = Math.min(lowerY, x); upperY = Math.max(upperY, x); }
    if (fixedMean === undefined) upper = (upperY - lowerY) ** 2;
    else for (const x of y) upper = Math.max(upper, (x - fixedMean) ** 2);
    finite(upper, 'variance search bound');
    let evaluations = 0;
    function at(t) {
      if (++evaluations > 50000) fail('ML search did not resolve within 50000 evaluations');
      let B = 0, wy = 0, logs = 0, A = 0, rss = 0;
      for (let i = 0; i < n; i++) { const w = 1 / (v[i] + t); B += w; wy += w * y[i]; logs += Math.log(v[i] + t); }
      const mu = fixedMean === undefined ? wy / B : fixedMean;
      for (let i = 0; i < n; i++) { const w = 1 / (v[i] + t), r = y[i] - mu; rss += w * r * r; A += w * w * r * r; }
      const ll = -0.5 * (logs + rss);
      finite(ll, 'log likelihood'); finite(A, 'likelihood score');
      return {t, mu, ll, A, B, score: (A - B) / 2};
    }
    let best = at(0);
    if (upper === 0) return best;
    function take(p) { if (p.ll > best.ll) best = p; }
    const points = [best, at(upper)];
    const smallest = Math.min(...v);
    if (smallest < upper) points.push(at(smallest));
    points.sort((a,b) => a.t - b.t); points.forEach(take);
    function polish(a,b) {
      if (!(a.score > 0 && b.score < 0)) return;
      for (let j = 0; j < 60; j++) {
        const t = (a.t + b.t) / 2;
        if (t === a.t || t === b.t) break;
        const p = at(t); if (p.score > 0) a = p; else b = p;
      }
      take(at((a.t + b.t) / 2));
    }
    const stack = [];
    for (let i = 1; i < points.length; i++) { polish(points[i-1], points[i]); stack.push([points[i-1], points[i]]); }
    const tol = 1e-11 * n;
    while (stack.length) {
      const [a,b] = stack.pop(), width = b.t - a.t;
      const slack = 64 * Number.EPSILON * (a.A + b.A + a.B + b.B);
      const slo = (b.A - a.B) / 2 - slack, shi = (a.A - b.B) / 2 + slack;
      if (slo > 0 || shi < 0) continue;
      const bound = Math.min(a.ll + width * Math.max(0, shi), b.ll + width * Math.max(0, -slo));
      if (bound <= best.ll + tol) continue;
      const t = a.t > 0 && b.t > 4*a.t ? Math.sqrt(a.t)*Math.sqrt(b.t) : (a.t+b.t)/2;
      if (t === a.t || t === b.t) continue;
      const p = at(t); take(p); stack.push([a,p], [p,b]);
    }
    // Place a selected interior mode by its score, not by rounded ll values.
    if (best.t > 0) {
      let step = Math.max(best.t * 1e-6, smallest * 1e-10), a, b;
      for (let j = 0; j < 60; j++, step *= 2) {
        a = at(Math.max(0, best.t-step)); b = at(Math.min(upper, best.t+step));
        if (a.score > 0 && b.score <= 0) break;
      }
      if (a.score > 0 && b.score <= 0) {
        for (let j = 0; j < 60; j++) { const p = at((a.t+b.t)/2); if (p.score > 0) a=p; else b=p; }
        const p = at((a.t+b.t)/2); if (p.ll >= best.ll-tol) best=p;
      }
    }
    return best;
  }
  function originalFit(d, f) {
    const estimate = d.origin + d.scale*f.mu, tau2 = f.t*d.scale*d.scale;
    finite(estimate, 'estimate'); finite(tau2, 'tau2');
    return {estimate, tau2, boundary: f.t === 0};
  }
  function fit(y,v) { const d = prepare(y,v); return originalFit(d,maximize(d)); }
  function evaluate(d, full, mu) {
    const restricted = maximize(d,mu), {c,noma} = coefficient(d.v,restricted.t);
    let W = 2*(full.ll-restricted.ll);
    if (W < -1e-8*d.y.length) fail('restricted likelihood exceeds full maximum');
    W = Math.max(0,W);
    const value = statistic => ({statistic, pValue: tail(statistic)});
    return {W,c,nomaC:noma, plain:value(W), bartlett:value(W/c), noma:value(W/noma),
      restricted:originalFit(d,restricted)};
  }
  function test(y,v,mu0=0) {
    finite(mu0,'null mean');
    const d = prepare(y,v), full = maximize(d);
    return {k:y.length, mu0, fit:originalFit(d,full), ...evaluate(d,full,(mu0-d.origin)/d.scale)};
  }
  function confidenceInterval(y,v,options={}) {
    if (options === null || typeof options !== 'object' || Array.isArray(options)) fail('options must be an object');
    const level = options.level === undefined ? 0.95 : finite(options.level,'level');
    if (!(level > 0 && level < 1)) fail('level must be strictly between 0 and 1');
    const method = options.method === undefined ? 'bartlett' : options.method;
    if (!['bartlett','plain','noma'].includes(method)) fail('method must be bartlett, plain or noma');
    const d = prepare(y,v), full = maximize(d), alpha = 1-level;
    function objective(mu) { return evaluate(d,full,mu)[method].pValue-alpha; }
    function endpoint(direction) {
      let a = full.mu, step = Math.sqrt((Math.max(...d.v)+full.t)/y.length), b;
      // Walk outward in small growing steps to bracket the first crossing.
      for (let j=0; j<240; j++) {
        b = a + direction*step;
        if (objective(b) < 0) {
          for (let k=0; k<60; k++) { const m=(a+b)/2; if (objective(m)>=0) a=m; else b=m; }
          const result=d.origin+d.scale*((a+b)/2); return finite(result,'CI endpoint');
        }
        a=b; step*=1.15;
      }
      fail('could not bracket the confidence interval');
    }
    const lo=endpoint(-1), hi=endpoint(1), result=originalFit(d,full);
    if (!(lo < result.estimate && result.estimate < hi)) fail('CI endpoints cannot be represented at this data scale');
    return {...result, lo,hi,level,method,inversion:'component containing the global ML estimate'};
  }
  const api={fit,test,correction,confidenceInterval};
  if (typeof module !== 'undefined' && module.exports) module.exports=api;
  else global.AlmBartlettGaussianRE=api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
