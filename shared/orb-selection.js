/* orb-selection.js: how much could known-but-unreported results change a pooled effect?
 *
 * Selection likelihood for outcome reporting bias with the sample sizes of the unreported studies:
 *   Saracini & Held, Stat Med 2025;44(28-30):e70238, doi 10.1002/sim.70238 (equations 7-13), building on Copas et al.
 *   loglik(mu, tau2) = sum_reported log N(y; mu, s2 + tau2) + sum_unreported log Integral N(y; mu, s2 + tau2) (1 - w(p)) dy
 * w(p) is the assumed chance that a result with one-sided p-value p is reported; s of an unreported study is imputed
 * as 1 / sqrt(k n), k = sum(1/s_i^2) / sum(n_i) over reported studies (equations 12-13).
 * Maximum likelihood for (mu, tau); profile-likelihood 95% interval for mu.
 * bound(): Copas-Jackson bound as in metasens::orbbound (uses the number of missing studies, not their size).
 * These are what-if answers under an assumed reporting mechanism, not corrected truths. Checked against R in
 * validation/b12-orb-missing/. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./ma-core.js"));
  else root.OrbSelection = factory(root.AlmMaCore);
})(typeof self !== "undefined" ? self : this, function (MaCore) {
  "use strict";
  var ALPHA = 0.05, ZA = 1.6448536269514722, Z975 = 1.959963984540054, HALF_CHISQ = 1.920729410347062;
  var LOG_SQRT_2PI = 0.9189385332046727;

  function need(ok, msg) { if (!ok) throw new RangeError(msg); }

  /* log of the standard normal lower tail: continued fraction in the tail, series near the centre. */
  function logPhi(x) {
    var a = Math.abs(x), i, t, s, f;
    if (a < 3) {
      for (t = a, s = a, i = 1; Math.abs(t) > 1e-17 * Math.abs(s) && i < 200; i++) { t *= a * a / (2 * i + 1); s += t; }
      f = s * Math.exp(-a * a / 2 - LOG_SQRT_2PI);
      return Math.log(x < 0 ? 0.5 - f : 0.5 + f);
    }
    for (f = a, i = 120; i >= 1; i--) f = a + i / f;
    var logTail = -a * a / 2 - LOG_SQRT_2PI - Math.log(f);
    return x < 0 ? logTail : Math.log1p(-Math.exp(logTail));
  }

  var W = { // chance of reporting, by one-sided p (benefit direction)
    strict: function (p) { return p <= ALPHA ? 1 : 0; },
    mild: function (p) { return p <= ALPHA ? 1 : Math.pow(p / ALPHA, -3); },
    severe: function (p) { return p <= ALPHA ? 1 - Math.pow(p / ALPHA, 3) : 0; },
    smooth: function (p) { return Math.exp(-4 * Math.pow(p, 1.5)); }
  };

  function gauss(n) {
    var x = [], w = [], i, j, z, p0, p1, p2, d;
    for (i = 0; i < n; i++) {
      z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5));
      do { for (p0 = 1, p1 = 0, j = 0; j < n; j++) { p2 = p1; p1 = p0; p0 = ((2 * j + 1) * z * p1 - j * p2) / (j + 1); }
        d = n * (z * p0 - p1) / (z * z - 1); p2 = p0 / d; z -= p2; } while (Math.abs(p2) > 1e-15);
      x.push(z); w.push(2 / ((1 - z * z) * d * d));
    }
    return { x: x, w: w };
  }
  /* 1 - w depends on y only through y / s, so one table of nodes in that unit serves every study. Beyond +-8 it is
   * constant to double precision and the remaining tail is a normal probability. */
  var TABLE = {};
  function table(sel) {
    if (TABLE[sel]) return TABLE[sel];
    var g = gauss(10), z = [], q = [], cuts = [-8, ZA, 8.5], a, b, m, i, j, h, u;
    for (i = 0; i < 2; i++) for (m = Math.ceil(cuts[i + 1] - cuts[i]), h = (cuts[i + 1] - cuts[i]) / m, j = 0; j < m; j++) {
      a = cuts[i] + j * h; b = a + h;
      for (u = 0; u < 10; u++) {
        var x = (a + b) / 2 + h / 2 * g.x[u], v = 1 - W[sel](Math.exp(logPhi(-x)));
        if (v > 0) { z.push(x); q.push(v * h / 2 * g.w[u]); }
      }
    }
    return (TABLE[sel] = { z: z, q: q, left: 1 - W[sel](1) });
  }

  function logUnreported(mu, tau2, su, sel) {
    var out = 0, i, j, sd, t = sel === "strict" ? null : table(sel), sum, r;
    for (i = 0; i < su.length; i++) {
      sd = Math.sqrt(su[i] * su[i] + tau2);
      if (!t) { out += logPhi((ZA * su[i] - mu) / sd); continue; }
      sum = 0;
      for (j = 0; j < t.z.length; j++) { r = (su[i] * t.z[j] - mu) / sd; sum += t.q[j] * Math.exp(-0.5 * r * r); }
      sum = sum * su[i] / sd * Math.exp(-LOG_SQRT_2PI) + t.left * Math.exp(logPhi((-8 * su[i] - mu) / sd));
      out += Math.log(sum);
    }
    return out;
  }

  function golden(f, a, b, tol) { // maximiser of f on [a, b]
    var R = 0.6180339887498949, c = b - R * (b - a), d = a + R * (b - a), fc = f(c), fd = f(d);
    while (b - a > tol) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - R * (b - a); fc = f(c); }
      else { a = c; c = d; fc = fd; d = a + R * (b - a); fd = f(d); }
    }
    return (a + b) / 2;
  }
  function gridMax(f, a, b, n, tol) {
    var i, v, best = -Infinity, at = a, h = (b - a) / n;
    for (i = 0; i <= n; i++) { v = f(a + i * h); if (v > best) { best = v; at = a + i * h; } }
    return golden(f, Math.max(a, at - h), Math.min(b, at + h), tol);
  }

  function fit(o) {
    var y = o.y, s = o.s, su = o.su, sel = o.selection, k = y.length;
    need(W[sel], "unknown reporting assumption");
    var ymin = Math.min.apply(null, y), ymax = Math.max.apply(null, y), smax = Math.max.apply(null, s);
    var top = 4 * (ymax - ymin + smax), root4 = Math.sqrt(top);
    function ll(mu, tau) {
      var t2 = tau * tau, r = -k * LOG_SQRT_2PI, v, i;
      for (i = 0; i < k; i++) { v = s[i] * s[i] + t2; r -= 0.5 * (Math.log(v) + (y[i] - mu) * (y[i] - mu) / v); }
      return su.length ? r + logUnreported(mu, t2, su, sel) : r;
    }
    function prof(mu) { // tau on a square-root grid: denser near zero
      var u = gridMax(function (x) { return ll(mu, x * x); }, 0, root4, 14, 1e-5 * root4), at0 = ll(mu, 0), v = ll(mu, u * u);
      return at0 >= v ? { v: at0, tau: 0 } : { v: v, tau: u * u };
    }
    var lo = ymin - 3 * smax - 2 * (ymax - ymin), hi = ymax + smax;
    var mu = gridMax(function (m) { return prof(m).v; }, lo, hi, 16, 1e-6 * (hi - lo)), p = prof(mu);
    function side(dir) {
      var a = mu, step = smax / 2, b = mu + dir * step, i, m;
      for (i = 0; prof(b).v > p.v - HALF_CHISQ; i++) { a = b; step *= 1.5; b += dir * step; if (i > 60) return dir * Infinity; }
      for (i = 0; i < 40 && Math.abs(b - a) > 1e-7 * smax; i++) { m = (a + b) / 2; if (prof(m).v > p.v - HALF_CHISQ) a = m; else b = m; }
      return (a + b) / 2;
    }
    return { mu: mu, tau: p.tau, lo: side(-1), hi: side(1), logLik: p.v };
  }

  function imputeSE(s, n, un) {
    var k = s.reduce(function (a, x) { return a + 1 / (x * x); }, 0) / n.reduce(function (a, x) { return a + x; }, 0);
    return un.map(function (m) { return 1 / Math.sqrt(k * m); });
  }

  /* inverse normal by bisection on logPhi: only one value is needed */
  function qnorm(p) { var a = -40, b = 40, m, i, t = Math.log(p); for (i = 0; i < 100; i++) { m = (a + b) / 2; if (logPhi(m) < t) a = m; else b = m; } return (a + b) / 2; }

  function bound(o) {
    var k = o.y.length, f = MaCore.pool(o.y, o.s.map(function (x) { return x * x; }), { method: "REML" });
    var q = qnorm(k / (k + o.kSuspect)), a = 0, b = 0;
    o.s.forEach(function (x) { var v = x * x + f.tau2; a += 1 / Math.sqrt(v); b += 1 / v; });
    var shift = -(k + o.kSuspect) / k * Math.exp(-q * q / 2 - LOG_SQRT_2PI) * a / b, se = Math.sqrt(1 / b);
    return { mu: f.mu + shift, lo: f.mu + shift - Z975 * se, hi: f.mu + shift + Z975 * se, tau: Math.sqrt(f.tau2) };
  }

  var LABEL = {
    naive: "Reported studies only", mild: "Non-significant results sometimes reported", strict: "Only significant results reported",
    severe: "Only clearly significant results reported", bound: "Copas-Jackson bound (counts missing studies, ignores their size)"
  };

  function check(o) {
    need(o.benefit === "positive" || o.benefit === "negative", "choose the direction of benefit");
    need(o.reported && o.reported.length >= 2, "at least two reported studies are needed");
    need(o.unreported && o.unreported.length >= 1, "list at least one unreported study");
    o.reported.forEach(function (r) {
      need(isFinite(r.y), "every effect must be a number");
      need(r.se > 0 && isFinite(r.se), "every standard error must be a positive number");
      need(r.n > 0 && isFinite(r.n), "every sample size must be a positive number");
    });
    o.unreported.forEach(function (n) { need(n > 0 && isFinite(n), "every sample size must be a positive number"); });
  }

  function analyse(o) {
    check(o);
    var g = o.benefit === "positive" ? 1 : -1;
    var y = o.reported.map(function (r) { return g * r.y; }), s = o.reported.map(function (r) { return r.se; });
    var su = imputeSE(s, o.reported.map(function (r) { return r.n; }), o.unreported);
    function row(key, f) {
      return { key: key, label: LABEL[key], mu: g * f.mu, lo: g > 0 ? f.lo : -f.hi, hi: g > 0 ? f.hi : -f.lo, tau: f.tau,
        excludesNull: f.lo > 0 || f.hi < 0 };
    }
    var rows = [row("naive", fit({ y: y, s: s, su: [], selection: "strict" }))];
    ["mild", "strict", "severe"].forEach(function (k) { rows.push(row(k, fit({ y: y, s: s, su: su, selection: k }))); });
    rows.push(row("bound", bound({ y: y, s: s, kSuspect: su.length })));
    var sum = function (a) { return a.reduce(function (p, x) { return p + x; }, 0); }, nu = sum(o.unreported);
    return { rows: rows, su: su, missingShare: nu / (nu + sum(o.reported.map(function (r) { return r.n; }))),
      changes: rows.slice(1, 4).filter(function (r) { return r.excludesNull !== rows[0].excludesNull; }).length };
  }

  function rScript(o) {
    check(o);
    var c = function (a) { return "c(" + a.join(", ") + ")"; }, g = o.benefit === "positive" ? "" : "-";
    return [
      "# Outcome reporting bias what-if (base R): only significant results reported, known sample sizes",
      "y  <- " + g + c(o.reported.map(function (r) { return r.y; })) + "   # positive = benefit",
      "s  <- " + c(o.reported.map(function (r) { return r.se; })),
      "n  <- " + c(o.reported.map(function (r) { return r.n; })),
      "un <- " + c(o.unreported) + "   # sample sizes of studies that did not report the outcome",
      "su <- 1 / sqrt(sum(s^-2) / sum(n) * un)",
      "ll <- function(mu, tau) sum(dnorm(y, mu, sqrt(s^2 + tau^2), log = TRUE)) +",
      "  sum(pnorm((qnorm(.95) * su - mu) / sqrt(su^2 + tau^2), log.p = TRUE))",
      "prof <- function(mu) max(ll(mu, 0), optimize(function(t) ll(mu, t), c(0, 4 * (diff(range(y)) + max(s))), maximum = TRUE, tol = 1e-9)$objective)",
      "est  <- optimize(prof, c(min(y) - 3 * max(s) - 2 * diff(range(y)), max(y) + max(s)), maximum = TRUE, tol = 1e-9)",
      "h    <- function(m) prof(m) - est$objective + qchisq(.95, 1) / 2",
      "b    <- 20 * max(s) + diff(range(y))",
      "c(estimate = est$maximum, lower = uniroot(h, c(est$maximum - b, est$maximum))$root, upper = uniroot(h, c(est$maximum, est$maximum + b))$root)" +
        (g ? "   # multiply by -1 to return to the entered direction" : ""),
      "# Bound that uses only the number of missing studies: metasens::orbbound(meta::metagen(y, s), k.suspect = length(un), left = TRUE)"
    ].join("\n") + "\n";
  }

  return { LABEL: LABEL, W: W, logPhi: logPhi, imputeSE: imputeSE, fit: fit, bound: bound, analyse: analyse, rScript: rScript };
});
