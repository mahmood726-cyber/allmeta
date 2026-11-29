/* p-curve/pcurve-ext.js - engine of the statistics input mode, the binomial tests and the power estimate (no DOM).
 *
 * Appended to window.PCurveEngine by PCurveExtEngine.install(engine), called by the page's inline script.
 * Definitions: P25 pre-registration addendum 2, sections 2, 3 and 5 (as the dmetar port of app 4.052; every
 * half-curve binomial quantity is an allmeta extension that is in no source). Written from the formulas there and
 * from the published algorithms named below; no code of dmetar, puniform or R is included.
 *
 * Distributions. Central tails: the beta and gamma probability functions by Loader's (2000) deviance form
 * exp(-bd0 - stirling errors), so there is no cancellation of large logarithms at large df; the continued fraction of
 * DiDonato & Morris (1992) for the smaller beta tail and Legendre's (or the power series) for the gamma tails.
 * Noncentral upper tails: Poisson(lambda/2) mixture of central upper tails. The central tails obey
 *   U(j+1) = U(j) + increment(j), increments positive, so the whole sum is of positive terms (no cancellation).
 *   Where the first central tail underflows the same recurrence runs on scaled tails (ncSumFar).
 * The argument of an F tail is carried as ln(df1 F/df2): no overflow, and no loss near 0 or 1.
 */
(function (global) {
  "use strict";
  var LN_SQRT_2PI = 0.918938533204672741780329736406, SQRT_2PI = Math.sqrt(2 * Math.PI);
  var EPS_PP = 2.2e-16;                          // pp bound of the app; its complement as a double is 2^-52
  var Q_MIN = 1 - (1 - EPS_PP);                  // 2^-52
  var LAMBDA_MAX = 1e9, MAX_LINES = 5000, DF_MAX = 1000000, DF2_INF = 1e15;
  var FAR = 1e-280, SHIFT = 600;                 // far tails: see ncSumFar
  var core = null;                               // { pnormR, qnormR, pchiUpper, puniformP } of the page

  // ---------------------------------------------------------------- Loader (2000) pieces
  // ln Gamma(z+1) - [(z + 1/2) ln z - z + ln sqrt(2 pi)], z > 0
  function stirlerr(z) {
    var s = 0;
    while (z < 15) { s += (z + 0.5) * Math.log1p(1 / z) - 1; z += 1; }
    var w = 1 / (z * z);
    return s + (1 / 12 - w * (1 / 360 - w * (1 / 1260 - w * (1 / 1680 - w * (1 / 1188 - w * (691 / 360360 - w / 156)))))) / z;
  }
  // x ln(x/m) + m - x, given d = x - m (accurate) and lnm = ln m
  function bd0(x, m, d, lnm) {
    if (Math.abs(d) < 0.1 * (x + m)) {
      var v = d / (x + m), s = d * v, ej = 2 * x * v, v2 = v * v;
      for (var j = 1; j < 1000; j++) { ej *= v2; var t = s + ej / (2 * j + 1); if (t === s) break; s = t; }
      return s;
    }
    return x * (Math.log(x) - lnm) + m - x;
  }

  // ---------------------------------------------------------------- central beta tails at r = x/(1-x) = exp(lnr)
  // I_x(a,b) / [x^a y^b / B(a,b)] as 1/CF, lam = a y - b x (DiDonato & Morris 1992)
  function betaCF(a, b, x, lam) {
    var f = a * (lam + 1) / (a + 1), TINY = 1e-300;
    if (Math.abs(f) < TINY) f = TINY;
    var C = f, D = 0;
    for (var m = 1; m <= 200000; m++) {
      var q = a + 2 * m - 1;
      var an = (a + m - 1) * (a + b + m - 1) * m * (b - m) * x * x / (q * q);
      var bn = m + m * (b - m) * x / q + (a + m) * (lam + 1 + m * (2 - x)) / (a + 2 * m + 1);
      D = bn + an * D; if (Math.abs(D) < TINY) D = TINY;
      C = bn + an / C; if (Math.abs(C) < TINY) C = TINY;
      D = 1 / D;
      var del = C * D; f *= del;
      if (Math.abs(del - 1) < 2e-16) break;
    }
    return 1 / f;
  }
  // U = P(Beta(a,b) > x), L = P(Beta(a,b) <= x), T = x^a y^b / B(a,b)
  function betaTails(a, b, lnr, shift) {
    if (lnr === -Infinity) return { U: 1, L: 0, T: 0 };
    if (lnr === Infinity) return { U: 0, L: 1, T: 0 };
    var r, x, y, lnx, lny, d;
    if (lnr > 0) {
      r = Math.exp(-lnr); x = 1 / (1 + r); y = r / (1 + r); lnx = -Math.log1p(r); lny = -lnr + lnx;
      d = (b - a * r) / (1 + r);                 // (a+b)x - a = b x - a y
    } else {
      r = Math.exp(lnr); y = 1 / (1 + r); x = r / (1 + r); lny = -Math.log1p(r); lnx = lnr + lny;
      d = (b * r - a) / (1 + r);
    }
    var n = a + b, ln = Math.log(n);
    var lc = stirlerr(n) - stirlerr(a) - stirlerr(b) - bd0(a, n * x, -d, ln + lnx) - bd0(b, n * y, d, ln + lny);
    var T = Math.sqrt(a / n * b) / SQRT_2PI * Math.exp(shift ? lc + shift : lc), v;
    if (d > 0) { v = T * betaCF(b, a, y, d); return { U: v, L: 1 - v, T: T }; }
    v = T * betaCF(a, b, x, -d); return { U: 1 - v, L: v, T: T };
  }
  // ---------------------------------------------------------------- central gamma tail at h = x/2, shape s
  // U = Q(s,h), T = h^s e^-h / Gamma(s+1)
  function dpoisRaw(j, mu, shift) { return Math.exp((shift || 0) - stirlerr(j) - bd0(j, mu, j - mu, Math.log(mu))) / (SQRT_2PI * Math.sqrt(j)); }
  // shift: U and T times exp(shift) (far tails; only meaningful where U is the small tail)
  function gammaTail(s, h, shift) {
    if (!(h > 0)) return { U: 1, T: 0 };
    if (h === Infinity) return { U: 0, T: 0 };
    var T = dpoisRaw(s, h, shift), i;
    if (h > s) {
      var TINY = 1e-300, b = h - s + 1, f = b, C = b, D = 0;
      for (i = 1; i < 200000; i++) {
        var an = -i * (i - s); b += 2;
        D = b + an * D; if (Math.abs(D) < TINY) D = TINY;
        C = b + an / C; if (Math.abs(C) < TINY) C = TINY;
        D = 1 / D; var del = C * D; f *= del;
        if (Math.abs(del - 1) < 2e-16) break;
      }
      return { U: T * s / f, T: T };
    }
    var sum = 1, t = 1;
    for (i = 1; i < 2000000; i++) { t *= h / (s + i); sum += t; if (t < sum * 1e-17) break; }
    return { U: 1 - T * sum, T: T };
  }

  // ---------------------------------------------------------------- test cells: the distribution of one result
  // chi2(1) -> two normal tails in d = sqrt(lambda); chi2(df) -> gamma; F(df1,df2) -> beta. t, r: F(1,df) [DMS]; z, p: chi2(1) [DMS].
  function Cell(d1, d2) {
    this.d1 = d1; this.d2 = d2; this.normal = d2 === null && d1 === 1;
    this.crit = {}; this.lam = {};
  }
  // A point of a cell is its argument: normal z; gamma h = x/2; beta lnr = ln(d1 F/d2). Lazily holds U(j) and its increments.
  Cell.prototype.point = function (v) { return { v: v, U: null, inc: null }; };
  Cell.prototype.base = function (pt, j, shift) {       // central upper tail at df1 + 2j, and the increment to j + 1
    var t, a;
    if (this.d2 === null) { a = this.d1 / 2 + j; t = gammaTail(a, pt.v, shift); return [t.U, t.T]; }
    a = this.d1 / 2 + j; t = betaTails(a, this.d2 / 2, pt.v, shift); return [t.U, t.T / a];
  };
  Cell.prototype.ratio = function (pt, j) {      // increment(j+1) / increment(j)
    var a = this.d1 / 2 + j;
    if (this.d2 === null) return pt.v / (a + 1);
    return pt.x * (a + this.d2 / 2) / (a + 1);
  };
  // [S, dS/dlambda] of the noncentral upper tail (not for the normal cell)
  Cell.prototype.ncSum = function (pt, lambda) {
    var mu = lambda / 2, j0 = 0, w, u, inc, b;
    if (this.d2 !== null && pt.x === undefined) pt.x = pt.v > 0 ? 1 / (1 + Math.exp(-pt.v)) : Math.exp(pt.v) / (1 + Math.exp(pt.v));
    if (!(mu > 0)) { b = this.base(pt, 0); return [b[0], b[1] / 2]; }
    var keep = mu <= 500;
    if (keep) {
      if (!pt.U) { b = this.base(pt, 0); pt.U = [b[0]]; pt.inc = [b[1]]; }
      w = Math.exp(-mu); u = pt.U[0]; inc = pt.inc[0];
      if (u < FAR) return this.ncSumFar(pt, mu, 0);
    } else {
      j0 = Math.max(1, Math.floor(mu - 13 * Math.sqrt(mu) - 60));
      w = dpoisRaw(j0, mu); b = this.base(pt, j0); u = b[0]; inc = b[1];
      if (u < FAR) return this.ncSumFar(pt, mu, j0);
    }
    var S = 0, D = 0, W = 0, j = j0;
    for (;;) {
      S += w * u; D += w * inc; W += w;
      if (j > mu + 10 && w < 1e-32 && w < 1e-18 * S) break;
      if (w === 0 && j > mu) break;
      if (keep) {
        if (pt.U.length === j + 1) { pt.U.push(Math.min(1, u + inc)); pt.inc.push(inc * this.ratio(pt, j)); }
        j += 1; u = pt.U[j]; inc = pt.inc[j];
      } else { u = Math.min(1, u + inc); inc *= this.ratio(pt, j); j += 1; }
      w *= mu / j;
    }
    return [S / W, D / W / 2];                   // W = 1 up to rounding: dividing removes the accumulated error of the weights
  };
  // The same sum when the first central tail U(j0) underflows (or nearly): a seed of 0 would keep every later U(j) at 0.
  // U and its increments are carried times exp(SHIFT), from the first j whose scaled tail is a normal double; every
  // omitted U(j) is below exp(-SHIFT - 640), far under the smallest double. No division by the weight total.
  Cell.prototype.ncSumFar = function (pt, mu, j0) {
    var one = Math.exp(SHIFT), lo = j0, step = 1, b = this.base(pt, j0, SHIFT), self = this;
    var small = function (j) { return self.base(pt, j)[0] < FAR && !(self.base(pt, j, SHIFT)[0] > 1e-280); };
    if (small(j0)) {
      while (small(lo + step)) {
        lo += step; step *= 2;
        if (lo > mu && dpoisRaw(lo, mu) === 0) return [0, 0];       // all weights beyond are 0, all tails before negligible
      }
      var hi = lo + step;
      while (hi - lo > 1) { var m = Math.floor(0.5 * (lo + hi)); if (small(m)) lo = m; else hi = m; }
      j0 = hi;
      b = this.base(pt, j0); b = b[0] < FAR ? this.base(pt, j0, SHIFT) : [b[0] * one, b[1] * one];
    }
    var j = j0, u = b[0], inc = b[1], w = j0 ? dpoisRaw(j0, mu) : Math.exp(-mu), S = 0, D = 0;
    for (;;) {
      S += w * u; D += w * inc;
      if (j > mu + 10 && (w === 0 || w * one < 1e-18 * S)) break;
      u = Math.min(one, u + inc); inc *= this.ratio(pt, j); j += 1; w *= mu / j;
    }
    return [S / one, D / one / 2];
  };
  function phi(x) { return Math.exp(-0.5 * x * x) / SQRT_2PI; }
  function normalS(z, d) { return core.pnormR(z - d, false, false) + core.pnormR(-z - d, true, false); }
  Cell.prototype.S = function (pt, lambda) {
    return this.normal ? normalS(pt.v, Math.sqrt(lambda)) : this.ncSum(pt, lambda)[0];
  };
  Cell.prototype.central = function (pt) {
    if (!this.normal) return this.base(pt, 0)[0];
    if (pt.v > 37) { var t = gammaTail(0.5, pt.v * pt.v / 2); return t.U; }
    return 2 * core.pnormR(pt.v, false, false);
  };
  // upper-a critical point (argument whose central upper tail is a)
  Cell.prototype.quantile = function (a) {
    if (this.normal) return this.point(core.qnormR(a / 2, false));
    var self = this, la = Math.log(a);
    var f = function (lv) {                      // ln U - ln a and its slope in ln(argument)
      if (self.d2 === null) { var g = gammaTail(self.d1 / 2, Math.exp(lv)); return [Math.log(g.U) - la, -g.T * (self.d1 / 2) / g.U]; }
      var b = betaTails(self.d1 / 2, self.d2 / 2, lv); return [Math.log(b.U) - la, -b.T / b.U];
    };
    var v = this.d2 === null ? Math.log(this.d1 / 2) : Math.log(this.d1 / this.d2), lo = v, hi = v, step = 1;
    while (f(lo)[0] < 0) { lo -= step; step *= 2; }
    step = 1;
    while (f(hi)[0] > 0) { hi += step; step *= 2; }
    v = 0.5 * (lo + hi);
    for (var i = 0; i < 200; i++) {
      var e = f(v);
      if (e[0] === 0) break;
      if (e[0] > 0) lo = v; else hi = v;
      var n = v - e[0] / e[1];
      if (!(n > lo && n < hi)) n = 0.5 * (lo + hi);
      var dv = Math.abs(n - v); v = n;
      if (dv <= 4e-16 * Math.max(1, Math.abs(v)) || hi - lo <= 2e-16 * Math.abs(v)) break;
    }
    return this.point(this.d2 === null ? Math.exp(v) : v);
  };
  Cell.prototype.critical = function (a) { return this.crit[a] || (this.crit[a] = this.quantile(a)); };
  // lambda giving power w at alpha = .05; null above LAMBDA_MAX. Monotone: Newton in a bracket.
  Cell.prototype.lambda = function (w) {
    if (Object.prototype.hasOwnProperty.call(this.lam, w)) return this.lam[w];
    var c = this.critical(0.05), self = this, normal = this.normal, max = normal ? Math.sqrt(LAMBDA_MAX) : LAMBDA_MAX;
    var f = normal ? function (d) { return [normalS(c.v, d), phi(c.v - d) - phi(c.v + d)]; } : function (l) { return self.ncSum(c, l); };
    var lo = 0, hi = normal ? 4 : 8, out = null, v;
    if (w <= f(0)[0]) out = 0;
    else {
      while (hi < max && f(hi)[0] < w) { lo = hi; hi = Math.min(max, hi * 2); }
      if (hi < max || f(hi)[0] >= w) {
        v = 0.5 * (lo + hi);
        for (var i = 0; i < 200; i++) {
          var e = f(v), d = e[0] - w;
          if (d === 0) break;
          if (d < 0) lo = v; else hi = v;
          var n = v - d / e[1];
          if (!(n > lo && n < hi)) n = 0.5 * (lo + hi);
          var dv = Math.abs(n - v); v = n;
          if (dv <= 1e-14 * v || hi - lo <= 2e-16 * hi) break;
        }
        out = normal ? v * v : v;
      }
    }
    if (w === 1 / 3 || w === 0.99 || w === 0.051 || w === 0.0501 || Math.round(w * 100) / 100 === w) this.lam[w] = out;
    return out;
  };

  function cellKey(e) {
    if (e.kind === "z" || e.kind === "p") return [1, null];
    if (e.kind === "chi2") return [e.df1, null];
    var d1 = e.kind === "F" ? e.df1 : 1;
    return e.df2 > DF2_INF ? [d1, null] : [d1, e.df2];
  }
  function makeCells() {
    var map = new Map();
    return function (e) {
      var k = cellKey(e), id = k[0] + "|" + k[1], c = map.get(id);
      if (!c) { c = new Cell(k[0], k[1]); map.set(id, c); }
      return c;
    };
  }
  function lnOrLogs(value, logs) { return value > 1e-290 && value < 1e290 ? Math.log(value) : logs; }
  // argument of an entry in its cell
  function argument(e, cell) {
    var s = Math.abs(e.stat), L = Math.log;
    if (e.kind === "_legacy_t") return cell.quantile(e.p).v;
    if (e.kind === "p") return core.qnormR(e.stat / 2, false);
    if (e.kind === "z") return s;
    if (e.kind === "chi2") return cell.normal ? Math.sqrt(s) : s / 2;
    if (s === 0) return -Infinity;
    if (e.kind === "F") return lnOrLogs(e.df1 * s / e.df2, L(s) + L(e.df1) - L(e.df2));
    if (e.kind === "t") return lnOrLogs(s * s / e.df2, 2 * L(s) - L(e.df2));
    return lnOrLogs(s * s / ((1 - s) * (1 + s)), 2 * L(s) - L(1 - s) - L(1 + s));      // r: t^2/df = r^2/(1-r^2)
  }

  // ---------------------------------------------------------------- input grammar (addendum section 2)
  var NUM = "[+-]?(?:[0-9]+\\.?[0-9]*|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?", WS = "[ \\t]*";
  var LINE_RE = new RegExp("^" + WS + "(?:([zp])|(t|r|f|chi2|\\u03c72|\\u03c7\\u00b2)" + WS + "\\(([^)]*)\\))" + WS + "=" + WS + "(" + NUM + ")(?:[ \\t]+([+-]))?" + WS + "$", "i");
  function parseDf(text, count) {
    var parts = text.split(","), out = [];
    if (parts.length !== count) return null;
    for (var i = 0; i < count; i++) {
      var s = parts[i].replace(/^[ \t]+|[ \t]+$/g, "");
      if (!/^[0-9]+$/.test(s)) return null;
      var v = Number(s);
      if (!(v >= 1 && v <= DF_MAX)) return null;
      out.push(v);
    }
    return out;
  }
  // one line -> { code } or an entry
  function parseLine(text, lineNo, cells) {
    var m = LINE_RE.exec(text);
    if (!m) return { code: "E_SYNTAX" };
    var name = (m[1] || m[2]).toLowerCase(), kind = m[1] ? name : name === "f" ? "F" : name === "t" || name === "r" ? name : "chi2";
    var df1 = null, df2 = null, d;
    if (kind === "F") { d = parseDf(m[3], 2); if (!d) return { code: "E_DF" }; df1 = d[0]; df2 = d[1]; }
    else if (kind === "t" || kind === "r") { d = parseDf(m[3], 1); if (!d) return { code: "E_DF" }; df1 = 1; df2 = d[0]; }
    else if (kind === "chi2") { d = parseDf(m[3], 1); if (!d) return { code: "E_DF" }; df1 = d[0]; }
    var x = Number(m[4]) + 0, dir = m[5] || null;                      // + 0: a typed -0 is 0
    if (!Number.isFinite(x)) return { code: "E_NUM" };
    if (kind === "r" && Math.abs(x) >= 1) return { code: "E_R" };
    if ((kind === "F" || kind === "chi2") && x < 0) return { code: "E_NEG" };
    if (kind === "p" && !(x > 0 && x <= 1)) return { code: "E_P" };
    var signedStat = kind === "z" || kind === "t" || kind === "r";
    if (dir && signedStat) return { code: "E_DIR_REDUNDANT" };
    var noSign = (kind === "F" || kind === "chi2") && df1 > 1;
    if (dir && noSign) return { code: "E_DIR_NONE" };
    var e = { line: lineNo, kind: kind, df1: df1, df2: df2, stat: x, dir: dir, p: 0, sign: null, signed_z: null };
    if (kind === "p") e.p = x; else { var c = cells(e); e.p = x === 0 ? 1 : Math.min(1, c.central(c.point(argument(e, c)))); }
    if (!(e.p / 2 > 0)) return { code: "E_TINY" };
    if (signedStat) e.sign = x > 0 ? 1 : x < 0 ? -1 : 0;
    else if (!noSign) e.sign = dir ? (dir === "+" ? 1 : -1) : (kind === "p" ? x === 1 : x === 0) ? 0 : null;
    if (e.sign !== null) e.signed_z = e.sign === 0 || e.p === 1 ? 0 : e.sign * core.qnormR(e.p / 2, false);
    return { entry: e };
  }
  // -> { entries, refusal: null } or { entries: null, refusal: { lines: [{line, code, text}], codes } }
  function parseStats(text) {
    var lines = String(text).split(/\r\n|\n|\r/), cells = makeCells(), entries = [], bad = [], codes = [], idx = [], i;
    for (i = 0; i < lines.length; i++) if (!/^[ \t]*$/.test(lines[i])) idx.push(i);
    if (!idx.length) return { entries: null, refusal: { lines: [], codes: ["E_EMPTY"] } };
    // AMENDMENT_1 M9: physical lines (a final empty piece after a trailing line break is not a line)
    if (lines.length - (lines.length > 1 && lines[lines.length - 1] === "" ? 1 : 0) > MAX_LINES) return { entries: null, refusal: { lines: [], codes: ["E_MANY"] } };
    idx.forEach(function (n) {
      var r = parseLine(lines[n], n + 1, cells);
      if (r.entry) { entries.push(r.entry); return; }
      bad.push({ line: n + 1, code: r.code, text: lines[n].replace(/^[ \t]+|[ \t]+$/g, "") });
      if (codes.indexOf(r.code) < 0) codes.push(r.code);
    });
    return bad.length ? { entries: null, refusal: { lines: bad, codes: codes } } : { entries: entries, refusal: null };
  }

  // ---------------------------------------------------------------- binomial probabilities
  function pbinomLower(m, k, pi) {               // P(Bin(k, pi) <= m)
    if (m >= k) return 1;
    if (pi >= 1) return 0;
    if (pi <= 0) return 1;
    return betaTails(m + 1, k - m, Math.log(pi) - Math.log1p(-pi)).U;
  }
  function pbinomHalfUpper(m, k) {               // P(Bin(k, 1/2) >= m)
    if (m <= 0) return 1;
    if (k <= 50) { var c = 1, s = 0; for (var j = 0; j <= k; j++) { if (j >= m) s += c; c = c * (k - j) / (j + 1); } return s / Math.pow(2, k); }
    return betaTails(m, k - m + 1, 0).L;
  }
  function poisbinCdf(k, pi) {                   // exact convolution of the Poisson-binomial
    var n = pi.length;
    if (k >= n) return 1;
    var dp = [1], i, j;
    for (i = 0; i < n; i++) {
      var p = pi[i], q = 1 - p;
      for (j = Math.min(i + 1, k); j >= 0; j--) dp[j] = (j <= i ? dp[j] * q : 0) + (j > 0 ? dp[j - 1] * p : 0);
    }
    var s = 0; for (j = 0; j <= k; j++) s += dp[j];
    return Math.min(1, s);
  }
  function flatBinom(k, pi) {
    for (var i = 1; i < pi.length; i++) if (pi[i] !== pi[0]) return poisbinCdf(k, pi);
    return pi.length ? pbinomLower(k, pi.length, pi[0]) : 1;
  }

  // ---------------------------------------------------------------- p-curve quantities of significant results
  // Phi^-1(pp) with pp = 1 - q, from the smaller of pp and q, bounded as the app bounds pp
  function zOfTail(q) {
    if (q <= 0.5) return core.qnormR(Math.max(q, Q_MIN), false);
    return core.qnormR(Math.max(1 - q, EPS_PP), true);
  }
  function pbound(v) { return Math.min(Math.max(v, EPS_PP), 1 - EPS_PP); }
  function stoufferOf(z) { var s = 0; for (var i = 0; i < z.length; i++) s += z[i]; return s / Math.sqrt(z.length); }

  // Distinct (cell, argument) points of a list of entries, so that repeated results cost nothing
  function layout(list) {
    var cells = makeCells(), ids = new Map(), uniq = [], of = new Array(list.length);
    list.forEach(function (e, i) {
      var id = e.kind + "|" + e.df1 + "|" + e.df2 + "|" + (e.kind === "_legacy_t" ? e.p : Math.abs(e.stat)), n = ids.get(id);
      if (n === undefined) {
        var c = cells(e);
        n = uniq.length; ids.set(id, n); uniq.push({ cell: c, pt: c.point(argument(e, c)) });
      }
      of[i] = n;
    });
    return { uniq: uniq, of: of, each: function (f) { var v = uniq.map(f); return of.map(function (n) { return v[n]; }); } };
  }
  // Brent (1973) root of f on [a,b], f(a) f(b) <= 0
  function brent(f, a, b, fa, fb) {
    var c = a, fc = fa, d = b - a, e = d;
    for (var it = 0; it < 200; it++) {
      if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = b - a; e = d; }
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      var tol = 2.2e-16 * Math.abs(b) + 1e-16, m = 0.5 * (c - b);
      if (Math.abs(m) <= tol || fb === 0) return b;
      if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
        var s = fb / fa, p, q, r;
        if (a === c) { p = 2 * m * s; q = 1 - s; }
        else { q = fa / fc; r = fb / fc; p = s * (2 * m * q * (q - r) - (b - a) * (r - 1)); q = (q - 1) * (r - 1) * (s - 1); }
        if (p > 0) q = -q; else p = -p;
        if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = m; e = m; }
      } else { d = m; e = m; }
      a = b; fa = fb;
      b += Math.abs(d) > tol ? d : (m > 0 ? tol : -tol);
      fb = f(b);
    }
    return b;
  }
  var GRID = (function () { var g = [0.051]; for (var i = 6; i <= 99; i++) g.push(i / 100); return g; })();
  var POWER_KEYS = ["power_hat", "power_lb", "power_ub", "power_g051", "power_g99", "power_grid_g"];
  function powerFrom(lay) {
    var out = {}; POWER_KEYS.forEach(function (k) { out[k] = null; });
    out.power_codes = [];
    var g = function (w) {
      var ok = true, z = lay.each(function (u) {
        var l = u.cell.lambda(w);
        if (l === null) { ok = false; return 0; }
        return zOfTail(u.cell.S(u.pt, l) / w);
      });
      return ok ? stoufferOf(z) : null;
    };
    // the largest lambda is needed at w = .99: if it exists, all others do
    if (lay.uniq.some(function (u) { return u.cell.lambda(0.99) === null; })) { out.power_codes.push("POWER_NO_NCP"); return out; }
    var gg = GRID.map(g), best = 0;
    for (var i = 1; i < gg.length; i++) if (Math.abs(gg[i]) < Math.abs(gg[best])) best = i;
    out.power_hat = best === 0 ? 0.05 : GRID[best];
    out.power_grid_g = gg; out.power_g051 = gg[0]; out.power_g99 = gg[gg.length - 1];
    var P051 = core.pnormR(out.power_g051), P99 = core.pnormR(out.power_g99), g0501 = null;
    var bound = function (pc) {
      var v = null;
      if (P051 <= pc) v = 0.05;
      if (P99 >= pc) v = 0.99;
      if (P051 > pc && P99 < pc) {
        var t = core.qnormR(pc, true), h = function (w) { return g(w) - t; };
        if (g0501 === null) g0501 = g(0.0501);
        var fa = g0501 - t, fb = out.power_g99 - t;
        if (fa === 0 || fb === 0 || (fa > 0) !== (fb > 0)) v = brent(h, 0.0501, 0.99, fa, fb);
        else { v = null; if (out.power_codes.indexOf("POWER_NO_BRACKET") < 0) out.power_codes.push("POWER_NO_BRACKET"); }
      }
      return v;
    };
    out.power_lb = bound(0.95); out.power_ub = bound(0.05);
    return out;
  }
  function powerEstimate(list) { return powerFrom(layout(list)); }

  var BP_KEYS = ["binom_k25", "binom_share", "binom_exp33", "binom_pi33", "binom_skew_p", "binom_flat_p", "lambda33"];
  // binomial tests and power of k >= 3 significant results; ps are their two-sided p-values
  function binomPower(list, ps, lay, withExt) {
    var out = {}, k = ps.length, count = function (a) { var n = 0; for (var i = 0; i < k; i++) if (ps[i] < a) n++; return n; };
    var k25 = count(0.025), kq = count(0.0125), w3 = 1 / 3, l33 = lay.each(function (u) { return u.cell.lambda(w3); });
    var have = l33.every(function (l) { return l !== null; });
    var atCrit = function (a) { return lay.each(function (u) { return u.cell.S(u.cell.critical(a), u.cell.lambda(w3)); }); };
    var s25 = have ? atCrit(0.025) : null, pi = have ? s25.map(function (s) { return 3 * s; }) : null;
    out.binom_k25 = k25; out.binom_share = k25 / k;
    out.binom_exp33 = have ? pi.reduce(function (a, b) { return a + b; }, 0) / k : null;
    out.binom_pi33 = pi;
    out.binom_skew_p = pbinomHalfUpper(k25, k);
    out.binom_flat_p = have ? flatBinom(k25, pi) : null;
    out.lambda33 = l33;
    Object.assign(out, powerFrom(lay));
    if (withExt) {                                // allmeta extension, in no published source
      var s125 = have && k25 ? atCrit(0.0125) : null, ph = [];
      if (s125) ps.forEach(function (p, i) { if (p < 0.025) ph.push(s125[i] / s25[i]); });
      out.ext_binom_kh = k25; out.ext_binom_kq = kq;
      out.ext_binom_half_skew_p = k25 ? pbinomHalfUpper(kq, k25) : null;
      out.ext_binom_half_flat_p = s125 ? flatBinom(kq, ph) : null;
    }
    return out;
  }
  function extFlag() { return global.__almPcurveExt === true; }
  // Legacy modes: p-values (z, or t with a common df) -> binomial tests and power, to append to the export
  function analyzeLegacy(ps, df) {
    var list = ps.map(function (p) { return df === null ? { kind: "p", df1: null, df2: null, stat: p, p: p } : { kind: "_legacy_t", df1: 1, df2: df, p: p }; });
    return binomPower(list, ps, layout(list), extFlag());
  }

  var PC_KEYS = ["k", "k_half", "flat_family", "fisher_chisq", "fisher_df", "fisher_p", "pp_skew_full", "skew_full_z", "skew_full_p", "pp_skew_half",
    "skew_half_z", "skew_half_p", "ncp33", "pp_flat_full", "flat_full_z", "flat_full_p", "pp_flat_half", "flat_half_z", "flat_half_p", "plot_observed",
    "plot_expected33", "flat_ncp33", "flat_full_k", "flat_full_stouffer_z", "flat_half_k", "flat_half_stouffer_z", "p_used", "p_values_used",
    "q_skew_full", "q_skew_half", "q_flat_full", "q_flat_half"];   // q_*: AMENDMENT_1 M2, retained tails 1 - pp
  function pcurveStats(sig) {
    var R = {}, k = sig.length, ps = sig.map(function (e) { return e.p; }), half = [], lay = layout(sig), w3 = 1 / 3, q = core.qnormR, Phi = core.pnormR;
    ps.forEach(function (p, i) { if (p < 0.025) half.push(i); });
    var kh = half.length, z = function (pp) { return stoufferOf(pp.map(function (v) { return q(v, true); })); };
    PC_KEYS.forEach(function (key) { R[key] = null; });
    R.k = k; R.k_half = kh; R.flat_family = "each result's own family and df";
    R.fisher_chisq = -2 * ps.reduce(function (s, p) { return s + Math.log(p / 0.05); }, 0);
    R.fisher_df = 2 * k; R.fisher_p = core.pchiUpper(R.fisher_chisq, 2 * k);
    R.pp_skew_full = ps.map(function (p) { return pbound(20 * p); });
    R.skew_full_z = z(R.pp_skew_full); R.skew_full_p = Phi(R.skew_full_z);
    R.pp_skew_half = half.map(function (i) { return pbound(40 * ps[i]); });
    R.q_skew_full = R.pp_skew_full.map(function (v) { return 1 - v; }); R.q_skew_half = R.pp_skew_half.map(function (v) { return 1 - v; });
    if (kh) { R.skew_half_z = z(R.pp_skew_half); R.skew_half_p = Phi(R.skew_half_z); }
    if (lay.uniq.every(function (u) { return u.cell.lambda(w3) !== null; })) {
      var S = function (a) { return function (u) { return u.cell.S(a === null ? u.pt : u.cell.critical(a), u.cell.lambda(w3)); }; };
      var obs = lay.each(S(null)), s05 = lay.each(S(0.05)), s025 = lay.each(S(0.025));
      var qf = obs.map(function (s, i) { return s / s05[i]; }), qh = half.map(function (i) { return obs[i] / s025[i]; });
      R.pp_flat_full = qf.map(function (v) { return pbound(1 - v); });
      R.flat_full_z = stoufferOf(qf.map(zOfTail)); R.flat_full_p = Phi(R.flat_full_z);
      R.pp_flat_half = qh.map(function (v) { return pbound(1 - v); });
      R.q_flat_full = qf; R.q_flat_half = qh;
      if (kh) { R.flat_half_z = stoufferOf(qh.map(zOfTail)); R.flat_half_p = Phi(R.flat_half_z); }
      var g = [0.01, 0.02, 0.03, 0.04].map(function (a) { return lay.each(S(a)); }), ex = [0, 0, 0, 0, 0];
      for (var i = 0; i < k; i++) [g[0][i], g[1][i] - g[0][i], g[2][i] - g[1][i], g[3][i] - g[2][i], w3 - g[3][i]].forEach(function (v, j) { ex[j] += 3 * v; });
      R.plot_expected33 = ex.map(function (v) { return 100 * v / k; });
    }
    var bins = ps.map(function (p) { return Math.ceil(p * 100) / 100; });
    R.plot_observed = [0.01, 0.02, 0.03, 0.04, 0.05].map(function (b) { return bins.filter(function (v) { return v === b; }).length / k * 100; });
    R.flat_full_k = k; R.flat_full_stouffer_z = R.flat_full_z; R.flat_half_k = kh; R.flat_half_stouffer_z = R.flat_half_z;
    R.p_used = ps; R.p_values_used = ps;
    return { R: R, lay: lay, ps: ps };
  }

  // ---------------------------------------------------------------- statistics mode: entries -> export object
  function analyzeStats(entries) {
    var sig = entries.filter(function (e) { return e.p < 0.05; }), k = sig.length, ext = extFlag();
    var out = { _schema: "pcurve-results-v1", mode: "stat", entries: entries, n_entries: entries.length,
      n_sig_opposite: sig.filter(function (e) { return e.sign === -1; }).length, n_nonsig: entries.length - k };
    out.pcurve_status = { ok: k >= 3, code: k >= 3 ? null : "K_LT_3", counts: { k: k } };
    // signed analyses: every entered result must have a sign
    var noDf = entries.filter(function (e) { return e.sign === null && (e.kind === "F" || e.kind === "chi2") && e.df1 > 1; }).length;
    var noDir = entries.filter(function (e) { return e.sign === null; }).length - noDf;
    var refused = function () {
      var c = { S_NO_SIGN_DF: noDf, S_NO_DIR: noDir };                  // both causes counted, zero included (AMENDMENT_1 F13)
      return { ok: false, code: noDf ? "S_NO_SIGN_DF" : "S_NO_DIR", counts: c };
    };
    var eligible = !noDf && !noDir, zAll = eligible ? entries.map(function (e) { return e.signed_z; }) : null;
    var zSig = eligible ? sig.filter(function (e) { return e.sign === 1; }).map(function (e) { return e.signed_z; }) : null;
    out.pu_status = !eligible ? refused() : { ok: zSig.length >= 3, code: zSig.length >= 3 ? null : "KSIG_LT_3", counts: { K: entries.length, ksig: zSig.length } };
    // Hooks of the next stage: engine.pubBiasP(z) / engine.puniStarML(z) -> { status, values }. Absent: status null, no keys.
    var hook = function (name) {
      if (!eligible) return { status: refused(), values: typeof global.PCurveEngine[name] === "function" ? global.PCurveEngine[name](null).values : {} };   // null keys
      return typeof global.PCurveEngine[name] === "function" ? global.PCurveEngine[name](zAll) : { status: null, values: {} };
    };
    var pb = hook("pubBiasP"), star = hook("puniStarML");
    out.pb_status = pb.status; out.star_status = star.status;
    if (k >= 3) {
      var pc = pcurveStats(sig);
      Object.assign(out, pc.R);
      Object.assign(out, binomPower(sig, pc.ps, pc.lay, ext));
    } else {
      PC_KEYS.concat(BP_KEYS, POWER_KEYS).forEach(function (key) { out[key] = null; });
      out.power_codes = [];
      if (ext) ["kh", "kq", "half_skew_p", "half_flat_p"].forEach(function (s) { out["ext_binom_" + s] = null; });
    }
    var pu = out.pu_status.ok ? core.puniformP(zSig) : null, num = function (v) { return Number.isFinite(v) ? v : null; };
    out.pu_est = pu ? num(pu.est) : null; out.pu_ci_lb = pu ? num(pu.ci_lb) : null; out.pu_ci_ub = pu ? num(pu.ci_ub) : null;
    out.pu_L0 = pu ? num(pu.L0) : null; out.pu_pval0 = pu ? num(pu.pval0) : null; out.delta_puniform = out.pu_est;
    out.pu_ksig = pu ? zSig.length : null;
    Object.assign(out, pb.values, star.values);
    return out;
  }

  // ---------------------------------------------------------------- public distribution functions
  function ncFUpper(x, df1, df2, lambda) {
    if (!(x > 0)) return x <= 0 ? 1 : NaN;
    var c = new Cell(df1, df2);
    return Math.min(1, c.S(c.point(lnOrLogs(df1 * x / df2, Math.log(x) + Math.log(df1) - Math.log(df2))), lambda));
  }
  function ncChi2Upper(x, df, lambda) {
    if (!(x > 0)) return x <= 0 ? 1 : NaN;
    var c = new Cell(df, null);
    return Math.min(1, c.S(c.point(c.normal ? Math.sqrt(x) : x / 2), lambda));
  }
  function lambdaForPower(entry, w) { var k = cellKey(entry); return new Cell(k[0], k[1]).lambda(w); }

  global.PCurveExtEngine = {
    analyzeLegacy: analyzeLegacy,
    install: function (engine) {
      core = { pnormR: engine.pnormR, qnormR: engine.qnormR, pchiUpper: engine.pchiUpper, puniformP: engine.puniformP };
      Object.assign(engine, { parseStats: parseStats, analyzeStats: analyzeStats, ncFUpper: ncFUpper, ncChi2Upper: ncChi2Upper,
        lambdaForPower: lambdaForPower, poisbinCdf: poisbinCdf, powerEstimate: powerEstimate });
      return engine;
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
