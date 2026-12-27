/* shared/analysis-plan-pairwise.js -- the analyses AlmPlan can propose for one effect per study: two-arm counts, two-arm
 * means, correlations, single proportions, and effects with a standard error or confidence limits.
 * Each analysis carries its own R code (metafor::rma, trimfill, selmodel, rma.mh, rma.peto, confint, or base R lm/integrate).
 *
 * Sources of the defaults: REML, and Hartung-Knapp when there are more than two studies and tau-squared is above zero, else
 * the Wald-type interval: Cochrane "New random-effects methods in RevMan". Ten studies for asymmetry tests and ten per
 * study-level characteristic: Cochrane Handbook 10.11.5.1 and 13.3.5.4. Counts without continuity corrections when events
 * are rare: Handbook 10.4.4. Where those say nothing the choice is this page's own, and the reason text says why.
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var P = global.AlmPlan || require("./analysis-plan.js"), U = P.u, dep = U.dep, fmt = U.fmt, fmtP = U.fmtP, plural = U.plural;
  var MA = function () { return dep("AlmMaCore", "ma-core.js"); }, T = function () { return dep("AlmTail", "upper-tail.js"); }, A = function () { return dep("AlmAnalyse", "analyse-my-data.js"); };
  var EST = [["REML", "REML"], ["DL", "DerSimonian-Laird"], ["PM", "Paule-Mandel"], ["ML", "Maximum likelihood"], ["SJ", "Sidik-Jonkman"]];
  var CI = [["cochrane", "Hartung-Knapp; Wald if tau-squared is 0 or 2 studies (Cochrane)"], ["hk3", "Hartung-Knapp; Wald with 2 studies"], ["hk", "Hartung-Knapp always"], ["floor", "Hartung-Knapp, never narrower than Wald"], ["wald", "Wald (normal) always"]];
  var Z = 1.959963984540054, YES = [["yes", "Yes"], ["no", "No"]];

  var TINY = 1e-6; function mean(a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; }

  // ---------- design: what the proposal may look at ----------
  function moderators(table, det) {
    var used = {}, out = []; Object.keys(det.mapping).forEach(function (r) { if (r !== "year") used[det.mapping[r]] = true; });
    table.headers.forEach(function (h, j) {
      if (used[j] || U.blank(h)) return;
      var v = table.rows.map(function (r) { return r[j]; }).filter(function (x) { return !U.blank(x); }); if (v.length < 4) return;
      var n = {}; v.forEach(function (x) { x = String(x).trim(); n[x] = (n[x] || 0) + 1; });
      var lev = Object.keys(n), numeric = v.every(function (x) { return isFinite(U.toNum(x)); }), big = lev.filter(function (l) { return n[l] >= 2; });
      if (numeric && lev.length >= 3 && !(lev.length <= 4 && lev.every(function (l) { return n[l] >= 3; }))) out.push({ index: j, name: String(h).trim(), kind: "number", filled: v.length, year: det.mapping.year === j });
      else if (lev.length >= 2 && lev.length <= Math.max(2, v.length / 2) && big.length >= 2) out.push({ index: j, name: String(h).trim(), kind: "group", filled: v.length, groups: lev.length, usable: big.length });
    });
    return out;
  }
  function design(table, det, measure) {
    var fx = A().toEffects(table, det, { measure: measure });
    var d = { type: det.type, measure: fx.measure, scale: fx.scale, k: fx.studies.length, dropped: fx.dropped.length, moderators: moderators(table, det), year: null, zeroShare: 0, doubleZero: 0 };
    d.moderators.forEach(function (m) { if (m.year) d.year = m.name; });
    if (det.type === "binary") d.noEvents = fx.noEvents.map(function (s) { return s.label; });
    if (det.type === "binary" && d.k) {
      d.zeroShare = fx.studies.filter(function (s) { return s.zero; }).length / d.k;
      d.doubleZero = fx.noEvents.length; // left out of ratios by toEffects, so not among fx.studies
    }
    return d;
  }
  function context(table, det, plan) {
    var m = P.item(plan, "main").options.filter(function (o) { return o.id === "measure"; })[0], fx = A().toEffects(table, det, { measure: m ? m.value : plan.measure }), S = fx.studies;
    return { table: table, det: det, fx: fx, scale: fx.scale, measure: fx.measure, name: A().shortName(fx), k: S.length, S: S, y: S.map(function (s) { return s.yi; }), v: S.map(function (s) { return s.vi; }), lab: S.map(function (s) { return s.label; }),
      col: function (j) { return S.map(function (s) { return table.rows[s.row - 1][j]; }); }, cell: function (role) { return S.map(function (s) { return U.toNum(table.rows[s.row - 1][det.mapping[role]]); }); } };
  }

  // ---------- pooling with the plan's settings ----------
  function pool(y, v, o) {
    if (y.length === 1) { var s1 = Math.sqrt(v[0]); return { mu: y[0], se: s1, lo: y[0] - Z * s1, hi: y[0] + Z * s1, tau2: 0, I2: 0, Q: 0, hk: false, k: 1 }; } // one study: its own Wald interval, nothing pooled
    var method = o.model === "common" ? "FE" : o.estimator, C = MA(), f = C.pool(y, v, { method: method, knha: false }), hk = false;
    if (method !== "FE" && y.length > 1) {
      hk = o.ci === "hk" || o.ci === "floor" || (o.ci === "hk3" && y.length > 2) || (o.ci === "cochrane" && y.length > 2 && f.tau2 > TINY * mean(v)); // R's iteration stops just above 0, so "0" needs a margin
      if (hk) f = C.pool(y, v, { method: method, knha: true, knhaFloor: o.ci === "floor" });
    }
    return { mu: f.mu, se: f.se, lo: f.ciLo, hi: f.ciHi, tau2: f.tau2, I2: f.I2, Q: f.Q, hk: hk, k: y.length };
  }
  function rOpts(o) { return U.rStr(o.model === "common" ? "FE" : o.estimator) + ", " + U.rStr(o.ci); }
  function settings(o) { return o.model === "common" ? "common-effect model" : (o.estimator + ", " + ({ cochrane: "Cochrane interval rule", hk3: "Hartung-Knapp from three studies", hk: "Hartung-Knapp", floor: "Hartung-Knapp with floor", wald: "Wald interval" })[o.ci]); }
  function lm(y, x, w) { // weighted straight line; the t test of the slope and the intercept (R: summary(lm(y ~ x, weights = w)))
    // a study with weight 0 says nothing about the line, so it does not count towards the degrees of freedom either
    var on = function (_, j) { return w[j] > 0; }; if (w.some(function (q) { return !(q > 0); })) { y = y.filter(on); x = x.filter(on); w = w.filter(on); }
    var k = y.length, s = 0, mx = 0, my = 0, i, sxx = 0, sxy = 0, r = 0; for (i = 0; i < k; i++) { s += w[i]; mx += w[i] * x[i]; my += w[i] * y[i]; } mx /= s; my /= s;
    for (i = 0; i < k; i++) { sxx += w[i] * (x[i] - mx) * (x[i] - mx); sxy += w[i] * (x[i] - mx) * (y[i] - my); }
    var xm = Math.max.apply(null, x.map(Math.abs)); if (k < 3 || !(sxx > 1e-14 * s * xm * xm)) return null;
    var b = sxy / sxx, a = my - b * mx; for (i = 0; i < k; i++) r += w[i] * Math.pow(y[i] - a - b * x[i], 2);
    if (r < 1e-20 * (r + sxx * b * b + s * my * my)) return null; // the points lie on the line: no error to test against
    var s2 = r / (k - 2), sb = Math.sqrt(s2 / sxx), sa = Math.sqrt(s2 * (1 / s + mx * mx / sxx)), tq = MA()._qt(0.975, k - 2);
    return { a: a, sa: sa, aLo: a - tq * sa, aHi: a + tq * sa, pa: T().p2t(a / sa, k - 2), b: b, sb: sb, pb: T().p2t(b / sb, k - 2), df: k - 2 };
  }
  function nums(prefix, f, o) { o = o || {}; o[prefix + "estimate"] = f.mu; o[prefix + "lower"] = f.lo; o[prefix + "upper"] = f.hi; return o; }
  function checks(prefix, r) { return [[prefix + "estimate", r + "$b"], [prefix + "lower", r + "$ci.lb"], [prefix + "upper", r + "$ci.ub"]]; }
  // The analyses that repeat "Pooled effect" say nothing about another main analysis (counts pooled directly, or Bayesian).
  function aside(c) { var i = c.plan.primary === "main" ? null : P.item(c.plan, c.plan.primary); return i ? ["These numbers repeat the analysis \"Pooled effect\", not the main analysis (" + i.title + "). They do not show whether the main analysis would change."] : []; }
  function ten(d) { return d.k + " of the 10 studies usually asked for"; }
  function sideWords(p) { return p < 0.05 ? "a difference larger than chance would easily give" : "no clear difference"; }

  // ---------- analyses ----------
  var main = {
    id: "main", group: "Main result", title: "Pooled effect", what: "One average effect across the studies, with its interval and where a new study would be expected to fall.",
    advice: function (d) { return d.k === 1 && d.type === "binary" && d.doubleZero ? { state: "on", why: "Only one study has an event, so nothing can be averaged. Its own result is shown." } : d.k < 2 ? { state: "no", why: "Needs at least two usable studies." } : { state: "on", why: d.k + " studies measure the same thing, so they can be averaged." }; },
    options: function (d) {
      var o = [], M = d.type === "binary" ? [["OR", "Odds ratio"], ["RR", "Risk ratio"], ["RD", "Risk difference"]] : d.type === "continuous" ? [["SMD", "Standardised difference (Hedges' g)"], ["MD", "Mean difference"]] : null;
      if (M) o.push({ id: "measure", label: "Effect measure", choices: M, value: d.measure, why: d.type === "binary" ? "The page's setting. Risk ratios are easier to read; odds ratios fit more kinds of data." : "Choose the mean difference if every study used the same scale." });
      o.push({ id: "model", label: "Model", choices: [["random", "Random effects"], ["common", "Common effect"]], value: "random", why: "Different studies rarely estimate exactly the same effect." });
      o.push({ id: "estimator", label: "Between-study variance", choices: EST, value: "REML", why: "REML is the method Cochrane recommends." });
      // Counts: Hartung-Knapp from three studies on, whatever tau-squared is estimated to be. In benchmark/known-truth the rule
      // that switches to Wald at tau-squared 0 kept 95% coverage within 0.93 to 0.97 in 55 of 144 settings, Hartung-Knapp always in 81.
      if (d.type === "binary" && d.k >= 3) o.push({ id: "ci", label: "Interval", choices: CI, value: "hk3", why: "Hartung-Knapp allows for tau-squared being estimated. With counts, an estimate of 0 is often wrong, so it is used even then. Two studies are too few for it." });
      else o.push({ id: "ci", label: "Interval", choices: CI, value: "cochrane", why: "Cochrane's rule: Hartung-Knapp allows for tau-squared being estimated; it can misbehave with two studies or when tau-squared is 0." });
      o.push({ id: "pi", label: "Prediction interval", choices: YES, value: d.k >= 5 ? "yes" : "no", why: d.k >= 5 ? "Shows how much the true effect may differ in a new setting." : "Too uncertain with fewer than 5 studies." });
      return o;
    },
    run: function (c, o) {
      var f = pool(c.y, c.v, o), sc = c.scale, n = U.nullValue(sc), n0 = nums("", f), out = { est: [{ label: "Pooled effect", mu: f.mu, lo: f.lo, hi: f.hi }], say: [], nums: n0, fit: f, warn: [] };
      if (f.k === 1) { out.est[0].label = c.lab[0]; out.say.push("Only " + c.lab[0] + " has an event, so nothing was pooled. Its own " + c.name + " is " + U.ci(f, sc) + ". One study with few events is weak evidence; the other studies show only that events are rare."); out.warn.push(A().noEventsText(c.fx)); out.studies = c.S; return out; }
      n0.tau2 = f.tau2; if (o.model !== "common") n0.I2 = f.I2;
      var sd = U.side(f, sc);
      out.say.push("Pooled " + c.name + " " + U.ci(f, sc) + " from " + f.k + " studies (" + settings(o) + (o.model !== "common" && o.ci === "cochrane" ? ": " + (f.hk ? "Hartung-Knapp used" : "Wald used, because " + (f.k === 2 ? "there are two studies" : "tau-squared is 0")) : o.model !== "common" && o.ci === "hk3" && !f.hk ? ": Wald used, because there are two studies" : "") + ")." + (sd === null ? "" : sd === 0 ? " The interval includes " + n + " (no effect), which does not show that there is none." : " The interval excludes " + n + " (no effect)."));
      if (o.model !== "common" && o.pi === "yes" && f.k > 2) { var p = MA().predictionInterval({ mu: f.mu, se: f.se, tau2: f.tau2, k: f.k }); n0["prediction lower"] = p.lo; n0["prediction upper"] = p.hi; out.pi = p; out.say.push("95% prediction interval " + fmt(U.back(p.lo, sc)) + " to " + fmt(U.back(p.hi, sc)) + ": the range expected for the true effect in a new study."); }
      if (c.fx.noEvents && c.fx.noEvents.length) out.warn.push(A().noEventsText(c.fx));
      if (o.model === "common") out.warn.push("A common-effect model assumes every study estimates the same effect; the interval leaves out differences between studies.");
      out.studies = c.S; return out;
    },
    r: function (c, o) { if (c.k === 1) return { code: ["r <- list(b = yi[1], ci.lb = yi[1] - qnorm(0.975) * sqrt(vi[1]), ci.ub = yi[1] + qnorm(0.975) * sqrt(vi[1]))"], checks: checks("", "r") }; return { code: ["r <- fit(yi, vi, " + rOpts(o) + ")", "half <- qt(0.975, r$k - 1) * sqrt(r$tau2 + r$se^2)"], checks: checks("", "r").concat([["tau2", "r$tau2"], ["I2", "r$I2", "1e-4"], ["prediction lower", "r$b - half"], ["prediction upper", "r$b + half"]]) }; },
    text: function (o, c) { return "We will pool the " + c.name + (o.model === "common" ? " with a common-effect model." : " with a random-effects model, " + o.estimator + " between-study variance, and " + ({ cochrane: "a Hartung-Knapp interval, or a Wald-type interval if there are two studies or tau-squared is zero (the Cochrane rule)", hk3: "a Hartung-Knapp interval (Wald-type where only two studies are pooled)", hk: "a Hartung-Knapp interval", floor: "a Hartung-Knapp interval that is never narrower than the Wald-type one", wald: "a Wald-type interval" })[o.ci] + (o.pi === "yes" ? ", with a 95% prediction interval." : ".")); }
  };

  var het = {
    id: "het", group: "How much do the studies differ?", title: "Heterogeneity", what: "How far the true effects spread, with an interval for that spread.",
    advice: function (d) { return d.k < 3 ? { state: "no", why: "Needs at least three studies." } : { state: "on", why: d.k < 5 ? "Always reported; with " + d.k + " studies expect a very wide interval." : "Always reported next to a pooled effect." }; },
    run: function (c) {
      var o = c.get("main"), f = MA().pool(c.y, c.v, { method: "REML" }), q = dep("AlmHetCI", "heterogeneity-ci.js").qProfileCI(c.S.map(function (s) { return { est: s.yi, v: s.vi }; })), p = T().pchisqUpper(f.Q, c.k - 1);
      return { nums: { Q: f.Q, "p of Q": p, tau2: f.tau2, "tau2 lower": q.tau2Lo, "tau2 upper": q.tau2Hi, I2: f.I2, "I2 lower": q.I2Lo, "I2 upper": q.I2Hi }, head: ["", "Estimate", "95% interval"],
        rows: [["tau (SD of true effects" + (c.scale === "log" ? ", log scale" : "") + ")", fmt(Math.sqrt(f.tau2)), fmt(Math.sqrt(q.tau2Lo)) + " to " + fmt(Math.sqrt(q.tau2Hi))], ["I-squared (share of the variation not due to chance)", fmt(f.I2, 0) + "%", fmt(q.I2Lo, 0) + "% to " + fmt(q.I2Hi, 0) + "%"], ["Q test", fmt(f.Q) + " on " + (c.k - 1) + " df", "p " + fmtP(p).replace(/^(\d)/, "= $1")]],
        say: ["The true effects are estimated to vary with a standard deviation of " + fmt(Math.sqrt(f.tau2)) + (c.scale === "log" ? " on the log scale" : "") + "; the data are compatible with anything from " + fmt(Math.sqrt(q.tau2Lo)) + " to " + fmt(Math.sqrt(q.tau2Hi)) + "."].concat(o.model === "common" ? ["The main analysis uses a common-effect model, which ignores this spread."] : []) };
    },
    r: function () { return { code: ["r <- fit(yi, vi, \"REML\", \"wald\")", "q <- confint(r, control = list(tol = 1e-12, maxiter = 10000, tau2.max = 1e4 * max(vi, var(yi))))$random"], checks: [["Q", "r$QE"], ["p of Q", "r$QEp"], ["tau2", "r$tau2"], ["tau2 lower", "q[\"tau^2\", \"ci.lb\"]"], ["tau2 upper", "q[\"tau^2\", \"ci.ub\"]"], ["I2", "r$I2", "1e-4"], ["I2 lower", "q[\"I^2(%)\", \"ci.lb\"]", "1e-4"], ["I2 upper", "q[\"I^2(%)\", \"ci.ub\"]", "1e-4"]] }; },
    text: function () { return "Heterogeneity: tau-squared (REML) and I-squared with Q-profile intervals, and Cochran's Q."; }
  };

  var bayes = {
    id: "bayes", group: "Main result", title: "Bayesian pooled effect", what: "The same average, with outside knowledge about how much studies usually differ.",
    advice: function (d) {
      if (d.k < 2) return { state: "no", why: "Needs at least two usable studies." };
      if (d.scale === "identity" && d.measure !== "SMD") return { state: "caution", why: "The prior must fit the units of your effect; the choices offered suit ratios and standardised differences. Tick it only if they fit." };
      return d.k < 5 ? { state: "on", why: "With " + d.k + " studies the data say little about how much studies differ, so a prior for it helps." } : { state: "off", why: "With " + d.k + " studies the prior matters less; useful as a check." };
    },
    options: function (d) { var v = d.scale === "fisher" ? 0.25 : 0.5; return [{ id: "scale", label: "Prior for the spread (half-normal)", choices: [[0.1, "scale 0.1 (small differences)"], [0.25, "scale 0.25"], [0.5, "scale 0.5 (small to large differences)"], [1, "scale 1 (also very large)"]], value: v, why: "The between-study SD gets a half-normal prior; the average effect gets a flat one." }]; },
    run: function (c, o) { var f = dep("AlmPriorSens", "prior-sensitivity.js").fit(c.y, c.v, { family: "halfNormal", scale: o.scale }); if (!f.ok) throw new Error(f.error);
      return { est: [{ label: "Bayesian, half-normal " + o.scale, mu: f.mean, lo: f.lo, hi: f.hi }], nums: { "posterior mean": f.mean, "credible lower": f.lo, "credible upper": f.hi }, say: ["Bayesian estimate " + U.ci({ mu: f.mean, lo: f.lo, hi: f.hi }, c.scale) + " (posterior mean and 95% credible interval)."],
        warn: c.scale === "identity" && c.measure !== "SMD" ? ["The prior is in the units of your effect: it all but rules out a between-study SD above " + fmt(2.2414 * o.scale) + ". Without a prior it is estimated at " + fmt(Math.sqrt(MA().pool(c.y, c.v, { method: "REML" }).tau2)) + ". If that is near or above the limit, the prior does not fit these units and this interval is not usable."] : [] }; },
    r: function (c, o) { return { code: ["s <- " + o.scale, "part <- function(t) { w <- 1 / (vi + t^2); m <- sum(w * yi) / sum(w); c(m, 1 / sqrt(sum(w)), -0.5 * sum(log(vi + t^2)) - 0.5 * log(sum(w)) - 0.5 * sum(w * (yi - m)^2)) }",
      "g <- seq(0, 12 * s, length.out = 400); top <- max(sapply(g, function(t) part(t)[3]))", "area <- function(h) { f <- function(t) sapply(t, function(u) { p <- part(u); exp(p[3] - top) * dnorm(u, 0, s) * h(p) }); e <- s * c(0, .1, .25, .5, 1, 1.5, 2, 3, 5, 12); sum(sapply(2:length(e), function(i) integrate(f, e[i - 1], e[i], rel.tol = 1e-10, subdivisions = 1000)$value)) }",
      "z <- area(function(p) 1); mid <- area(function(p) p[1]) / z; wide <- 12 * (sqrt(1 / sum(1 / vi)) + s + sd(yi))", "at <- function(q) uniroot(function(x) area(function(p) pnorm((x - p[1]) / p[2])) / z - q, c(mid - wide, mid + wide), tol = 1e-10)$root"], checks: [["posterior mean", "mid"], ["credible lower", "at(0.025)"], ["credible upper", "at(0.975)"]] }; },
    text: function (o) { return "A Bayesian random-effects analysis with a half-normal prior (scale " + o.scale + ") for the between-study standard deviation and a flat prior for the effect."; }
  };

  // ---- counts without continuity corrections ----
  function mh(c, method) {
    var a = c.cell("ev1"), n1 = c.cell("n1"), b = c.cell("ev0"), n0 = c.cell("n0"), k = a.length, i, m = c.measure, N = n1.map(function (x, j) { return x + n0[j]; }), mu, se;
    function sum(f) { var s = 0; for (i = 0; i < k; i++) s += f(a[i], n1[i] - a[i], b[i], n0[i] - b[i], n1[i], n0[i], N[i]); return s; }
    if (method === "peto") {
      if (m !== "OR") throw new Error("The Peto method gives an odds ratio; choose the odds ratio as the effect measure, or Mantel-Haenszel here.");
      var O = sum(function (p, q, r, s, x, y, t) { return p - (p + r) * x / t; }), V = sum(function (p, q, r, s, x, y, t) { return x * y * (p + r) * (q + s) / (t * t * (t - 1)); }); if (!(V > 0)) throw new Error("No events in any study."); mu = O / V; se = 1 / Math.sqrt(V);
    } else if (m === "OR") {
      var R = sum(function (p, q, r, s, x, y, t) { return p * s / t; }), S = sum(function (p, q, r, s, x, y, t) { return q * r / t; }); if (!(R > 0 && S > 0)) throw new Error("The Mantel-Haenszel odds ratio cannot be computed: every event is in the same arm.");
      mu = Math.log(R / S); se = Math.sqrt(0.5 * (sum(function (p, q, r, s, x, y, t) { return (p + s) / t * p * s / t; }) / (R * R) + sum(function (p, q, r, s, x, y, t) { return (p + s) / t * q * r / t + (q + r) / t * p * s / t; }) / (R * S) + sum(function (p, q, r, s, x, y, t) { return (q + r) / t * q * r / t; }) / (S * S)));
    } else if (m === "RR") {
      var R1 = sum(function (p, q, r, s, x, y, t) { return p * y / t; }), S1 = sum(function (p, q, r, s, x, y, t) { return r * x / t; }); if (!(R1 > 0 && S1 > 0)) throw new Error("The Mantel-Haenszel risk ratio cannot be computed: every event is in the same arm.");
      mu = Math.log(R1 / S1); se = Math.sqrt(sum(function (p, q, r, s, x, y, t) { return (x * y * (p + r) - p * r * t) / (t * t); }) / (R1 * S1));
    } else {
      var W = sum(function (p, q, r, s, x, y, t) { return x * y / t; }); mu = sum(function (p, q, r, s, x, y, t) { return (p * y - r * x) / t; }) / W;
      se = Math.sqrt((mu * sum(function (p, q, r, s, x, y, t) { return r * Math.pow(x / t, 2) - p * Math.pow(y / t, 2) + x / t * (y / t) * (y - x) / 2; }) + sum(function (p, q, r, s, x, y, t) { return (p * s + r * q) / t; }) / 2) / (W * W));
    }
    return { mu: mu, se: se, lo: mu - Z * se, hi: mu + Z * se };
  }
  // Mantel-Haenszel without a correction has no answer when every event is in the same arm. Then, and only then, 0.5 is added
  // to the cells of the studies with an empty cell (R: rma.mh(add = c(1/2, 1/2), to = c("only0", "only0"))), and the result says so.
  function mhSafe(c, method) {
    if (method === "peto") return mh(c, method);
    try { return mh(c, method); } catch (e) {
      if (!/same arm/.test(e.message)) throw e;
      var a = c.cell("ev1"), n1 = c.cell("n1"), b = c.cell("ev0"), n0 = c.cell("n0"), z = a.map(function (x, j) { return x === 0 || b[j] === 0 || x === n1[j] || b[j] === n0[j] ? 0.5 : 0; });
      var cc = { measure: c.measure, cell: function (r) { var v = { ev1: a, n1: n1, ev0: b, n0: n0 }[r], w = r === "n1" || r === "n0" ? 2 : 1; return v.map(function (x, j) { return x + w * z[j]; }); } };
      var f = mh(cc, method); f.corrected = true; return f;
    }
  }
  var rare = {
    id: "rare", group: "Main result", title: "Pooling the counts directly (rare events)", what: "Mantel-Haenszel or Peto: uses the events themselves, so nothing has to be added to empty cells.",
    advice: function (d) { if (d.type !== "binary") return { state: "no", why: "Needs events and totals for two arms." }; if (d.k < 2) return { state: "no", why: "Needs at least two usable studies." };
      return d.zeroShare >= 0.25 ? { state: "on", why: Math.round(100 * d.zeroShare) + "% of the studies have an empty cell. Adding 0.5 to those would drive the usual result." } : d.zeroShare > 0 ? { state: "on", why: "Some studies have an empty cell; this shows whether adding 0.5 to them mattered." } : { state: "off", why: "No study has an empty cell, so nothing was added to the counts." }; },
    options: function () { return [{ id: "method", label: "Method", choices: [["mh", "Mantel-Haenszel, no correction"], ["peto", "Peto odds ratio"]], value: "mh", why: "Peto suits very rare events with arms of similar size and modest effects; it can mislead otherwise." }]; },
    run: function (c, o) { var f = mhSafe(c, o.method), n = o.method === "peto" ? "Peto odds ratio" : "Mantel-Haenszel " + c.name; if (!isFinite(f.se)) throw new Error("No usable counts.");
      return { est: [{ label: n, mu: f.mu, lo: f.lo, hi: f.hi }], nums: nums("", f), say: [n + " " + U.ci(f, c.scale) + (f.corrected ? ". Every event is in the same arm, so the method has no answer without a correction: 0.5 was added to the cells of the studies with an empty cell" : ", without adding anything to empty cells") + ". This is a common-effect method."].concat(c.plan.design.doubleZero && c.measure !== "RD" ? [plural(c.plan.design.doubleZero, "study") + " with no events in either arm " + (c.plan.design.doubleZero === 1 ? "adds" : "add") + " nothing to it."] : []), warn: f.corrected ? ["With every event in one arm the result rests on the 0.5 that was added. Read it as a direction, not a size."] : [] }; },
    r: function (c, o) { return { code: ["r <- " + (o.method === "peto" ? "rma.peto(ai = ai, n1i = n1i, ci = ci, n2i = n2i)" : "rma.mh(measure = \"" + c.measure + "\", ai = ai, n1i = n1i, ci = ci, n2i = n2i, " + (mhSafe(c, o.method).corrected ? "add = c(1/2, 1/2), to = c(\"only0\", \"only0\"), " : "") + "correct = FALSE)")], checks: checks("", "r") }; },
    text: function (o) { return o.method === "peto" ? "The Peto odds ratio, without continuity corrections." : "A Mantel-Haenszel analysis without continuity corrections."; }
  };

  // ---- does the answer depend on ... ----
  var loo = {
    id: "loo", group: "Does the answer depend on one choice or one study?", title: "Leave one study out", what: "Repeats the pooled effect without each study in turn.",
    advice: function (d) { return d.k < 3 ? { state: "no", why: "Needs at least three studies." } : { state: "on", why: "Shows whether a single study carries the result." }; },
    run: function (c) {
      var o = c.get("main"), n = {}, f0 = pool(c.y, c.v, o), s0 = U.side(f0, c.scale), diff = [], rows = [], est = c.S.map(function (s, i) {
        var f = pool(c.y.filter(function (_, j) { return j !== i; }), c.v.filter(function (_, j) { return j !== i; }), o); nums("without " + (i + 1) + " ", f, n); rows.push([s.label, U.ci(f, c.scale), o.model === "common" ? "" : fmt(f.I2, 0) + "%"]);
        if (s0 !== null && U.side(f, c.scale) !== s0) diff.push(s.label); return { label: "Without " + s.label, mu: f.mu, lo: f.lo, hi: f.hi }; });
      var m = est.map(function (e) { return U.back(e.mu, c.scale); });
      return { est: est, nums: n, warn: aside(c), head: ["Left out", c.name + " (95% interval)", "I-squared"], rows: rows, say: ["Leaving out one study at a time moves the pooled " + c.name + " between " + fmt(Math.min.apply(null, m)) + " and " + fmt(Math.max.apply(null, m)) + "." + (s0 === null ? "" : diff.length ? " Its conclusion changes without: " + diff.join(", ") + "." : " Its conclusion does not hang on any single study.")] };
    },
    r: function (c) { var ch = []; c.S.forEach(function (_, i) { ["estimate", "lower", "upper"].forEach(function (n, j) { ch.push(["without " + (i + 1) + " " + n, "m[" + (j + 1) + ", " + (i + 1) + "]"]); }); });
      return { code: ["m <- sapply(seq_along(yi), function(i) { r <- fit(yi[-i], vi[-i], " + rOpts(c.get("main")) + "); c(r$b, r$ci.lb, r$ci.ub) })"], checks: ch }; },
    text: function () { return "Leave-one-out analyses with the settings used for the pooled effect."; }
  };
  var models = {
    id: "models", group: "Does the answer depend on one choice or one study?", title: "Other models and intervals", what: "The same studies under a common-effect model and four ways to estimate the spread, each with two kinds of interval.",
    advice: function (d) { return d.k < 3 ? { state: "no", why: "Needs at least three studies." } : { state: "on", why: "Shows at once whether the choice of method matters." }; },
    list: function () { var L = [["Common effect", "FE", "wald"]]; EST.slice(0, 4).forEach(function (e) { L.push([e[0] + ", Wald", e[0], "wald"], [e[0] + ", Hartung-Knapp", e[0], "hk"]); }); return L; },
    run: function (c) { var n = {}, rows = [], est = models.list().map(function (l, i) { var f = pool(c.y, c.v, { model: l[1] === "FE" ? "common" : "random", estimator: l[1], ci: l[2] }); nums(l[0] + " ", f, n); rows.push([l[0], U.ci(f, c.scale), fmt(f.tau2)]); return { label: l[0], mu: f.mu, lo: f.lo, hi: f.hi }; });
      return { est: est, nums: n, warn: aside(c), head: ["Method", c.name + " (95% interval)", "tau-squared"], rows: rows }; },
    r: function () { var code = [], ch = []; models.list().forEach(function (l, i) { code.push("r" + i + " <- fit(yi, vi, \"" + l[1] + "\", \"" + l[2] + "\")"); ch = ch.concat(checks(l[0] + " ", "r" + i)); }); return { code: code, checks: ch }; },
    text: function () { return "Sensitivity to the model: common effect, and DerSimonian-Laird, Paule-Mandel, REML and ML estimates of tau-squared, each with Wald-type and Hartung-Knapp intervals."; }
  };
  var measures = {
    id: "measures", group: "Does the answer depend on one choice or one study?", title: "Other effect measures", what: "The same data as odds ratio, risk ratio and risk difference (or standardised and plain mean difference).",
    advice: function (d) { return d.k < 2 || (d.type !== "binary" && d.type !== "continuous") ? { state: "no", why: d.k < 2 ? "Needs at least two usable studies." : "Only possible when the numbers of each arm are given." } : { state: d.type === "binary" ? "on" : "off", why: d.type === "binary" ? "Relative and absolute effects can look different; both are worth reporting." : "The plain mean difference only makes sense if every study used the same scale." }; },
    run: function (c) {
      var o = c.get("main"), n = {}, rows = (c.det.type === "binary" ? ["OR", "RR", "RD"] : ["SMD", "MD"]).map(function (m) { var fx = A().toEffects(c.table, c.det, { measure: m }), f = pool(fx.studies.map(function (s) { return s.yi; }), fx.studies.map(function (s) { return s.vi; }), o), s = U.side(f, fx.scale); nums(m + " ", f, n);
        return [({ OR: "Odds ratio", RR: "Risk ratio", RD: "Risk difference", SMD: "Standardised mean difference", MD: "Mean difference" })[m], U.ci(f, fx.scale), s === 0 ? "includes no effect" : "excludes no effect", o.model === "common" ? "" : fmt(f.I2, 0) + "%", s]; });
      var same = rows.every(function (r) { return r[4] === rows[0][4]; }); rows = rows.map(function (r) { return r.slice(0, 4); });
      return { nums: n, warn: aside(c), head: ["Measure", "Pooled (95% interval)", "", "I-squared"], rows: rows, say: [same ? "All measures lead to the same conclusion." : "The measures do not all lead to the same conclusion."] };
    },
    r: function (c) { var code = [], ch = []; (c.det.type === "binary" ? ["OR", "RR", "RD"] : ["SMD", "MD"]).forEach(function (m) { code.push("e" + m + " <- " + (c.det.type === "binary" ? "effects_any" : "effects") + "(\"" + m + "\"); r" + m + " <- fit(as.numeric(e" + m + "$yi), as.numeric(e" + m + "$vi), " + rOpts(c.get("main")) + ")"); ch = ch.concat(checks(m + " ", "r" + m)); }); return { code: code, checks: ch }; },
    text: function (o, c) { return "The analysis repeated with " + (c.det.type === "binary" ? "odds ratios, risk ratios and risk differences." : "standardised and plain mean differences."); }
  };
  var cumulative = {
    id: "cumulative", group: "Does the answer depend on one choice or one study?", title: "Cumulative analysis", what: "Adds the studies one at a time and shows how the pooled effect settled.",
    advice: function (d) { return d.k < 3 ? { state: "no", why: "Needs at least three studies." } : d.year && d.k >= 5 ? { state: "on", why: "There is a year column (" + d.year + ")." } : { state: "off", why: d.year ? "Fewer than 5 studies." : "There is no year column; the order would have to be by precision." }; },
    options: function (d) { return [{ id: "order", label: "Order", choices: (d.year ? [["year", "Oldest first (" + d.year + ")"]] : []).concat([["precision", "Most precise first"]]), value: d.year ? "year" : "precision", why: "Most precise first shows whether small studies pull the result." }]; },
    order: function (c, o) { var x = o.order === "year" ? c.col(c.det.mapping.year).map(U.toNum) : c.v; return x.map(function (v, i) { return { v: v, i: i }; }).filter(function (q) { return isFinite(q.v); }).sort(function (a, b) { return a.v - b.v || a.i - b.i; }); },
    run: function (c, o) { var idx = cumulative.order(c, o), n = {}, rows = [], m = c.get("main"); if (idx.length < 3) throw new Error("Fewer than three studies have a year.");
      for (var j = 2; j <= idx.length; j++) { var s = idx.slice(0, j).map(function (q) { return q.i; }), f = pool(s.map(function (i) { return c.y[i]; }), s.map(function (i) { return c.v[i]; }), m); nums("first " + j + " ", f, n); rows.push(["+ " + c.lab[s[j - 1]] + (o.order === "year" ? " (" + idx[j - 1].v + ")" : ""), String(j), U.ci(f, c.scale), U.side(f, c.scale)]); }
      var last = rows[rows.length - 1][3], from = rows.length; while (from > 0 && rows[from - 1][3] === last) from--;
      return { nums: n, head: ["Study added", "Studies", c.name + " (95% interval)"], rows: rows.map(function (r) { return r.slice(0, 3); }), warn: ["Repeated looks at growing data inflate the chance of a false positive; read this as a picture, not as a series of tests."].concat(aside(c)), say: last === null ? [] : [from === 0 ? "The conclusion was the same at every step." : "The conclusion has been the same since " + rows[from][1] + " studies were in."] }; },
    r: function (c, o) { var idx = cumulative.order(c, o).map(function (q) { return q.i + 1; }), ch = []; for (var j = 2; j <= idx.length; j++) ["estimate", "lower", "upper"].forEach(function (n, l) { ch.push(["first " + j + " " + n, "m[" + (l + 1) + ", " + (j - 1) + "]"]); });
      return { code: ["o <- " + U.rVec(idx) + "   # " + (o.order === "year" ? "oldest first" : "most precise first"), "m <- sapply(2:length(o), function(j) { r <- fit(yi[o[1:j]], vi[o[1:j]], " + rOpts(c.get("main")) + "); c(r$b, r$ci.lb, r$ci.ub) })"], checks: ch }; },
    text: function (o) { return "A cumulative meta-analysis, " + (o.order === "year" ? "oldest study first." : "most precise study first."); }
  };

  // ---- small studies and missing studies ----
  var SMALL = "Are small or missing studies a problem?";
  function tenAdvice(d, on, off, needsNull) { return needsNull && d.scale === "logit" ? { state: "no", why: "A single proportion has no \"significant\" result to be selected for." } : d.k < 3 ? { state: "no", why: "Needs at least three studies." } : d.k >= 10 ? { state: on ? "on" : "off", why: on || off } : { state: "caution", why: "Not advised: " + ten(d) + ". With so few it cannot tell bias from chance." }; }
  function pooledN(c) { return c.cell("n1").map(function (x, i) { return x + c.cell("n0")[i]; }); }
  function peters(c) { var a = c.cell("ev1"), b = c.cell("ev0"), N = pooledN(c); return lm(c.y, N.map(function (x) { return 1 / x; }), a.map(function (x, i) { var e = x + b[i], s = N[i] - e; return e > 0 && s > 0 ? 1 / (1 / e + 1 / s) : 0; })); }
  var asym = {
    id: "asym", group: SMALL, title: "Small-study effects", what: "Tests whether small studies give systematically different results (funnel-plot asymmetry).",
    advice: function (d) { return d.scale === "logit" && d.k >= 10 ? { state: "caution", why: "Not advised for proportions: a proportion and its standard error are linked, so Egger's test often raises false alarms when nothing is wrong." } : tenAdvice(d, d.k + " studies: enough to look."); },
    options: function (d) { return [{ id: "test", label: "Test", choices: (d.type === "binary" ? [["peters", "Peters (for counts)"]] : []).concat([["egger", "Egger"]]), value: d.type === "binary" ? "peters" : "egger", why: d.type === "binary" ? "Egger's test raises false alarms with odds ratios, because the effect and its standard error are linked." : d.measure === "SMD" ? "For standardised differences the test can raise false alarms, because the effect and its standard error are linked." : d.scale === "logit" ? "A proportion and its standard error are linked, so this test often raises false alarms." : "The usual test when only effects and standard errors are known." }]; },
    run: function (c, o) { var f = o.test === "peters" ? peters(c) : lm(c.y, c.v.map(Math.sqrt), c.v.map(function (v) { return 1 / v; })); if (!f) throw new Error("The studies are all the same size, or lie exactly on a line, so there is nothing to test.");
      return { nums: { slope: f.b, "standard error": f.sb, p: f.pb }, funnel: true, say: [(o.test === "peters" ? "Peters" : "Egger") + " test: p " + fmtP(f.pb).replace(/^(\d)/, "= $1") + ". " + (f.pb < 0.1 ? "Small studies differ from large ones more than chance would easily give. Missing studies are one explanation; real differences between small and large studies are another." : "No clear sign that small studies differ. That does not show that no studies are missing.")] }; },
    r: function (c, o) { return { code: o.test === "peters" ? ["e <- ai + ci; n <- n1i + n2i", "w <- ifelse(e > 0 & e < n, 1 / (1 / e + 1 / (n - e)), 0)", "s <- coef(summary(lm(yi ~ I(1 / n), weights = w)))"] : ["s <- coef(summary(lm(yi ~ sqrt(vi), weights = 1 / vi)))"], checks: [["slope", "s[2, 1]"], ["standard error", "s[2, 2]"], ["p", "s[2, 4]"]] }; },
    text: function (o) { return "Small-study effects: funnel plot and " + (o.test === "peters" ? "Peters'" : "Egger's") + " test."; }
  };
  var tf = {
    id: "trimfill", group: SMALL, title: "Trim and fill", what: "Fills in the studies that would make the funnel symmetrical and pools again.",
    advice: function (d) { return tenAdvice(d, null, "Assumes that asymmetry means missing studies; reported by many journals, weaker than the selection model.", true); },
    run: function (c) { var f = dep("AlmTrimFill", "trimfill.js").trimAndFill(c.y, c.v, { method: "REML" }); if (f.sideUndetermined) throw new Error("The studies all have the same standard error, so no side can be chosen.");
      return { est: [{ label: "Trim and fill (" + f.k0 + " added)", mu: f.mu, lo: f.ciLo, hi: f.ciHi }], nums: { added: f.k0, estimate: f.mu, lower: f.ciLo, upper: f.ciHi }, say: [plural(f.k0, "study") + " added" + (f.k0 ? " on the " + f.side : "") + "; pooled effect then " + U.ci({ mu: f.mu, lo: f.ciLo, hi: f.ciHi }, c.scale) + " (REML, Wald interval)."] }; },
    r: function () { return { code: ["f <- trimfill(fit(yi, vi, \"REML\", \"wald\"), estimator = \"L0\"); r <- fit(as.numeric(f$yi), as.numeric(f$vi), \"REML\", \"wald\")   # pooled again to full precision"], checks: [["added", "f$k0"]].concat(checks("", "r")) }; },
    text: function () { return "Trim and fill (L0 estimator) as a sensitivity analysis."; }
  };
  var pet = {
    id: "petpeese", group: SMALL, title: "PET-PEESE", what: "Estimates the effect a very large study would be expected to find.",
    advice: function (d) { return tenAdvice(d, null, "A regression-based correction; unstable when the studies differ a lot or are all small.", true); },
    run: function (c) { var w = c.v.map(function (v) { return 1 / v; }), p = lm(c.y, c.v.map(Math.sqrt), w), q = lm(c.y, c.v, w); if (!p || !q) throw new Error("The studies all have the same standard error, so no trend can be fitted.");
      var use = p.pa < 0.1 ? "PEESE" : "PET", f = use === "PET" ? p : q;
      return { est: [{ label: "PET-PEESE (" + use + ")", mu: f.a, lo: f.aLo, hi: f.aHi }], nums: { "PET estimate": p.a, "PET lower": p.aLo, "PET upper": p.aHi, "PET p": p.pa, "PEESE estimate": q.a, "PEESE lower": q.aLo, "PEESE upper": q.aHi },
        say: ["PET " + U.ci({ mu: p.a, lo: p.aLo, hi: p.aHi }, c.scale) + "; PEESE " + U.ci({ mu: q.a, lo: q.aLo, hi: q.aHi }, c.scale) + ". By the usual rule (PET p below 0.10 leads to PEESE) " + use + " is the one to read."] }; },
    r: function () { return { code: ["p <- lm(yi ~ sqrt(vi), weights = 1 / vi); q <- lm(yi ~ vi, weights = 1 / vi)"], checks: [["PET estimate", "coef(p)[1]"], ["PET lower", "confint(p)[1, 1]"], ["PET upper", "confint(p)[1, 2]"], ["PET p", "coef(summary(p))[1, 4]"], ["PEESE estimate", "coef(q)[1]"], ["PEESE lower", "confint(q)[1, 1]"], ["PEESE upper", "confint(q)[1, 2]"]] }; },
    text: function () { return "PET-PEESE: weighted regression of the effect on its standard error, or on its variance if the first gives p below 0.10."; }
  };
  var sel = {
    id: "selection", group: SMALL, title: "Selection model", what: "Models the chance that a study with an unimpressive p-value was never published.",
    advice: function (d) { return tenAdvice(d, null, "The best founded of the three corrections, but needs many studies on both sides of p = 0.05 to be stable.", true); },
    options: function () { return [{ id: "favour", label: "Results favoured for publication", choices: [["auto", "In the direction of the pooled effect"], ["less", "Below no effect"], ["greater", "Above no effect"]], value: "auto", why: "Say which direction authors hoped for, if you know it." }]; },
    run: function (c, o) {
      var base = MA().pool(c.y, c.v, { method: "ML" }), s = o.favour === "less" || (o.favour === "auto" && base.mu < 0) ? -1 : 1, y = c.y.map(function (x) { return s * x; }), sig = y.filter(function (x, i) { return x / Math.sqrt(c.v[i]) > Z; }).length;
      if (sig < 1 || sig > c.k - 1) throw new Error("Every study is on the same side of p = 0.05 (in the favoured direction), so the model cannot be fitted.");
      var f = dep("AlmSelModel", "selmodel.js").fit(y, c.v, { steps: [0.025] }), d = f.delta[1]; if (!isFinite(f.se)) throw new Error("The model did not settle on an answer for these studies.");
      if (d > 50 || d < 0.01) throw new Error("The estimated chance of publication ran to its limit, so the model gives no usable answer for these studies.");
      var e = { mu: s * f.mu, lo: s * f.mu - Z * f.se, hi: s * f.mu + Z * f.se };
      return { est: [{ label: "Selection model", mu: e.mu, lo: e.lo, hi: e.hi }], sign: s, nums: { estimate: e.mu, "standard error": f.se, "relative chance of publication": d, "p of selection": f.LRTp }, warn: sig < 4 || c.k - sig < 4 ? ["Only " + plural(Math.min(sig, c.k - sig), "study") + (Math.min(sig, c.k - sig) === 1 ? " is" : " are") + " on one side of p = 0.05, so this is unstable."] : [],
        say: ["Allowing for selective publication, " + U.ci(e, c.scale) + ". A study without a result significant in the favoured direction is estimated to be " + fmt(d) + " times as likely to appear as one with it (test for selection p " + fmtP(f.LRTp).replace(/^(\d)/, "= $1") + ")."] };
    },
    r: function (c, o, res) { return { code: ["b <- fit(" + (res.sign < 0 ? "-yi" : "yi") + ", vi, \"ML\", \"wald\"); r <- NULL   # three optimisers, three starting values; the fit with the highest likelihood is kept", "for (s0 in c(1, 0.2, 4)) for (o in c(\"optim\", \"nlminb\", \"Nelder-Mead\")) { q <- tryCatch(suppressWarnings(selmodel(b, type = \"stepfun\", steps = 0.025, alternative = \"greater\", control = list(optimizer = o, delta.init = c(1, s0)))), error = function(e) NULL); if (!is.null(q) && (is.null(r) || as.numeric(logLik(q)) > as.numeric(logLik(r)))) r <- q }"], checks: [["estimate", (res.sign < 0 ? "-" : "") + "r$beta[1]", "1e-3"], ["standard error", "r$se[1]", "1e-3"], ["relative chance of publication", "r$delta[2]", "5e-3"], ["p of selection", "r$LRTp", "1e-3"]] }; },
    text: function () { return "A step-function selection model (one step at one-sided p = 0.025, maximum likelihood)."; }
  };

  // ---- columns that may explain differences: one analysis per column ----
  var WHY = "What might explain differences?";
  function budget(d) { return Math.floor(d.k / 10); }
  function modAdvice(d, m, what) { var rank = d.moderators.indexOf(m) + 1, b = budget(d);
    return m.filled < 4 ? { state: "no", why: "Fewer than four studies have a value." } : b === 0 ? { state: "caution", why: "Not advised: " + ten(d) + " per characteristic. A chance finding is likely." } : rank <= b ? { state: "on", why: "Your table has the column \"" + m.name + "\" and " + d.k + " studies allow " + plural(b, "characteristic") + "." } : { state: "caution", why: d.k + " studies allow " + plural(b, "characteristic") + " (10 studies each), and one that comes earlier in your table is already ticked. Swap them if this one matters more." }; }
  function subgroup(m) { return {
    id: "sub:" + m.name, group: WHY, title: "Subgroups by " + m.name, what: "The pooled effect in each group, and a test of whether the groups differ.",
    advice: function (d) { return modAdvice(d, m); },
    options: function () { return [{ id: "tau", label: "Spread between studies", choices: [["separate", "Its own in each group"], ["common", "The same in all groups"]], value: m.usable < m.groups ? "common" : "separate", why: m.usable < m.groups ? "Some groups have a single study, which cannot have a spread of its own." : "Lets the groups differ in how consistent they are." }]; },
    groups: function (c) { var g = c.col(m.index).map(function (x) { return U.blank(x) ? null : String(x).trim(); }), L = []; g.forEach(function (x) { if (x !== null && L.indexOf(x) < 0) L.push(x); }); return { of: g, levels: L }; },
    run: function (c, o) {
      var G = this.groups(c), n = {}, rows = [], warn = [], main = c.get("main"), mo = { model: "random", estimator: "REML", ci: main.ci || "cochrane" }, L = G.levels, res, p, small, none = G.of.filter(function (x) { return x === null; }).length;
      function pick(l) { return G.of.map(function (x, i) { return x === l ? i : -1; }).filter(function (i) { return i >= 0; }); }
      if (o.tau === "separate") {
        small = L.filter(function (l) { return pick(l).length < 2; }); L = L.filter(function (l) { return pick(l).length >= 2; }); if (L.length < 2) throw new Error("Fewer than two groups have two or more studies.");
        res = L.map(function (l) { var i = pick(l), y = i.map(function (j) { return c.y[j]; }), v = i.map(function (j) { return c.v[j]; }), f = pool(y, v, mo); f.w = pool(y, v, { model: "random", estimator: "REML", ci: "wald" }).se; f.l = l; return f; });
        var W = 0, m0 = 0, Q = 0; res.forEach(function (f) { W += 1 / (f.w * f.w); m0 += f.mu / (f.w * f.w); }); m0 /= W; res.forEach(function (f) { Q += Math.pow((f.mu - m0) / f.w, 2); }); p = T().pchisqUpper(Q, L.length - 1); n["test statistic"] = Q;
        if (small.length) warn.push("Left out, with one study each: " + small.join(", ") + ".");
      } else {
        var idx = G.of.map(function (x, i) { return x === null ? -1 : i; }).filter(function (i) { return i >= 0; }), y = idx.map(function (i) { return c.y[i]; }), v = idx.map(function (i) { return c.v[i]; }), hk = mo.ci === "wald" ? "z" : mo.ci === "floor" ? "floor" : "hk";
        var X = idx.map(function (i) { return L.map(function (l, j) { return j === 0 || G.of[i] === l ? 1 : 0; }); }), r = U.regress(y, v, X, { test: hk }); if (!r) throw new Error("Too few studies for this many groups.");
        var X2 = idx.map(function (i) { return L.map(function (l) { return G.of[i] === l ? 1 : 0; }); }), r2 = U.regress(y, v, X2, { test: hk, tau2: r.tau2 }), om = r.omnibus(); p = om.p; n["test statistic"] = om.stat; n.tau2 = r.tau2;
        res = L.map(function (l, j) { return { l: l, k: pick(l).length, mu: r2.beta[j], lo: r2.beta[j] - r2.crit * r2.se[j], hi: r2.beta[j] + r2.crit * r2.se[j], tau2: r.tau2 }; });
      }
      n.p = p; res.forEach(function (f, j) { nums("group " + (j + 1) + " ", f, n); rows.push([f.l, String(f.k), U.ci(f, c.scale), fmt(f.tau2)]); }); if (none) warn.push(plural(none, "study") + (none === 1 ? " has" : " have") + " no value in this column.");
      return { est: res.map(function (f) { return { label: m.name + ": " + f.l, mu: f.mu, lo: f.lo, hi: f.hi, compare: false }; }), nums: n, head: [m.name, "Studies", c.name + " (95% interval)", "tau-squared"], rows: rows, warn: warn, levels: L, forest: true,
        say: ["Difference between the groups: p " + fmtP(p).replace(/^(\d)/, "= $1") + ", " + sideWords(p) + ". Studies were not randomised to these groups, so a difference may have another cause."] };
    },
    r: function (c, o, res) { var L = res.levels, G = this.groups(c), ch = [["test statistic", "Q"], ["p", "p"], ["tau2", "t2"]], ciR = U.rStr((c.get("main").ci) || "cochrane"); L.forEach(function (_, j) { ["estimate", "lower", "upper"].forEach(function (n, l) { ch.push(["group " + (j + 1) + " " + n, "m[" + (l + 1) + ", " + (j + 1) + "]"]); }); });
      var code = ["g <- c(" + G.of.map(function (x) { return x === null ? "NA" : U.rStr(x); }).join(", ") + ")", "L <- c(" + L.map(U.rStr).join(", ") + ")", "t2 <- NA"];
      if (o.tau === "separate") code.push("m <- sapply(L, function(l) { i <- which(g == l); r <- fit(yi[i], vi[i], \"REML\", " + ciR + "); w <- fit(yi[i], vi[i], \"REML\", \"wald\"); c(r$b, r$ci.lb, r$ci.ub, w$se) })", "b <- rma(m[1, ], sei = m[4, ], mods = ~ factor(L), method = \"FE\")", "Q <- b$QM; p <- b$QMp");
      else { var t = c.get("main").ci === "wald" ? "z" : c.get("main").ci === "floor" ? "adhoc" : "knha"; code.push("i <- !is.na(g); f <- factor(g[i], levels = L)", "b <- rma(yi[i], vi[i], mods = ~ f, method = \"REML\", test = \"" + t + "\", control = ctl)", "Q <- b$QM; p <- b$QMp; t2 <- b$tau2", "a <- rma(yi[i], vi[i], mods = ~ f - 1, method = \"REML\", test = \"" + t + "\", tau2 = b$tau2)", "m <- rbind(as.numeric(a$b), a$ci.lb, a$ci.ub)"); }
      return { code: code, checks: ch }; },
    text: function (o) { return "Subgroups by " + m.name + " (REML; tau-squared " + (o.tau === "separate" ? "estimated within each group" : "common to the groups") + "), with a test for a difference between them."; } }; }
  function metareg(m) { return {
    id: "reg:" + m.name, group: WHY, title: "Trend with " + m.name, what: "Meta-regression: does the effect change as this number goes up?",
    advice: function (d) { return modAdvice(d, m); },
    options: function () { return [{ id: "test", label: "Interval", choices: [["hk", "Knapp-Hartung"], ["z", "Wald (normal)"]], value: "hk", why: "Allows for the between-study variance being estimated." }]; },
    xy: function (c) { var x = c.col(m.index).map(U.toNum), i = x.map(function (q, j) { return isFinite(q) ? j : -1; }).filter(function (j) { return j >= 0; }); return { x: i.map(function (j) { return x[j]; }), y: i.map(function (j) { return c.y[j]; }), v: i.map(function (j) { return c.v[j]; }), lab: i.map(function (j) { return c.lab[j]; }) }; },
    run: function (c, o) {
      var d = this.xy(c), k = d.y.length; if (k < 4) throw new Error("Fewer than four studies have a number in this column.");
      var mx = d.x.reduce(function (a, b) { return a + b; }, 0) / k, sx = Math.sqrt(d.x.reduce(function (a, b) { return a + (b - mx) * (b - mx); }, 0) / (k - 1)); if (!(sx > 0)) throw new Error("Every study has the same value.");
      var r = U.regress(d.y, d.v, d.x.map(function (x) { return [1, (x - mx) / sx]; }), { test: o.test === "hk" ? "hk" : "z" }), b = r.beta[1] / sx, se = r.se[1] / sx, t = b / se, p = r.hk ? T().p2t(t, r.df) : T().p2norm(t), t0 = MA().pool(d.y, d.v, { method: "REML" }).tau2, R2 = t0 > 0 ? Math.max(0, 100 * (t0 - r.tau2) / t0) : null;
      var n = { slope: b, "slope lower": b - r.crit * se, "slope upper": b + r.crit * se, p: p, tau2: r.tau2 }; if (R2 !== null) n.R2 = R2;
      var per = c.scale === "log" ? "Each step of 1 in " + m.name + " multiplies the " + c.name + " by " + fmt(Math.exp(b)) + " (" + fmt(Math.exp(n["slope lower"])) + " to " + fmt(Math.exp(n["slope upper"])) + ")" : "Each step of 1 in " + m.name + " changes the effect by " + fmt(b) + " (" + fmt(n["slope lower"]) + " to " + fmt(n["slope upper"]) + ")" + (c.scale === "identity" ? "" : " on the analysis scale");
      return { nums: n, bubble: { x: d.x, y: d.y, v: d.v, lab: d.lab, a: r.beta[0] - b * mx, b: b, tau2: r.tau2, name: m.name }, say: [per + "; p " + fmtP(p).replace(/^(\d)/, "= $1") + "." + (R2 === null ? "" : " It accounts for " + fmt(R2, 0) + "% of the between-study variance."), "This compares studies, not people: a trend across studies need not hold within them."], warn: k < c.k ? [(c.k - k) + " of the studies have no number in this column and are left out here."] : [] };
    },
    r: function (c, o) { var x = c.col(m.index).map(U.toNum), t = o.test === "hk" ? "knha" : "z"; return { code: ["x <- " + U.rVec(x), "i <- !is.na(x); x <- x[i]; s <- sd(x); u <- (x - mean(x)) / s", "r <- rma(yi[i], vi[i], mods = ~ u, method = \"REML\", test = \"" + t + "\", control = ctl)", "r0 <- fit(yi[i], vi[i], \"REML\", \"wald\")"], checks: [["slope", "r$beta[2] / s"], ["slope lower", "r$ci.lb[2] / s"], ["slope upper", "r$ci.ub[2] / s"], ["p", "r$pval[2]"], ["tau2", "r$tau2"], ["R2", "max(0, 100 * (r0$tau2 - r$tau2) / r0$tau2)", "1e-4"]] }; },
    text: function () { return "Random-effects meta-regression on " + m.name + " (REML, Knapp-Hartung unless stated otherwise)."; } }; }

  var fixed = [main, rare, bayes, het];
  function expand(d) { return fixed.concat(d.moderators.map(function (m) { return m.kind === "number" ? metareg(m) : subgroup(m); }), [loo, models, measures, cumulative, asym, sel, pet, tf]); }

  // ---------- R prelude ----------
  function prelude(c) {
    var t = c.det.type, L = ["lab <- c(" + c.lab.map(U.rStr).join(", ") + ")"], col = function (r) { return U.rVec(c.cell(r)); };
    if (t === "binary") L.push("ai <- " + col("ev1") + "; n1i <- " + col("n1"), "ci <- " + col("ev0") + "; n2i <- " + col("n0"), "# a study with an empty cell: 0.5 is added for the risk difference; for ratios the amount follows the arm sizes (0.5 when they are equal)",
      "tacc <- function(m, a, n1, cc, n2) { z0 <- a == 0 | cc == 0 | a == n1 | cc == n2; kt <- ifelse(z0, if (m == \"RD\") 0.5 else n1 / (n1 + n2), 0); kc <- ifelse(z0, if (m == \"RD\") 0.5 else n2 / (n1 + n2), 0)", "  escalc(measure = m, ai = a + kt, bi = n1 - a + kt, ci = cc + kc, di = n2 - cc + kc, add = 0, drop00 = FALSE) }",
      "effects <- function(m) tacc(m, ai, n1i, ci, n2i)");
    if (t === "binary") { // every row with usable counts, for the comparison of measures: which studies say nothing depends on the measure
      var rows = c.S.map(function (s) { return s.row; }).concat((c.fx.noEvents || []).map(function (s) { return s.row; })).sort(function (x, y) { return x - y; }), all = function (r) { return U.rVec(rows.map(function (i) { return U.toNum(c.table.rows[i - 1][c.det.mapping[r]]); })); };
      L.push("# studies with no events in either arm are left out of ratios; with only events in both arms, out of the odds ratio", "a_all <- " + all("ev1") + "; n1_all <- " + all("n1"), "c_all <- " + all("ev0") + "; n2_all <- " + all("n0"),
        "effects_any <- function(m) { keep <- if (m == \"RD\") rep(TRUE, length(a_all)) else if (m == \"OR\") !((a_all == 0 & c_all == 0) | (a_all == n1_all & c_all == n2_all)) else !(a_all == 0 & c_all == 0)", "  tacc(m, a_all[keep], n1_all[keep], c_all[keep], n2_all[keep]) }");
    }
    else if (t === "continuous") L.push("m1i <- " + col("m1") + "; sd1i <- " + col("sd1") + "; n1i <- " + col("n1"), "m2i <- " + col("m0") + "; sd2i <- " + col("sd0") + "; n2i <- " + col("n0"), "effects <- function(m) escalc(measure = m, m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i)");
    else if (t === "correlation") L.push("ri <- " + col("r") + "; ni <- " + col("n"), "effects <- function(m) escalc(measure = m, ri = ri, ni = ni)");
    else if (t === "proportion") L.push("xi <- " + col("events") + "; ni <- " + col("total"), "effects <- function(m) escalc(measure = m, xi = xi, ni = ni, add = 1/2, to = \"only0\")");
    if (t === "effect-se" || t === "effect-ci") L.push("yi <- " + U.rVec(c.y) + (c.scale === "log" ? "   # log scale" : ""), "vi <- " + U.rVec(c.v)); else L.push("e <- effects(\"" + c.measure + "\"); yi <- as.numeric(e$yi); vi <- as.numeric(e$vi)");
    return L.concat(["ctl <- list(threshold = 1e-10, tol = 1e-12, maxiter = 5000)", "# The likelihood can have more than one top and rma can stop at a lower one: ML and REML start from two places and the better fit is kept.",
      "one_fit <- function(y, v, method, test) {", "  ctl$tau2.max <- max(100, 10 * max(y^2)); try1 <- function(...) tryCatch(rma(y, v, method = method, test = test, control = c(ctl, list(...))), error = function(e) rma(y, v, method = method, test = test, control = list(threshold = 1e-8, stepadj = 0.5, maxiter = 10000)))",
      "  r <- try1(); if (method %in% c(\"ML\", \"REML\") && length(y) > 2) { q <- try1(tau2.init = var(y)); if (as.numeric(logLik(q)) > as.numeric(logLik(r)) + 1e-9) r <- q }", "  r", "}",
      "# ci: Cochrane's rule = Hartung-Knapp if there are more than two studies and tau-squared is above zero, else Wald; hk3 = Hartung-Knapp if there are more than two studies, else Wald", "fit <- function(y, v, method, ci) {", "  r <- one_fit(y, v, method, \"z\")", "  if (method == \"FE\" || length(y) < 2 || ci == \"wald\" || (ci == \"hk3\" && length(y) < 3) || (ci == \"cochrane\" && (length(y) < 3 || r$tau2 <= 1e-6 * mean(v)))) return(r)", "  one_fit(y, v, method, if (ci == \"floor\") \"adhoc\" else \"knha\")", "}", ""]);
  }

  P.register(["binary", "continuous", "effect-se", "effect-ci", "correlation", "proportion"], {
    design: design, context: context, expand: expand, analyses: fixed, primaryIds: ["main", "rare", "bayes"],
    // The random-effects analysis stays the main one whatever the share of empty cells: Mantel-Haenszel is a common-effect
    // method and its interval is too narrow when the studies differ (benchmark/known-truth). It is shown beside the main result.
    primary: function (d) { return { id: "main", why: "" }; },
    r: { packages: ["metafor"], prelude: prelude }
  });
  if (isNode) module.exports = { moderators: moderators, pool: pool, lm: lm, mh: mh };
})(typeof window !== "undefined" ? window : globalThis);
