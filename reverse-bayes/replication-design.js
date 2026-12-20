/* reverse-bayes/replication-design.js
 * Design of a replication study (Held 2020; Pawel and Held 2020; Held, Micheloud and Pawel 2022; Micheloud,
 * Balabdaoui and Held 2023), the page's version of the design functions of the R package ReplicationSuccess:
 *   sampleSizeSignificance(), sampleSizeReplicationSuccess(), powerSignificance(), powerReplicationSuccess(),
 *   levelSceptical(), effectSizeSignificance(), effectSizeReplicationSuccess().
 *
 * Model (the package's): with z_o the z value of the original study and c = n_replication / n_original (the ratio
 * of the variances of the two estimates), the z value of the replication is predicted as
 *     z_r ~ Normal( m sqrt(c), 1 + c H )
 *     conditional: m = (1 - s)|z_o|, H = 0          (the original estimate, shrunk by s, is taken as the truth)
 *     predictive:  m = (1 - s)|z_o|, H = 1 + 2h     (uncertainty of the original estimate, heterogeneity h)
 *     EB:          s = min((1 + h)/z_o^2, 1), m = (1 - s)|z_o|, H = (1 - s)(1 + h) + h   (empirical Bayes shrinkage)
 * Success of the replication is either
 *     significance:        z_r >= z_level, or
 *     replication success: sceptical p-value <= threshold, which is z_r >= z_S sqrt(1 + c/(K - 1)), K = z_o^2/z_S^2,
 * with the threshold "nominal" (= level), "golden" (level of z_level sqrt((sqrt(5) - 1)/2)) or "controlled" (the
 * threshold at which the type I error rate of the two studies together is level^2 at this c).
 *
 * The relative sample size is the smallest c at which the power reaches the target. It is found by a scan over c
 * from 1e-6 to 1e6 and a root search, and the power at the reported c is returned with it, so every sample size
 * shown can be checked by putting it back into the power. Different from the package on purpose:
 *   - controlled threshold: the package solves for it with uniroot at its default tolerance (1.2e-4) and integrates
 *     at the default tolerance; here the integral is adaptive Gauss-Kronrod to 1e-13 and the root is exact;
 *   - sample size with the controlled threshold: the package calls a numerical routine that does not receive the
 *     heterogeneity h, so the size it returns is the size for h = 0; here h is used;
 *   - when the target cannot be reached, the largest reachable power and where it is reached are reported.
 * rSampleSizeReplicationSuccess() is a step-by-step port of the package's closed form (golden and nominal).
 *
 * Has its own inputs; nothing else on the page reads or changes them. Works under Node (module.exports) for tests.
 */
(function (global) {
  "use strict";
  var api = {};
  function refuse(m) { var e = new Error(m); e.refusal = true; throw e; }
  function finite(x) { return typeof x === "number" && isFinite(x); }
  function T() { return global.AlmTail || (typeof require === "function" ? require("../shared/upper-tail.js") : null); }
  function RB() { return global.AlmReverseBayes || (typeof require === "function" ? require("../shared/reverse-bayes.js") : null); }
  function Q(z) { return T().pnormUpper(z); }                                   // upper tail of the standard normal
  function dnorm(z) { return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); }
  // upper-tail quantile: AS241 start, polished with Halley steps on the exact tail
  function qUpper(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? Infinity : p === 1 ? -Infinity : NaN;
    if (p > 0.5) return -qUpper(1 - p);
    var z = -RB()._qnorm(p), i;
    for (i = 0; i < 4; i++) { var d = dnorm(z); if (!(d > 0)) break; var step = (Q(z) - p) / d; z += step / (1 + z * step / 2); if (Math.abs(step) < 1e-16 * Math.max(1, Math.abs(z))) break; }
    return z;
  }
  api._qUpper = qUpper; api._Q = Q;

  // Brent's method for a root of f on [a, b] with f(a) f(b) <= 0, to machine precision
  function brent(f, a, b, fa, fb) {
    if (fa === undefined) fa = f(a); if (fb === undefined) fb = f(b);
    if (fa === 0) return a; if (fb === 0) return b;
    if (!(fa * fb < 0)) return NaN;
    var c = a, fc = fa, d = b - a, e = d, i;
    for (i = 0; i < 300; i++) {
      if (fb * fc > 0) { c = a; fc = fa; d = b - a; e = d; }
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      var tol = 2 * 2.220446049250313e-16 * Math.abs(b), m = 0.5 * (c - b);
      if (Math.abs(m) <= tol || fb === 0) return b;
      if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
        var s = fb / fa, p, q, r;
        if (a === c) { p = 2 * m * s; q = 1 - s; } else { q = fa / fc; r = fb / fc; p = s * (2 * m * q * (q - r) - (b - a) * (r - 1)); q = (q - 1) * (r - 1) * (s - 1); }
        if (p > 0) q = -q; else p = -p;
        if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = m; e = m; }
      } else { d = m; e = m; }
      a = b; fa = fb;
      b += Math.abs(d) > tol ? d : (m > 0 ? tol : -tol);
      fb = f(b);
    }
    return b;
  }
  api._brent = brent;

  // adaptive Gauss-Kronrod (7, 15) quadrature
  var XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926, 0.741531185599394439863864773280788,
    0.586087235467691130294144838258730, 0.405845151377397166906606412076961, 0.207784955007898467600689403773245, 0];
  var WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518, 0.140653259715525918745189590510238,
    0.169004726639267902826583426598550, 0.190350578064785409913256402421014, 0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
  var WG = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975, 0.417959183673469387755102040816327];
  function gk15(f, a, b) {
    var c = 0.5 * (a + b), h = 0.5 * (b - a), fc = f(c), k = fc * WGK[7], g = fc * WG[3], j;
    for (j = 0; j < 7; j++) { var dx = h * XGK[j], s = f(c - dx) + f(c + dx); k += WGK[j] * s; if (j % 2 === 1) g += WG[(j - 1) / 2] * s; }
    return [k * h, Math.abs((k - g) * h)];
  }
  function integrate(f, a, b, rel) {
    var n0 = 8, parts = [], total = 0, i, w = (b - a) / n0;
    for (i = 0; i < n0; i++) { var r = gk15(f, a + i * w, a + (i + 1) * w); parts.push([a + i * w, a + (i + 1) * w, r[0], r[1]]); total += r[0]; }
    var guard = 0;
    while (guard++ < 4000) {
      var worst = -1, we = 0, err = 0;
      for (i = 0; i < parts.length; i++) { err += parts[i][3]; if (parts[i][3] > we) { we = parts[i][3]; worst = i; } }
      if (!(err > rel * Math.abs(total)) || worst < 0) break;
      var p = parts[worst], mid = 0.5 * (p[0] + p[1]);
      if (mid === p[0] || mid === p[1]) { p[3] = 0; continue; }
      var l = gk15(f, p[0], mid), u = gk15(f, mid, p[1]);
      total += l[0] + u[0] - p[2];
      parts[worst] = [p[0], mid, l[0], l[1]]; parts.push([mid, p[1], u[0], u[1]]);
    }
    total = 0; for (i = 0; i < parts.length; i++) total += parts[i][2];
    return total;
  }
  api._integrate = integrate;

  function checkAlt(alt) { if (alt !== "one.sided" && alt !== "two.sided") refuse("The alternative must be one.sided or two.sided."); }
  api.zLevel = function (level, alt) { checkAlt(alt); return qUpper(alt === "two.sided" ? level / 2 : level); };
  function pOfZ(z, alt) { return (alt === "two.sided" ? 2 : 1) * Q(z); }

  // type I error rate of the sceptical p-value at threshold z value za (both studies under the null hypothesis)
  api.t1e = function (za, c, alt) {
    checkAlt(alt);
    var quad = alt === "two.sided" ? 4 : 1;
    if (!(za > 0)) return 0.25 * quad;
    if (za >= 39) return 0;
    if (c === 0) return quad * Q(za) * Q(za);
    // z_o = za exp(w): the integrand is smooth in w whatever the size of za and c
    var f = function (w) { var e = Math.exp(w), zo = za * e, k1 = Math.expm1(2 * w); if (!(k1 > 0)) return 0; return Q(za * Math.sqrt(1 + c / k1)) * dnorm(zo) * zo; };
    return quad * integrate(f, 0, Math.log(40 / za), 1e-13);
  };
  // z value of the threshold for the sceptical p-value
  api.zSceptical = function (level, alt, type, c) {
    var z = api.zLevel(level, alt);
    if (type === "nominal") return z;
    if (type === "golden") return z * Math.sqrt((Math.sqrt(5) - 1) / 2);
    if (type !== "controlled") refuse("The threshold must be golden, nominal or controlled.");
    if (!(c >= 0) || !finite(c)) return NaN;
    var target = level * level, g = function (za) { return api.t1e(za, c, alt) - target; }, ghi = g(z);
    if (ghi >= 0) return z;
    return brent(g, 0, z, (alt === "two.sided" ? 1 : 0.25) - target, ghi);
  };
  api.levelSceptical = function (level, alt, type, c) { return pOfZ(api.zSceptical(level, alt, type, c), alt); };

  function opts(o) {
    o = o || {};
    var r = { level: o.level === undefined ? 0.025 : o.level, alternative: o.alternative || "one.sided", designPrior: o.designPrior || "conditional",
      shrinkage: o.shrinkage === undefined ? 0 : o.shrinkage, h: o.h === undefined ? 0 : o.h, type: o.type || "golden", strict: !!o.strict };
    checkAlt(r.alternative);
    if (!(r.level > 0 && r.level < 1)) refuse("The level must be between 0 and 1.");
    if (["conditional", "predictive", "EB"].indexOf(r.designPrior) < 0) refuse("The design prior must be conditional, predictive or EB.");
    if (["golden", "nominal", "controlled"].indexOf(r.type) < 0) refuse("The threshold must be golden, nominal or controlled.");
    if (!(r.shrinkage >= 0 && r.shrinkage < 1)) refuse("The shrinkage must be at least 0 and below 1.");
    if (!(r.h >= 0) || !finite(r.h)) refuse("The heterogeneity h must be 0 or more.");
    return r;
  }
  // mean factor m and variance factor H of the predicted replication z value
  api.design = function (zo, o) {
    o = opts(o); var a = Math.abs(zo);
    if (o.designPrior === "conditional") return { m: (1 - o.shrinkage) * a, H: 0, shrinkage: o.shrinkage };
    if (o.designPrior === "predictive") return { m: (1 - o.shrinkage) * a, H: 1 + 2 * o.h, shrinkage: o.shrinkage };
    var s = Math.min((1 + o.h) / (a * a), 1);
    return { m: (1 - s) * a, H: (1 - s) * (1 + o.h) + o.h, shrinkage: s };
  };
  function tailAt(q, c, bound, strict2) {       // P(z_r >= bound) (+ P(z_r <= -bound) when strict2)
    var mu = q.m * Math.sqrt(c), sd = Math.sqrt(1 + c * q.H), p = Q((bound - mu) / sd);
    if (strict2) p += Q((bound + mu) / sd);
    return p;
  }
  api.powerSignificance = function (zo, c, o) {
    o = opts(o); if (!finite(zo)) refuse("The z value of the original study must be a number."); if (!(c >= 0) || !finite(c)) refuse("The relative sample size must be 0 or more.");
    return tailAt(api.design(zo, o), c, api.zLevel(o.level, o.alternative), o.strict && o.alternative === "two.sided");
  };
  // z value the replication must reach for replication success (null: not possible at this threshold)
  api.zrMin = function (zo, c, o, zS) {
    o = opts(o); var a = Math.abs(zo); if (zS === undefined) zS = api.zSceptical(o.level, o.alternative, o.type, c);
    if (!(a > zS)) return a === zS && c === 0 ? zS : null;
    return zS * Math.sqrt(1 + c / (a * a / (zS * zS) - 1));
  };
  api.powerReplicationSuccess = function (zo, c, o, zS) {
    o = opts(o); if (!finite(zo)) refuse("The z value of the original study must be a number."); if (!(c >= 0) || !finite(c)) refuse("The relative sample size must be 0 or more.");
    var b = api.zrMin(zo, c, o, zS); if (b === null) return 0;
    return tailAt(api.design(zo, o), c, b, o.strict && o.alternative === "two.sided");
  };
  // smallest replication estimate, relative to the original estimate, that succeeds
  api.effectSizeSignificance = function (zo, c, o) { o = opts(o); return api.zLevel(o.level, o.alternative) / (Math.abs(zo) * Math.sqrt(c)); };
  api.effectSizeReplicationSuccess = function (zo, c, o, zS) { o = opts(o); var b = api.zrMin(zo, c, o, zS); return b === null ? null : b / (Math.abs(zo) * Math.sqrt(c)); };

  function logGrid(n) { var g = [], i, lo = Math.log(1e-6), hi = Math.log(1e6); for (i = 0; i < n; i++) g.push(Math.exp(lo + (hi - lo) * i / (n - 1))); return g; }
  var GRID = logGrid(601), GRIDC = logGrid(151);
  api._grid = function (type) { return type === "controlled" ? GRIDC : GRID; };
  var zcache = {};
  function zGrid(o) {                           // controlled threshold on the scan grid, kept per level and alternative
    var key = o.level + "|" + o.alternative; if (!zcache[key]) zcache[key] = GRIDC.map(function (c) { return api.zSceptical(o.level, o.alternative, "controlled", c); });
    return zcache[key];
  }
  // power on the scan grid: {c: [...], power: [...]}
  api.curve = function (kind, zo, o) {
    o = opts(o);
    if (kind === "significance") return { c: GRID, power: GRID.map(function (c) { return api.powerSignificance(zo, c, o); }) };
    if (kind !== "success") refuse("Unknown criterion.");
    if (o.type === "controlled") { var zg = zGrid(o); return { c: GRIDC, power: GRIDC.map(function (c, i) { return api.powerReplicationSuccess(zo, c, o, zg[i]); }) }; }
    var z = api.zSceptical(o.level, o.alternative, o.type, 1);
    return { c: GRID, power: GRID.map(function (c) { return api.powerReplicationSuccess(zo, c, o, z); }) };
  };
  /* Smallest relative sample size c in [1e-6, 1e6] at which the power reaches `power`.
   * Returns {c, power (at c), reachable, maxPower, maxAt, note}. */
  api.sampleSize = function (kind, zo, power, o) {
    o = opts(o);
    if (!finite(zo)) refuse("The z value of the original study must be a number.");
    if (!(power > 0 && power < 1)) refuse("The power must be between 0 and 1.");
    var cv = api.curve(kind, zo, o), g = cv.c, v = cv.power, i, first = -1, mx = -1, at = NaN;
    var z1 = kind === "success" && o.type !== "controlled" ? api.zSceptical(o.level, o.alternative, o.type, 1) : undefined;
    var f = kind === "significance" ? function (c) { return api.powerSignificance(zo, c, o); } : function (c) { return api.powerReplicationSuccess(zo, c, o, z1); };
    for (i = 0; i < g.length; i++) { if (v[i] > mx) { mx = v[i]; at = g[i]; } if (first < 0 && v[i] >= power) first = i; }
    if (first < 0 && at > 0) {                // the grid can step over the peak: refine the maximum before saying "not reachable"
      var ib = g.indexOf(at), lo = Math.log(g[Math.max(ib - 1, 0)]), hi = Math.log(g[Math.min(ib + 1, g.length - 1)]), gr = (Math.sqrt(5) - 1) / 2, x1 = hi - gr * (hi - lo), x2 = lo + gr * (hi - lo), f1 = f(Math.exp(x1)), f2 = f(Math.exp(x2)), it;
      for (it = 0; it < 80; it++) { if (f1 < f2) { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = f(Math.exp(x2)); } else { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = f(Math.exp(x1)); } }
      var xm = (lo + hi) / 2, cm = Math.exp(xm), pm = f(cm);
      if (pm > mx) { mx = pm; at = cm; }
      if (pm >= power && ib > 0) { var cr = brent(function (x) { return f(x) - power; }, g[ib - 1], cm, v[ib - 1] - power, pm - power); return { c: cr, power: f(cr), reachable: true, maxPower: null, maxAt: null, note: "" }; }
    }
    if (first < 0) return { c: null, power: null, reachable: false, maxPower: mx, maxAt: at, note: "The power does not reach " + power + " for any relative sample size between 0.000001 and 1,000,000; the largest power is " + mx.toPrecision(4) + " (at c = " + at.toPrecision(4) + ")." };
    if (first === 0) return { c: g[0], power: v[0], reachable: true, maxPower: null, maxAt: null, note: "The power is already " + v[0].toPrecision(4) + " at the smallest relative sample size looked at (0.000001)." };
    var c = brent(function (x) { return f(x) - power; }, g[first - 1], g[first], v[first - 1] - power, v[first] - power);
    return { c: c, power: f(c), reachable: true, maxPower: null, maxAt: null, note: "" };
  };

  /* What ReplicationSuccess::sampleSizeReplicationSuccess() returns for the golden and nominal threshold: a
   * step-by-step port of its closed form (version 1.3.3). {c: number or NaN, warning}. */
  api.rSampleSizeReplicationSuccess = function (zo, power, o) {
    o = opts(o); if (o.type === "controlled") return null;
    var a = Math.abs(zo), zS = api.zSceptical(o.level, o.alternative, o.type, 1), k = a * a / (zS * zS);
    if (a < zS) return { c: NaN, warning: "Replication success at level " + Number(o.level.toPrecision(3)) + " impossible for |zo| < " + (Math.round(zS * 1000) / 1000) };
    var u = -qUpper(power), s, H;
    if (o.designPrior === "conditional") { s = o.shrinkage; H = 0; } else if (o.designPrior === "predictive") { s = o.shrinkage; H = 1 + 2 * o.h; } else { s = Math.min((1 + o.h) / (a * a), 1); H = 1 - s + 2 * o.h - s * o.h; }
    var powLim;
    if (o.designPrior !== "conditional") powLim = Q((zS / Math.sqrt(k - 1) - (1 - s) * a) / Math.sqrt(H));
    else {
      var zlim = zS / Math.sqrt(k - 1);
      if (a * (1 - s) > zlim) powLim = 1;
      else if (Math.abs(a * (1 - s) - zlim) / Math.abs(a * (1 - s)) < 1e-5) powLim = 0.5;       // all.equal(target, current, tolerance = 1e-5)
      else { var cmax = Math.max((k - 1) / (zS * zS / (k - 1) / ((1 - s) * (1 - s)) / (a * a) - 1), 0); if (isNaN(cmax)) cmax = 0;
        powLim = isFinite(cmax) ? api.powerReplicationSuccess(a, cmax, { level: o.level, alternative: o.alternative, designPrior: "conditional", type: o.type, shrinkage: o.shrinkage, h: o.h }, zS) : NaN; }
    }
    if (power > powLim) return { c: NaN, warning: o.designPrior + " power cannot be larger than " + (Math.round(powLim * 1000) / 1000) + " for supplied input" };
    var A = 1 / k - u * u / (a * a), B = -2 * (1 - s) / Math.sqrt(k), C = (1 - s) * (1 - s) - u * u / (a * a) * (H - 1 / (k - 1)), res;
    if (Math.abs(A) < 1e-5) res = 1 / (C * C / (B * B) - 1 / (k - 1));                           // all.equal(A, 0, tolerance = 1e-5): absolute when the target is 0
    else { var x = power > 0.5 ? 0.5 * (-B - Math.sqrt(B * B - 4 * A * C)) / A : 0.5 * (-B + Math.sqrt(B * B - 4 * A * C)) / A; res = 1 / (x * x - 1 / (k - 1)); }
    return { c: isNaN(res) || res < 0 ? NaN : res, warning: "" };
  };

  /* Everything the panel shows, for one set of inputs.
   * input: {zo, power, level, alternative, designPrior, shrinkage, h, type, c (planned, optional), n (original, optional)} */
  api.analyse = function (input) {
    var o = opts(input), zo = input.zo, power = input.power;
    if (!finite(zo)) refuse("The z value of the original study must be a number.");
    if (zo === 0) refuse("The z value of the original study is 0: there is no effect estimate to replicate.");
    if (!(power > 0 && power < 1)) refuse("The power must be above 0 and below 1.");
    if (!(o.level < power)) refuse("The power must be larger than the level (" + o.level + "), as in the R package.");
    if (input.c !== undefined && input.c !== null && !(input.c > 0 && finite(input.c))) refuse("The planned relative sample size must be a positive number.");
    if (input.n !== undefined && input.n !== null && !(input.n > 0 && finite(input.n))) refuse("The sample size of the original study must be a positive number.");
    var r = { zo: zo, power: power, options: o, design: api.design(zo, o), notes: [], n: input.n === undefined ? null : input.n };
    var size = function (x) { return x.c === null || r.n === null ? null : Math.ceil(x.c * r.n - 1e-9); };
    r.significance = api.sampleSize("significance", zo, power, o); r.significance.n = size(r.significance);
    r.success = api.sampleSize("success", zo, power, o); r.success.n = size(r.success);
    r.zLevel = api.zLevel(o.level, o.alternative);
    var cz = r.success.c !== null ? r.success.c : 1;
    r.zScepticalAtSize = api.zSceptical(o.level, o.alternative, o.type, cz);
    r.levelScepticalAtSize = pOfZ(r.zScepticalAtSize, o.alternative);
    if (Math.abs(zo) <= r.zScepticalAtSize && r.success.c === null) r.notes.push("Replication success is not possible: |z| of the original study (" + Math.abs(zo) + ") is not above the z value of the threshold for the sceptical p-value (" + r.zScepticalAtSize.toPrecision(4) + ").");
    // what the R package returns
    r.R = { significance: "same value", success: null, successC: null };
    if (o.type !== "controlled") {
      var port = api.rSampleSizeReplicationSuccess(zo, power, o);
      r.R.successC = port.c; r.R.warning = port.warning;
      if (power === 0.5 && !port.warning) { r.R.unstable = true; r.R.success = "NaN, or a value about 0.00002% off";
        r.notes.push("At a power of exactly 0.5 the closed form of sampleSizeReplicationSuccess() takes the square root of a quantity that is exactly zero. Rounding makes it slightly negative or slightly positive, so R returns NaN (with the warning \"NaNs produced\") or a value about 2e-7 (relative) away from the size shown here."); }
      else if (isNaN(port.c)) { r.R.success = "NaN" + (port.warning ? " (warning: " + port.warning + ")" : "");
        if (r.success.c !== null && /cannot be larger/.test(port.warning)) r.notes.push("R refuses this power because it is above the power for an unlimited replication (c to infinity). With this design prior the power rises and then falls again in c, and the target is reached at the finite size shown here."); }
      else r.R.success = r.success.c !== null && Math.abs(port.c / r.success.c - 1) < 1e-6 ? "same value" : String(Number(port.c.toPrecision(7))) + (r.success.c === null ? " (outside the range of sizes looked at here)" : "");
    } else {
      r.R.success = "close to this value (solved numerically at tolerance 0.00012)";
      if (o.h > 0 && o.designPrior !== "conditional") {
        var o0 = {}; for (var k0 in o) o0[k0] = o[k0]; o0.h = 0;
        var s0 = api.sampleSize("success", zo, power, o0);
        r.R.successC = s0.c; r.R.powerAtR = s0.c === null ? null : api.powerReplicationSuccess(zo, s0.c, o);
        r.R.success = s0.c === null ? "NA or Inf (computed for h = 0)" : "about " + Number(s0.c.toPrecision(4)) + " (computed for h = 0)";
        r.notes.push("With the controlled threshold, sampleSizeReplicationSuccess() passes the request to a numerical routine without the heterogeneity h, so R returns the size for h = 0" + (s0.c === null ? "" : " (about " + Number(s0.c.toPrecision(4)) + "). At that size the power with h = " + o.h + " is " + (r.R.powerAtR * 100).toFixed(1) + "%, not " + (power * 100) + "% (R's own powerReplicationSuccess() says the same)") + ". The size shown here uses h.");
      }
      r.notes.push("Controlled threshold: R finds it with uniroot() at the default tolerance (0.00012 on the p scale), so R's threshold, and the power and size that follow from it, differ slightly from the exact values shown here.");
    }
    if (r.significance.note) r.notes.push("Significance: " + r.significance.note);
    if (r.success.note && !(Math.abs(zo) <= r.zScepticalAtSize)) r.notes.push("Replication success: " + r.success.note);
    // at a planned relative sample size
    if (input.c !== undefined && input.c !== null) {
      var c = input.c, zS = api.zSceptical(o.level, o.alternative, o.type, c);
      r.planned = { c: c, n: r.n === null ? null : Math.ceil(c * r.n - 1e-9), powerSignificance: api.powerSignificance(zo, c, o), powerSuccess: api.powerReplicationSuccess(zo, c, o, zS),
        effectSignificance: api.effectSizeSignificance(zo, c, o), effectSuccess: api.effectSizeReplicationSuccess(zo, c, o, zS), levelSceptical: pOfZ(zS, o.alternative), zSceptical: zS };
    } else r.planned = null;
    return r;
  };

  api.rCode = function (r) {
    var o = r.options, q = function (s) { return '"' + s + '"'; }, L = [];
    var common = "level = " + o.level + ", alternative = " + q(o.alternative) + ", designPrior = " + q(o.designPrior) + ", shrinkage = " + o.shrinkage + ", h = " + o.h;
    L.push("library(ReplicationSuccess)   # version 1.3.3 was used for the check");
    L.push("zo <- " + r.zo + "               # z value of the original study");
    L.push("# relative sample size c = n_replication / n_original for a power of " + r.power);
    L.push("c.sig <- sampleSizeSignificance(zo = zo, power = " + r.power + ", " + common + ")");
    L.push("c.rs  <- sampleSizeReplicationSuccess(zo = zo, power = " + r.power + ", " + common + ", type = " + q(o.type) + ")");
    L.push("c(significance = c.sig, replication.success = c.rs)");
    L.push("# put the sizes back into the power");
    L.push("powerSignificance(zo = zo, c = c.sig, " + common + ")");
    L.push("powerReplicationSuccess(zo = zo, c = c.rs, " + common + ", type = " + q(o.type) + ")");
    if (r.planned) { var c = r.planned.c;
      L.push("# at a planned relative sample size of " + c);
      L.push("powerSignificance(zo = zo, c = " + c + ", " + common + ")");
      L.push("powerReplicationSuccess(zo = zo, c = " + c + ", " + common + ", type = " + q(o.type) + ")");
      L.push("levelSceptical(level = " + o.level + ", c = " + c + ", alternative = " + q(o.alternative) + ", type = " + q(o.type) + ")   # threshold for the sceptical p-value");
      L.push("effectSizeSignificance(zo = zo, c = " + c + ", level = " + o.level + ", alternative = " + q(o.alternative) + ")");
      L.push("effectSizeReplicationSuccess(zo = zo, c = " + c + ", level = " + o.level + ", alternative = " + q(o.alternative) + ", type = " + q(o.type) + ")"); }
    if (r.power === 0.5) L.push("# note: at power = 0.5 sampleSizeReplicationSuccess() can return NaN (\"NaNs produced\"); try power = 0.5 + 1e-9");
    if (o.type === "controlled" && o.h > 0 && o.designPrior !== "conditional") L.push("# note: with type = \"controlled\" the h argument is not used by sampleSizeReplicationSuccess(); compare the power lines above");
    return L.join("\n");
  };
  api.csv = function (r) {
    var o = r.options, L = ["section,item,value"], v = function (x) { return x === null || x === undefined || x !== x ? "" : x; }, row = function (s, i, x) { L.push(s + ',"' + i + '",' + v(x)); };
    row("input", "z value of the original study", r.zo); row("input", "target power", r.power); row("input", "level", o.level); L.push('input,"alternative",' + o.alternative); L.push('input,"design prior",' + o.designPrior);
    row("input", "shrinkage (as used; EB computes its own)", r.design.shrinkage); row("input", "heterogeneity h", o.h); L.push('input,"threshold for the sceptical p-value",' + o.type); row("input", "sample size of the original study", r.n);
    [["significance", r.significance], ["replication success", r.success]].forEach(function (p) { row(p[0], "relative sample size c", p[1].c); row(p[0], "power at c", p[1].power); row(p[0], "sample size of the replication", p[1].n); row(p[0], "largest power when the target is not reached", p[1].maxPower); row(p[0], "relative sample size of the largest power", p[1].maxAt); });
    row("replication success", "threshold for the sceptical p-value at c", r.levelScepticalAtSize);
    if (r.planned) { row("planned size", "relative sample size c", r.planned.c); row("planned size", "sample size of the replication", r.planned.n); row("planned size", "power for significance", r.planned.powerSignificance); row("planned size", "power for replication success", r.planned.powerSuccess);
      row("planned size", "threshold for the sceptical p-value", r.planned.levelSceptical); row("planned size", "smallest relative effect estimate for significance", r.planned.effectSignificance); row("planned size", "smallest relative effect estimate for replication success", r.planned.effectSuccess); }
    return L.join("\n") + "\n";
  };

  // ---- the panel ----
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  api.readNumber = function (text, name, optional) {
    var t = String(text).trim();
    if (t === "") { if (optional) return null; refuse(name + " is empty."); }
    if (/^[+-]?\d+,\d+$/.test(t)) refuse(name + ': write "' + t + '" with a decimal point, not a comma.');
    if (!NUM.test(t)) refuse(name + ' ("' + t + '") is not a plain number.');
    var x = Number(t); if (!isFinite(x)) refuse(name + " is out of range.");
    return x;
  };
  function sig(x, n) { if (x === null || x === undefined || x !== x) return "not available"; var a = Math.abs(x); if (a !== 0 && (a < 1e-4 || a >= 1e7)) return x.toExponential((n || 4) - 1); return String(Number(x.toPrecision(n || 4))); }
  function pct(x) { return x === null || x !== x ? "not available" : (x * 100).toFixed(x > 0.9995 || x < 0.0005 ? 3 : 1) + "%"; }
  function mount() {
    var doc = global.document, host = doc.getElementById("alm-repldesign");
    if (!host || typeof host.getAttribute !== "function" || host.getAttribute("data-mounted")) return;   // a test harness may hand out stub elements
    host.setAttribute("data-mounted", "1");
    host.innerHTML =
      '<h2 id="rd-title">Design of a replication study</h2>' +
      '<p class="hint" id="rd-intro">How large a replication of a single study must be, relative to the original (c = n of the replication / n of the original), to reach a chosen power, for two definitions of success: a significant replication, and replication success by the sceptical p-value (Held 2020). Same model and options as <code>sampleSizeSignificance()</code>, <code>sampleSizeReplicationSuccess()</code>, <code>powerSignificance()</code> and <code>powerReplicationSuccess()</code> of the R package ReplicationSuccess. This panel has its own inputs; the analysis of credibility above is not changed by it.</p>' +
      '<div class="rd-grid">' +
      '<label><span class="lbl">z value of the original study (estimate / SE)</span><input type="text" id="rd-zo" value="2.5" inputmode="decimal" autocomplete="off"></label>' +
      '<label><span class="lbl">Target power</span><input type="text" id="rd-power" value="0.8" inputmode="decimal" autocomplete="off"></label>' +
      '<label><span class="lbl">Level</span><input type="text" id="rd-level" value="0.025" inputmode="decimal" autocomplete="off"></label>' +
      '<label><span class="lbl">Alternative</span><select id="rd-alt"><option value="one.sided">One-sided (in the direction of the original)</option><option value="two.sided">Two-sided</option></select></label>' +
      '<label><span class="lbl">Design prior</span><select id="rd-prior"><option value="conditional">Conditional: the original estimate is the truth</option><option value="predictive">Predictive: allows for the uncertainty of the original estimate</option><option value="EB">Empirical Bayes: predictive with data-based shrinkage</option></select></label>' +
      '<label><span class="lbl">Shrinkage of the original estimate (0 to below 1)</span><input type="text" id="rd-shrink" value="0" inputmode="decimal" autocomplete="off" aria-describedby="rd-shrink-hint"><span class="hint" id="rd-shrink-hint">Not used with empirical Bayes, which computes its own.</span></label>' +
      '<label><span class="lbl">Heterogeneity h (between-study variance / variance of the original estimate)</span><input type="text" id="rd-h" value="0" inputmode="decimal" autocomplete="off" aria-describedby="rd-h-hint"><span class="hint" id="rd-h-hint">Not used with the conditional design prior.</span></label>' +
      '<label><span class="lbl">Threshold for the sceptical p-value</span><select id="rd-type"><option value="golden">Golden (default of the R package)</option><option value="nominal">Nominal (the level itself)</option><option value="controlled">Controlled (type I error rate of level squared)</option></select></label>' +
      '<label><span class="lbl">Planned relative sample size c (optional)</span><input type="text" id="rd-c" value="1" inputmode="decimal" autocomplete="off"></label>' +
      '<label><span class="lbl">Sample size of the original study (optional)</span><input type="text" id="rd-n" value="" inputmode="decimal" autocomplete="off"></label>' +
      '</div>' +
      '<div class="rd-actions"><button type="button" id="rd-from-page">Use z of the estimate at the top of the page</button> <button type="button" id="rd-run" class="primary">Calculate sample size</button> <button type="button" id="rd-csv" disabled>Download design results (CSV)</button></div>' +
      '<p id="rd-status" role="status" aria-live="polite" class="hint">Not calculated.</p>' +
      '<div id="rd-out" hidden>' +
      '<div style="overflow-x:auto"><table id="rd-table"><caption style="text-align:left">Relative sample size for the target power</caption><thead><tr><th scope="col">Success means</th><th scope="col">Relative sample size c</th><th scope="col">Replication sample size</th><th scope="col">Power at this c</th><th scope="col">R package returns</th></tr></thead><tbody id="rd-body"></tbody></table></div>' +
      '<div style="overflow-x:auto" id="rd-planned-wrap"><table id="rd-ptable"><caption style="text-align:left" id="rd-pcap">At the planned relative sample size</caption><tbody id="rd-pbody"></tbody></table></div>' +
      '<figure style="margin:0.6rem 0"><svg id="rd-svg" role="img" aria-labelledby="rd-cap" viewBox="0 0 600 330" style="width:100%;height:auto;max-width:720px"></svg><figcaption id="rd-cap" class="hint"></figcaption></figure>' +
      '<div class="note" id="rd-notes" hidden></div>' +
      '<details><summary>Equivalent R code (ReplicationSuccess)</summary><pre id="rd-rcode" style="white-space:pre-wrap;overflow-x:auto;font-size:.8rem"></pre></details>' +
      '</div>';
    var $ = function (id) { return doc.getElementById(id); }, ids = ["rd-zo", "rd-power", "rd-level", "rd-alt", "rd-prior", "rd-shrink", "rd-h", "rd-type", "rd-c", "rd-n"], status = $("rd-status"), out = $("rd-out"), csvB = $("rd-csv");
    var NS = "http://www.w3.org/2000/svg", last = null, key = null;
    function sv(tag, attrs, text) { var e = doc.createElementNS(NS, tag); for (var k2 in attrs) e.setAttribute(k2, attrs[k2]); if (text !== undefined) e.textContent = text; return e; }
    function currentKey() { return ids.map(function (i) { return $(i).value; }).join("\u0001"); }
    function clear(msg) { last = null; key = null; out.hidden = true; csvB.disabled = true; status.textContent = msg; }
    function cell(tr, k2, v, text, tag) { var td = doc.createElement(tag || "td"); if (tag === "th") { td.scope = "row"; td.style.textTransform = "none"; } if (k2) td.setAttribute("data-key", k2); if (finite(v)) td.setAttribute("data-value", String(v)); td.textContent = text; tr.append(td); return td; }
    function draw(r) {
      var svg = $("rd-svg"), W = 600, H = 330, M = { l: 52, r: 16, t: 14, b: 62 }, o = r.options, i;
      var marks = [r.significance.c, r.success.c, r.planned ? r.planned.c : null].filter(function (x) { return x !== null; });
      var lo = Math.min.apply(null, marks.concat([0.1])) / 2, hi = Math.max.apply(null, marks.concat([10])) * 2; lo = Math.max(lo, 1e-6); hi = Math.min(hi, 1e6);
      var l0 = Math.log10(lo), l1 = Math.log10(hi), sx = function (c) { return M.l + (Math.log10(c) - l0) / (l1 - l0) * (W - M.l - M.r); }, sy = function (p) { return H - M.b - p * (H - M.t - M.b); };
      svg.replaceChildren(sv("title", {}, "Power against the relative sample size"));
      svg.append(sv("rect", { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: "none", stroke: "currentColor" }));
      for (i = 0; i <= 5; i++) { var p = i / 5; svg.append(sv("line", { x1: M.l - 5, x2: M.l, y1: sy(p), y2: sy(p), stroke: "currentColor" })); svg.append(sv("text", { x: M.l - 8, y: sy(p) + 3.5, "text-anchor": "end", "font-size": "10", fill: "currentColor" }, (p * 100) + "%")); }
      for (i = Math.ceil(l0 - 1e-9); i <= Math.floor(l1 + 1e-9); i++) { var cx = Math.pow(10, i); svg.append(sv("line", { x1: sx(cx), x2: sx(cx), y1: H - M.b, y2: H - M.b + 5, stroke: "currentColor" })); svg.append(sv("text", { x: sx(cx), y: H - M.b + 17, "text-anchor": "middle", "font-size": "10", fill: "currentColor" }, i >= 0 ? String(cx) : cx.toFixed(-i))); }
      svg.append(sv("text", { x: (M.l + W - M.r) / 2, y: H - M.b + 32, "text-anchor": "middle", "font-size": "12", fill: "currentColor" }, "Relative sample size c (log scale)"));
      svg.append(sv("text", { x: 13, y: (M.t + H - M.b) / 2, "text-anchor": "middle", "font-size": "12", fill: "currentColor", transform: "rotate(-90 13 " + (M.t + H - M.b) / 2 + ")" }, "Power"));
      svg.append(sv("line", { x1: M.l, x2: W - M.r, y1: sy(r.power), y2: sy(r.power), stroke: "currentColor", "stroke-dasharray": "2 3", "data-line": "target", "data-value": String(r.power) }));
      var line = function (kind, dash, name) { var cv = api.curve(kind, r.zo, o), pts = [], j; for (j = 0; j < cv.c.length; j++) if (cv.c[j] >= lo && cv.c[j] <= hi) pts.push(sx(cv.c[j]).toFixed(2) + "," + sy(cv.power[j]).toFixed(2));
        svg.append(sv("polyline", { points: pts.join(" "), fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-dasharray": dash, "data-curve": name, "data-points": String(pts.length) })); };
      line("significance", "", "significance"); line("success", "7 4", "success");
      [["significance", r.significance], ["success", r.success]].forEach(function (m) { if (m[1].c !== null && m[1].c >= lo && m[1].c <= hi) svg.append(sv("circle", { cx: sx(m[1].c).toFixed(2), cy: sy(m[1].power).toFixed(2), r: "4.5", fill: m[0] === "success" ? "none" : "currentColor", stroke: "currentColor", "stroke-width": "1.5", "data-mark": m[0], "data-c": String(m[1].c), "data-power": String(m[1].power) })); });
      if (r.planned && r.planned.c >= lo && r.planned.c <= hi) svg.append(sv("line", { x1: sx(r.planned.c), x2: sx(r.planned.c), y1: M.t, y2: H - M.b, stroke: "currentColor", "stroke-opacity": "0.5", "data-line": "planned" }));
      svg.append(sv("line", { x1: M.l, x2: M.l + 30, y1: H - 12, y2: H - 12, stroke: "currentColor", "stroke-width": "2" })); svg.append(sv("text", { x: M.l + 36, y: H - 8.5, "font-size": "11", fill: "currentColor" }, "significance"));
      svg.append(sv("line", { x1: M.l + 130, x2: M.l + 160, y1: H - 12, y2: H - 12, stroke: "currentColor", "stroke-width": "2", "stroke-dasharray": "7 4" })); svg.append(sv("text", { x: M.l + 166, y: H - 8.5, "font-size": "11", fill: "currentColor" }, "replication success (sceptical p-value)"));
      $("rd-cap").textContent = "Power of the replication against its relative sample size, for an original z value of " + r.zo + " (" + o.designPrior + " design prior). Solid line: power for a significant replication; dashed line: power for replication success. Dotted horizontal line: the target power of " + pct(r.power) + ". Filled and open circles: the smallest relative sample sizes that reach it" + (r.planned ? "; vertical line: the planned size" : "") + ".";
    }
    function calculate() {
      var r, inp;
      key = currentKey();
      try {
        inp = { zo: api.readNumber($("rd-zo").value, "The z value of the original study"), power: api.readNumber($("rd-power").value, "The target power"), level: api.readNumber($("rd-level").value, "The level"),
          alternative: $("rd-alt").value, designPrior: $("rd-prior").value, shrinkage: api.readNumber($("rd-shrink").value, "The shrinkage"), h: api.readNumber($("rd-h").value, "The heterogeneity h"), type: $("rd-type").value,
          c: api.readNumber($("rd-c").value, "The planned relative sample size", true), n: api.readNumber($("rd-n").value, "The sample size of the original study", true) };
        r = api.analyse(inp);
      } catch (e) { clear("Not calculated: " + (e.refusal ? e.message : "unexpected error (" + e.message + ").")); return null; }
      last = r;
      var body = $("rd-body"); body.replaceChildren();
      [["sig", "A significant replication (p ≤ " + r.options.level + ", " + (r.options.alternative === "two.sided" ? "two-sided" : "one-sided") + ")", r.significance, r.R.significance],
       ["rs", "Replication success (sceptical p-value ≤ " + sig(r.levelScepticalAtSize) + ", " + r.options.type + " threshold)", r.success, r.R.success]].forEach(function (x) {
        var tr = doc.createElement("tr"), m = x[2]; cell(tr, null, null, x[1], "th");
        cell(tr, x[0] + ".c", m.c, m.c === null ? "not reachable (largest power " + pct(m.maxPower) + " at c = " + sig(m.maxAt) + ")" : sig(m.c, 5)).className = "big";
        cell(tr, x[0] + ".n", m.n, m.n === null ? (m.c === null ? "" : "enter the original sample size") : String(m.n));
        cell(tr, x[0] + ".power", m.power, m.c === null ? "" : pct(m.power));
        cell(tr, x[0] + ".r", x[0] === "rs" && finite(r.R.successC) ? r.R.successC : null, m.c === null && x[3] === "same value" ? "NaN" : x[3]); body.append(tr); });
      var pb = $("rd-pbody"); pb.replaceChildren(); $("rd-planned-wrap").hidden = !r.planned;
      if (r.planned) { var P = r.planned, prow = function (k2, label, v, text) { var tr = doc.createElement("tr"); cell(tr, null, null, label, "th"); cell(tr, k2, v, text); pb.append(tr); };
        $("rd-pcap").textContent = "At the planned relative sample size c = " + sig(P.c) + (P.n !== null ? " (replication sample size " + P.n + ")" : "");
        prow("planned.powerSig", "Power for a significant replication", P.powerSignificance, pct(P.powerSignificance)); prow("planned.powerRS", "Power for replication success", P.powerSuccess, pct(P.powerSuccess));
        prow("planned.level", "Threshold for the sceptical p-value (" + r.options.type + ")", P.levelSceptical, sig(P.levelSceptical));
        prow("planned.dSig", "Smallest replication estimate, relative to the original, that is significant", P.effectSignificance, sig(P.effectSignificance));
        prow("planned.dRS", "Smallest replication estimate, relative to the original, that gives replication success", P.effectSuccess, P.effectSuccess === null ? "not possible at this threshold" : sig(P.effectSuccess)); }
      draw(r);
      var notes = $("rd-notes"); notes.replaceChildren(); r.notes.forEach(function (t) { var p = doc.createElement("p"); p.style.margin = "0.2rem 0"; p.textContent = t; notes.append(p); }); notes.hidden = !r.notes.length;
      $("rd-rcode").textContent = api.rCode(r);
      out.hidden = false; csvB.disabled = false; status.textContent = "Calculated for z = " + r.zo + ", power " + pct(r.power) + ".";
      return r;
    }
    $("rd-run").addEventListener("click", calculate);
    $("rd-from-page").addEventListener("click", function () {
      try {
        var est = api.readNumber($("est").value, "The estimate at the top of the page"), lo = api.readNumber($("lo").value, "The lower limit at the top of the page"), hi = api.readNumber($("hi").value, "The upper limit at the top of the page");
        if ($("scale").value === "ratio") { if (!(est > 0 && lo > 0 && hi > 0)) refuse("A ratio and its limits must be positive."); est = Math.log(est); lo = Math.log(lo); hi = Math.log(hi); }
        if (!(hi > lo)) refuse("The upper limit at the top of the page must be above the lower limit.");
        var z = est / ((hi - lo) / (2 * qUpper(0.025)));
        $("rd-zo").value = String(Number(z.toPrecision(6))); clear("z value taken from the estimate and its 95% interval at the top of the page. Not calculated.");
      } catch (e) { status.textContent = e.refusal ? e.message : "Could not read the estimate at the top of the page."; }
    });
    ids.forEach(function (i) { var el = $(i); el.addEventListener(el.tagName === "SELECT" ? "change" : "input", function () { if (key !== null && key !== currentKey()) clear("Not calculated for the current input."); }); });
    csvB.addEventListener("click", function () {
      if (!last || key !== currentKey()) { clear("Not calculated for the current input."); return; }
      var url = global.URL.createObjectURL(new global.Blob([api.csv(last)], { type: "text/csv" })), a = doc.createElement("a"); a.href = url; a.download = "replication-design.csv"; doc.body.appendChild(a); a.click(); a.remove(); global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 0);
    });
    api.panel = { calculate: calculate, last: function () { return last; } };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmReplDesign = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);
