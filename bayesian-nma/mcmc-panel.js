/* bayesian-nma/mcmc-panel.js
 * Panel "Bayesian network meta-analysis by MCMC" for the bayesian-nma page: the consistency models of the R package
 * gemtc (mtc.model / mtc.run), sampled in the browser by mcmc-engine.js. No JAGS, no server.
 *
 * Has its own data box (one line per arm) and does not change the quick weighted-least-squares analysis above it.
 *   binomial:  study, treatment, responders, sampleSize          (log odds ratios)
 *   Poisson:   study, treatment, events, exposure                (log rate ratios)
 *   normal:    study, treatment, mean, standard error            (mean differences)
 *              or study, treatment, mean, standard deviation, sample size
 *   contrasts: study, treatment, difference from the study's baseline arm, standard error
 *              (the baseline arm has NA as difference; its standard error is needed in studies of three or more arms)
 *
 * The chains run in short slices on a timer so the page stays responsive and the run can be stopped.
 * Works under Node (module.exports) for tests: parse, toData, analyse, toCSV, rScript.
 */
(function (global) {
  "use strict";
  var api = {};
  function engine() { return global.AlmBnmaMcmc || (typeof require === "function" ? require("./mcmc-engine.js") : null); }

  var KINDS = {
    binom: { label: "Event counts (binomial, log odds ratio)", likelihood: "binom", cols: "study, treatment, responders, sample size", scale: "log odds ratio", ratio: "Odds ratio", gemtc: 'likelihood = "binom", link = "logit"' },
    poisson: { label: "Events and exposure time (Poisson, log rate ratio)", likelihood: "poisson", cols: "study, treatment, events, exposure", scale: "log rate ratio", ratio: "Rate ratio", gemtc: 'likelihood = "poisson", link = "log"' },
    normal: { label: "Arm means (normal, mean difference)", likelihood: "normal", cols: "study, treatment, mean, standard error (or mean, SD, sample size)", scale: "mean difference", ratio: null, gemtc: 'likelihood = "normal", link = "identity"' },
    contrast: { label: "Differences against a baseline arm (normal)", likelihood: "normal", cols: "study, treatment, difference (NA on the baseline arm), standard error", scale: "difference", ratio: null, gemtc: 'likelihood = "normal", link = "identity"' }
  };
  api.KINDS = KINDS;

  // ---- input ----
  function isNA(x) { return x === "" || /^(na|nan|null|\.)$/i.test(x); }
  var PLAIN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/, INF = /^[+-]?inf(?:inity)?$/i;
  function parse(text, kind) {
    if (!KINDS[kind]) throw new Error("unknown kind of data: " + kind);
    var rows = [], errors = [], seen = Object.create(null), badStudy = Object.create(null), lines = String(text == null ? "" : text).split(/\r?\n/), first = true;
    lines.forEach(function (raw, idx) {
      var line = raw.trim(); if (!line || line.charAt(0) === "#") return;
      var parts = (line.indexOf("\t") >= 0 ? line.split("\t") : line.indexOf(";") >= 0 ? line.split(";") : line.split(",")).map(function (x) { return x.trim(); });
      var at = "Line " + (idx + 1) + ": ";
      // "Infinity" and "-Inf" are words without digits too, but they are values to refuse, not column names
      if (first) { first = false; if (parts.length >= 4 && !isNA(parts[2]) && !isFinite(Number(parts[2])) && !isFinite(Number(parts[3])) && !/\d/.test(parts[2]) && !/\d/.test(parts[3]) && !INF.test(parts[2]) && !INF.test(parts[3])) return; } // header: words, no digits (a number with a decimal comma is a data line and is refused below)
      if (parts.length < 4) { errors.push(at + "needs " + KINDS[kind].cols + "."); return; }
      // more fields than the layout has: most often a decimal comma between comma-separated fields, which would shift every number
      var used = parts.length; while (used > 0 && parts[used - 1] === "") used--;
      var most = kind === "normal" ? 5 : 4;
      if (used > most) { errors.push(at + used + " fields where " + (kind === "normal" ? "4 or 5" : "4") + " are expected (" + KINDS[kind].cols + "). Write decimals with a point (0.5, not 0,5)."); return; }
      if (!parts[0] || !parts[1]) { errors.push(at + "study and treatment must not be empty."); return; }
      var key = parts[0] + "\u0000" + parts[1];
      if (seen[key]) { errors.push(at + "study " + parts[0] + " already has an arm of " + parts[1] + " (line " + seen[key] + ")."); return; }
      // A number is a plain decimal (12, -0.5, .5, 1e-3). Number() alone also reads "0x10" as 16, "0b11" as 3 and
      // "Infinity", which then ran: an infinite count or sample size never came back from the sampler.
      var odd = [parts[2], parts[3], parts.length > 4 ? parts[4] : ""].filter(function (x) { return !isNA(x) && !PLAIN.test(x); });
      if (odd.length) { errors.push(at + "\u201c" + odd[0] + "\u201d is not a plain decimal number (write 12, -0.5 or 1e-3, with a point for decimals; NA for a missing value)."); return; }
      var a = isNA(parts[2]) ? NaN : Number(parts[2]), b = isNA(parts[3]) ? NaN : Number(parts[3]), c = parts.length > 4 && !isNA(parts[4]) ? Number(parts[4]) : NaN;
      if ([a, b, c].some(function (v) { return v === Infinity || v === -Infinity; })) { errors.push(at + "a value is too large to be read as a number."); return; }
      var row = { study: parts[0], treatment: parts[1], line: idx + 1 };
      if (kind === "binom") {
        if (!(a >= 0) || !(b > 0) || a > b || Math.floor(a) !== a || Math.floor(b) !== b) { errors.push(at + "responders and sample size must be whole numbers with 0 <= responders <= sample size."); return; }
        row.responders = a; row.sampleSize = b;
      } else if (kind === "poisson") {
        if (!(a >= 0) || Math.floor(a) !== a || !(b > 0) || !isFinite(b)) { errors.push(at + "events must be a whole number of 0 or more and exposure a number above 0."); return; }
        row.responders = a; row.exposure = b;
      } else if (kind === "normal") {
        if (!isFinite(a)) { errors.push(at + "the mean must be a number."); return; }
        if (parts.length > 4 && parts[4] !== "") {
          if (!(b > 0) || !(c > 0) || !isFinite(b) || !isFinite(c)) { errors.push(at + "standard deviation and sample size must be numbers above 0."); return; }
          row.mean = a; row.stdErr = b / Math.sqrt(c); row.stdDev = b; row.sampleSize = c;
        } else {
          if (!(b > 0) || !isFinite(b)) { errors.push(at + "the standard error must be a number above 0."); return; }
          row.mean = a; row.stdErr = b;
        }
      } else {
        if (!isNA(parts[2]) && !isFinite(a)) { errors.push(at + "the difference must be a number, or NA on the baseline arm."); return; }
        if (!isNA(parts[3]) && (!(b > 0) || !isFinite(b))) { errors.push(at + "the standard error must be a number above 0."); return; }
        if (isFinite(a) && !(b > 0)) { errors.push(at + "a difference needs its standard error."); return; }
        row.diff = isFinite(a) ? a : null; row.stdErr = b > 0 ? b : null;
      }
      seen[key] = idx + 1; rows.push(row);
    });
    // a study with a refused line is not also reported as having too few arms
    errors.forEach(function (e) { var m = /^Line (\d+): /.exec(e); if (m) { var st = (lines[+m[1] - 1].trim().split(/[\t;,]/)[0] || "").trim(); if (st) badStudy[st] = true; } });
    // per study
    var by = Object.create(null), order = [];
    rows.forEach(function (r) { if (!by[r.study]) { by[r.study] = []; order.push(r.study); } by[r.study].push(r); });
    order.forEach(function (s) {
      var arms = by[s];
      if (badStudy[s]) return;
      if (arms.length < 2) { errors.push("Study " + s + " has one arm only (line " + arms[0].line + "); a study needs at least two."); return; }
      if (kind === "contrast") {
        var base = arms.filter(function (r) { return r.diff === null; });
        if (base.length !== 1) { errors.push("Study " + s + ": exactly one arm, the baseline, must have NA as its difference (found " + base.length + ")."); return; }
        if (arms.length > 2 && !(base[0].stdErr > 0)) errors.push("Study " + s + " has " + arms.length + " arms, so the standard error of its baseline arm is needed (it gives the correlation between the differences).");
        // Var(difference) = Var(baseline arm) + Var(other arm), so the baseline SE is below the SE of every difference.
        // One that is not (variances typed as SEs, or the SE of another arm) gives a covariance matrix that is not
        // positive definite; it was accepted and the run returned effects of order 1e50.
        else if (arms.length > 2) {
          var least = Math.min.apply(null, arms.filter(function (r) { return r.diff !== null; }).map(function (r) { return r.stdErr; }));
          if (!(base[0].stdErr < least)) errors.push("Study " + s + ": the standard error of the baseline arm (" + base[0].stdErr + ") must be smaller than the standard error of every difference (smallest: " + least + "), because the variance of a difference is the variance of the baseline arm plus that of the other arm. Check that these are standard errors, not variances, and that the baseline value is the standard error of the baseline arm's own mean.");
        }
      }
    });
    var trts = []; rows.forEach(function (r) { if (trts.indexOf(r.treatment) < 0) trts.push(r.treatment); }); trts.sort(function (x, y) { return x < y ? -1 : x > y ? 1 : 0; });
    return { kind: kind, rows: rows, errors: errors, studies: order, treatments: trts };
  }
  function toData(parsed) { return parsed.kind === "contrast" ? { ab: [], re: parsed.rows } : { ab: parsed.rows, re: [] }; }
  // the page's own contrast lines "A, B, effect, SE" (effect of A against B) as two-arm contrast studies.
  // pageParse is the quick analysis's own parser (window.__almBNMAParse): the lines are read exactly as that analysis
  // reads them, and if it refuses any line nothing is copied (the error names the line). Standing alone (no page),
  // the same rule is applied here: four fields, two different names, two whole decimal numbers, SE above 0.
  // It used to read each line with parseFloat and skip what it could not read, so "A, B, -0,32, 0,08" was copied as
  // effect 0 with SE 32, "-0.32x" as -0.32, and unreadable lines vanished: the MCMC panel analysed other data than
  // the box above shows.
  function fromPageContrasts(text, pageParse) {
    pageParse = pageParse || global.__almBNMAParse;
    var rows = [], NUM = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
    if (typeof pageParse === "function") {
      var parsed = pageParse(String(text == null ? "" : text));
      if (parsed.errors && parsed.errors.length) throw new Error("line " + parsed.errors[0].line + ": " + parsed.errors[0].reason + (parsed.errors.length > 1 ? " (and " + (parsed.errors.length - 1) + " more)" : ""));
      rows = parsed.rows;
    } else {
      var first = true;
      String(text == null ? "" : text).split(/\r?\n/).forEach(function (l, i) {
        var t = l.trim(); if (!t || t.charAt(0) === "#") return;
        var p = t.split(",").map(function (x) { return x.trim(); }), header = first && p.length === 4 && !/\d/.test(p[2]) && !/\d/.test(p[3]) && /^[A-Za-z]/.test(p[2]) && /^[A-Za-z]/.test(p[3]) && !/^[+-]?inf/i.test(p[2]) && !/^(na|nan)$/i.test(p[2]);
        first = false; if (header) return;
        if (p.length !== 4 || !p[0] || !p[1] || p[0] === p[1] || !NUM.test(p[2]) || !NUM.test(p[3]) || !isFinite(Number(p[2])) || !(Number(p[3]) > 0) || !isFinite(Number(p[3])))
          throw new Error("line " + (i + 1) + ": expected treatmentA, treatmentB, effect, SE with two different treatments, whole decimal numbers and an SE above 0");
        rows.push({ A: p[0], B: p[1], te: Number(p[2]), se: Number(p[3]) });
      });
    }
    var out = [];
    rows.forEach(function (r, k) { out.push("row" + (k + 1) + ", " + r.B + ", NA, NA", "row" + (k + 1) + ", " + r.A + ", " + r.te + ", " + r.se); });
    return out.join("\n");
  }

  // ---- analysis (synchronous; the page uses start/advance itself) ----
  function settings(o) {
    o = o || {};
    function int(v, def, lo, hi, name) { if (v === undefined || v === null || v === "") return def; var x = Number(v); if (!isFinite(x) || Math.floor(x) !== x || x < lo || x > hi) throw new Error(name + " must be a whole number from " + lo + " to " + hi + "."); return x; }
    var s = { nChain: int(o.nChain, 4, 1, 8, "Chains"), nAdapt: int(o.nAdapt, 5000, 100, 1000000, "Adaptation"), nIter: int(o.nIter, 20000, 200, 5000000, "Iterations"), thin: int(o.thin, 1, 1, 1000, "Thinning"), seed: int(o.seed, 20261216, 0, 4294967295, "Seed") };
    if (Math.floor(s.nIter / s.thin) < 100) throw new Error("Fewer than 100 draws per chain would be kept; raise the iterations or lower the thinning.");
    return s;
  }
  function buildModel(parsed, opts) {
    if (parsed.errors.length) throw new Error(parsed.errors[0]);
    if (!parsed.rows.length) throw new Error("No arm data.");
    opts = opts || {};
    if (opts.reference && parsed.treatments.indexOf(opts.reference) < 0) throw new Error("Reference treatment " + opts.reference + " is not in the data.");
    return engine().model(toData(parsed), { likelihood: KINDS[parsed.kind].likelihood, linearModel: opts.linearModel === "fixed" ? "fixed" : "random", reference: opts.reference || parsed.treatments[0] });
  }
  // everything the panel shows, from the engine's summary
  function report(parsed, res, direction) {
    var mdl = res.model, ref = mdl.reference, E = engine();
    direction = E.direction(direction);   // refuses a direction it does not recognise (it used to mean "high")
    var vsRef = res.relative.filter(function (c) { return c.t1 === ref; });
    var rank = E.ranking(res, direction).map(function (r) { var mr = 0; r.probs.forEach(function (p, k) { mr += (k + 1) * p; }); r.meanRank = mr; return r; });
    var cols = vsRef.concat(res.sd ? [res.sd] : []), maxRhat = 0, minEss = Infinity;
    cols.forEach(function (c) { if (c.rhat > maxRhat) maxRhat = c.rhat; if (c.ess < minEss) minEss = c.ess; });
    var warnings = [];
    // Random effects with as many study contrasts as basic parameters (a tree of single studies, or one study): no
    // comparison is informed twice, so the data cannot tell heterogeneity from sampling error. The heterogeneity SD
    // then comes back as its prior, Uniform(0, om.scale), and widens every interval accordingly. Said in words: the
    // numbers look like any other result (R-hat 1.00).
    if (mdl.linearModel === "random" && mdl.M <= mdl.nb) warnings.push("The data hold no information on heterogeneity: every comparison rests on one study and no loop is closed (" + mdl.M + " study contrast" + (mdl.M === 1 ? "" : "s") + " for " + mdl.nb + " effect" + (mdl.nb === 1 ? "" : "s") + "). The heterogeneity SD shown is its prior, uniform from 0 to " + mdl.hyUpper.toPrecision(3) + ", and the credible intervals are as wide as that prior makes them. The fixed effect model does not depend on it.");
    if (res.run.nChain < 2) warnings.push("One chain only: R-hat then compares the two halves of that chain and is a weak check. Use at least two chains.");
    if (maxRhat > 1.05) warnings.push("R-hat is " + maxRhat.toFixed(3) + " for at least one quantity (above 1.05): the chains have not settled on the same distribution. Run more iterations before using these numbers.");
    if (minEss < 400) warnings.push("The smallest effective sample size is " + Math.round(minEss) + " (below 400): the ends of the 95% intervals are still noisy. Run more iterations.");
    return { kind: parsed.kind, reference: ref, direction: direction, linearModel: mdl.linearModel, treatments: mdl.trts.slice(), nStudies: mdl.studies.length,
      omScale: mdl.omScale, priorSd: mdl.rePriorSd, baselinePriorSd: mdl.muPriorSd, sdUpper: mdl.hyUpper, run: res.run, vsRef: vsRef, relative: res.relative, sd: res.sd, ranking: rank, dic: res.dic, maxRhat: maxRhat, minEss: minEss, warnings: warnings };
  }
  function analyse(text, kind, opts) {
    opts = opts || {};
    var parsed = parse(text, kind), mdl = buildModel(parsed, opts), s = settings(opts);
    return report(parsed, engine().run(mdl, s), opts.direction);
  }

  // ---- ranking table ----
  // P(best) and P(rank k) are counts of kept draws over the number kept (N), so they resolve nothing below 1/N: a value
  // that would print as 0.000 or 1.000 is written as a bound, "< 0.001" / "> 0.999" (with fewer than 1000 draws the
  // bound is 1/N rounded outward to 3 decimals, e.g. "< 0.003" for 400 draws). The CSV keeps the raw proportions and
  // the number of draws kept.
  function probText(p, kept) {
    if (!(typeof p === "number" && isFinite(p))) return "NA";
    var s = p.toFixed(3);
    if (s !== "0.000" && s !== "1.000") return s;
    var res = kept > 0 ? Math.max(0.001, Math.ceil(1000 / kept) / 1000) : 0.001;
    return s === "0.000" ? "< " + res.toFixed(3) : "> " + (1 - res).toFixed(3);
  }
  function rankCells(rep) {
    function f(x, d) { return typeof x === "number" && isFinite(x) ? x.toFixed(d === undefined ? 3 : d) : "NA"; }
    var kept = rep.run.kept;
    return rep.ranking.slice().sort(function (a, b) { return b.sucra - a.sucra; }).map(function (r) {
      return [r.treatment, f(r.sucra), probText(r.pBest, kept), f(r.meanRank, 2)].concat(r.probs.map(function (p) { return probText(p, kept); }));
    });
  }

  // ---- export ----
  function q(v) { v = String(v); if (/^[=+@\t\r]/.test(v) || (v.charAt(0) === "-" && isNaN(Number(v)))) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function num(x) { return typeof x === "number" && isFinite(x) ? String(x) : "NA"; }
  function toCSV(rep) {
    var L = ["section,name,mean,sd,q2.5,q25,median,q75,q97.5,mcse,ess,rhat"];
    function col(section, c) { L.push([section, q(c.name), num(c.mean), num(c.sd), num(c.q025), num(c.q25), num(c.median), num(c.q75), num(c.q975), num(c.mcse), num(c.ess), num(c.rhat)].join(",")); }
    rep.relative.forEach(function (c) { col("relative effect (" + KINDS[rep.kind].scale + "; d.X.Y = Y against X)", c); });
    if (rep.sd) col("heterogeneity", rep.sd);
    L.push(""); L.push(["ranking (" + (rep.direction === "low" ? "lower" : "higher") + " is better)", "treatment", "SUCRA", "P(best)", "mean rank"].concat(rep.treatments.map(function (_, k) { return "P(rank " + (k + 1) + ")"; })).join(","));
    rep.ranking.forEach(function (r) { L.push(["ranking", q(r.treatment), num(r.sucra), num(r.pBest), num(r.meanRank)].concat(r.probs.map(num)).join(",")); });
    L.push(""); L.push("model fit,Dbar,pD,DIC,data points"); L.push(["model fit", num(rep.dic.Dbar), num(rep.dic.pD), num(rep.dic.DIC), num(rep.dic.dataPoints)].join(","));
    L.push(""); L.push("run,model,reference,chains,adaptation,iterations,thinning,seed,draws kept,om.scale,prior sd of effects,upper limit of heterogeneity sd,prior sd of study baselines");
    L.push(["run", rep.linearModel + " effects", q(rep.reference), rep.run.nChain, rep.run.nAdapt, rep.run.nIter, rep.run.thin, rep.run.seed, rep.run.kept, num(rep.omScale), num(rep.priorSd), rep.linearModel === "random" ? num(rep.sdUpper) : "NA", rep.kind === "poisson" || rep.kind === "contrast" ? "NA" : num(rep.baselinePriorSd)].join(","));
    return L.join("\n") + "\n";
  }
  function rStr(v) { return '"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  function rScript(parsed, opts) {
    opts = opts || {};
    var s = settings(opts), k = parsed.kind, rows = parsed.rows, ref = opts.reference || parsed.treatments[0];
    function vec(name, f, str) { return "  " + name + " = c(" + rows.map(function (r) { var v = f(r); return v === null || v === undefined || (typeof v === "number" && !isFinite(v)) ? "NA" : str ? rStr(v) : String(v); }).join(", ") + ")"; }
    var cols = [vec("study", function (r) { return r.study; }, true), vec("treatment", function (r) { return r.treatment; }, true)];
    if (k === "binom") cols.push(vec("responders", function (r) { return r.responders; }), vec("sampleSize", function (r) { return r.sampleSize; }));
    else if (k === "poisson") cols.push(vec("responders", function (r) { return r.responders; }), vec("exposure", function (r) { return r.exposure; }));
    else if (k === "normal") cols.push(vec("mean", function (r) { return r.mean; }), vec("std.err", function (r) { return r.stdErr; }));
    else cols.push(vec("diff", function (r) { return r.diff; }), vec("std.err", function (r) { return r.stdErr; }));
    var bad = parsed.treatments.filter(function (t) { return !/^[A-Za-z0-9_]+$/.test(t); });
    return ["# Bayesian network meta-analysis with gemtc (needs JAGS and the rjags package)",
      "library(gemtc)",
      "dat <- data.frame(", cols.join(",\n") + ",", "  stringsAsFactors = FALSE)",
      bad.length ? "# gemtc allows only letters, digits and _ in treatment names; rename: " + bad.join(", ") : null,
      "network <- mtc.network(" + (k === "contrast" ? "data.re" : "data.ab") + " = dat)",
      "model <- mtc.model(network, type = \"consistency\", " + KINDS[k].gemtc + ", linearModel = " + rStr(opts.linearModel === "fixed" ? "fixed" : "random") + ", n.chain = " + s.nChain + ")",
      "# JAGS draws its own random numbers, so results agree with the page within Monte Carlo error, not digit for digit",
      (k === "binom" || k === "normal") ? "# Study baselines: gemtc gives them the same N(0, (15 * om.scale)^2) prior as the effects; the page widens that prior when the" : null,
      (k === "binom" || k === "normal") ? "# baselines sit far from 0 (rare events, outcomes with a distant origin), where gemtc's prior can shift the effects. Then the two differ." : null,
      "result <- mtc.run(model, n.adapt = " + s.nAdapt + ", n.iter = " + s.nIter + ", thin = " + s.thin + ")",
      "summary(result)                                   # basic parameters, sd.d, DIC",
      "summary(relative.effect(result, t1 = " + rStr(ref) + "))   # every treatment against the reference",
      "rank.probability(result, preferredDirection = " + (engine().direction(opts.direction) === "low" ? "-1" : "1") + ")",
      "gelman.diag(result)"].filter(function (x) { return x !== null; }).join("\n") + "\n";
  }

  api.parse = parse; api.toData = toData; api.fromPageContrasts = fromPageContrasts; api.settings = settings; api.buildModel = buildModel; api.report = report; api.analyse = analyse; api.toCSV = toCSV; api.rScript = rScript; api.probText = probText; api.rankCells = rankCells;
  api.EXAMPLES = /*EXAMPLES-BEGIN*/{
    smoking: {"label":"Smoking cessation, 24 studies, 4 treatments (Hasselblad 1998)","kind":"binom","direction":"high","text":"01, A, 9, 140\n01, C, 23, 140\n01, D, 10, 138\n02, B, 11, 78\n02, C, 12, 85\n02, D, 29, 170\n03, A, 79, 702\n03, B, 77, 694\n04, A, 18, 671\n04, B, 21, 535\n05, A, 8, 116\n05, B, 19, 146\n06, A, 75, 731\n06, C, 363, 714\n07, A, 2, 106\n07, C, 9, 205\n08, A, 58, 549\n08, C, 237, 1561\n09, A, 0, 33\n09, C, 9, 48\n10, A, 3, 100\n10, C, 31, 98\n11, A, 1, 31\n11, C, 26, 95\n12, A, 6, 39\n12, C, 17, 77\n13, A, 95, 1107\n13, C, 134, 1031\n14, A, 15, 187\n14, C, 35, 504\n15, A, 78, 584\n15, C, 73, 675\n16, A, 69, 1177\n16, C, 54, 888\n17, A, 64, 642\n17, C, 107, 761\n18, A, 5, 62\n18, C, 8, 90\n19, A, 20, 234\n19, C, 34, 237\n20, A, 0, 20\n20, D, 9, 20\n21, B, 20, 49\n21, C, 16, 43\n22, B, 7, 66\n22, D, 32, 127\n23, C, 12, 76\n23, D, 20, 74\n24, C, 9, 55\n24, D, 3, 26"},
    thrombolytic: {"label":"Thrombolytics after heart attack, 28 studies, 8 treatments (Boland 2003; deaths)","kind":"binom","direction":"low","text":"01, AtPA, 652, 10344\n01, SK, 1472, 20163\n01, SKtPA, 723, 10328\n02, ASPAC, 1448, 13773\n02, SK, 1455, 13780\n02, tPA, 1418, 13746\n03, SK, 9, 130\n03, tPA, 6, 123\n04, SK, 5, 63\n04, tPA, 2, 59\n05, SK, 3, 65\n05, tPA, 3, 64\n06, SK, 887, 10396\n06, tPA, 929, 10372\n07, SK, 7, 85\n07, tPA, 4, 86\n08, SK, 12, 147\n08, tPA, 7, 143\n09, SK, 10, 135\n09, tPA, 5, 135\n10, SK, 4, 107\n10, SKtPA, 6, 109\n11, Ret, 270, 2994\n11, SK, 285, 2992\n12, SK, 10, 203\n12, UK, 7, 198\n13, ASPAC, 2, 52\n13, SK, 3, 58\n14, ASPAC, 6, 89\n14, SK, 3, 86\n15, ASPAC, 2, 58\n15, SK, 3, 58\n16, ASPAC, 11, 188\n16, SK, 13, 182\n17, AtPA, 522, 8488\n17, Ten, 523, 8461\n18, AtPA, 356, 4921\n18, Ret, 757, 10138\n19, AtPA, 13, 155\n19, Ret, 7, 169\n20, AtPA, 2, 26\n20, UK, 7, 54\n21, AtPA, 12, 268\n21, UK, 16, 350\n22, ASPAC, 17, 211\n22, AtPA, 5, 210\n23, ASPAC, 13, 147\n23, AtPA, 3, 138\n24, tPA, 8, 132\n24, UK, 4, 66\n25, tPA, 10, 164\n25, UK, 6, 166\n26, tPA, 6, 124\n26, UK, 5, 121\n27, ASPAC, 10, 161\n27, tPA, 13, 164\n28, ASPAC, 5, 90\n28, tPA, 7, 93"},
    dietfat: {"label":"Dietary fat and mortality, 10 studies, person-years (Hooper 2000)","kind":"poisson","direction":"low","text":"DART, control, 113, 1917\nDART, diet, 111, 1925\nLondon Corn/Olive, control, 1, 43.6\nLondon Corn/Olive, diet, 8, 79.3\nLondon Low Fat, control, 24, 393.5\nLondon Low Fat, diet, 20, 373.9\nMinnesota Coronary, control, 248, 4715\nMinnesota Coronary, diet, 269, 4823\nMRC Soya, control, 31, 715\nMRC Soya, diet, 28, 751\nOslo Diet-Heart, control, 65, 885\nOslo Diet-Heart, diet, 48, 895\nSTARS, control, 3, 87.8\nSTARS, diet, 1, 91\nSydney Diet-Heart, control, 28, 1011\nSydney Diet-Heart, diet, 39, 939\nVeterans Administration, control, 177, 1544\nVeterans Administration, diet, 174, 1588\nVeterans Diet & Skin CA, control, 2, 125\nVeterans Diet & Skin CA, diet, 1, 123"},
    parkinson: {"label":"Parkinson's disease, off-time reduction, 7 studies, 5 treatments (arm means)","kind":"normal","direction":"low","text":"1, A, -1.22, 3.7, 54\n1, C, -1.53, 4.28, 95\n2, A, -0.7, 3.7, 172\n2, B, -2.4, 3.4, 173\n3, A, -0.3, 4.4, 76\n3, B, -2.6, 4.3, 71\n3, D, -1.2, 4.3, 81\n4, C, -0.24, 3, 128\n4, D, -0.59, 3, 72\n5, C, -0.73, 3, 80\n5, D, -0.18, 3, 46\n6, D, -2.2, 2.31, 137\n6, E, -2.5, 2.18, 131\n7, D, -1.8, 2.48, 154\n7, E, -2.1, 2.99, 143"},
    parkinson_diff: {"label":"Parkinson's disease, the same studies as differences against a baseline arm","kind":"contrast","direction":"low","text":"1, A, NA, 0.5035062\n1, C, -0.31, 0.668089651\n2, A, NA, 0.2821224\n2, B, -1.7, 0.382640605\n3, C, NA, 0.265165\n3, D, -0.35, 0.441941738\n4, C, NA, 0.3354102\n4, D, 0.55, 0.555114559\n5, D, NA, 0.1973566\n5, E, -0.3, 0.274276316\n6, D, NA, 0.1998441\n6, E, -0.3, 0.320087245\n7, A, NA, 0.5047146\n7, B, -2.3, 0.71774604\n7, D, -0.9, 0.694988091"}
  }/*EXAMPLES-END*/;

  // ---- the panel ----
  function mount() {
    var doc = global.document, host = doc.getElementById("alm-mcmc");
    if (!host || host.__mcMounted) return; host.__mcMounted = true;
    var exNames = Object.keys(api.EXAMPLES), E = engine();
    function opt(v, t, sel) { return '<option value="' + v + '"' + (sel ? " selected" : "") + ">" + t + "</option>"; }
    host.innerHTML =
      "<style>#alm-mcmc{min-width:0}#alm-mcmc .mc-grid{display:grid;gap:0.6rem 1rem}#alm-mcmc .mc-grid>*{min-width:0}#alm-mcmc select{max-width:100%;overflow:hidden;text-overflow:ellipsis}" +
      "#alm-mcmc .mc-scroll{overflow-x:auto;max-width:100%}#alm-mcmc .mc-scroll table{margin-bottom:0.4rem}#alm-mcmc pre{max-width:100%}#alm-mcmc h2,#alm-mcmc p,#alm-mcmc li,#alm-mcmc label{overflow-wrap:anywhere}</style>" +
      '<h2 id="mc-title">Full Bayesian network meta-analysis by MCMC (the models of R\'s gemtc)</h2>' +
      '<p class="note" id="mc-note" style="margin-top:0">Samples the exact posterior of the consistency model from the data of each arm: binomial, Poisson or normal likelihood, random or fixed effects, multi-arm studies with their correlation, vague priors as in gemtc. ' +
      "This panel has its own data and does not change the quick analysis above.</p>" +
      '<div class="mc-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr))">' +
      '<label for="mc-kind">Kind of data <select id="mc-kind">' + Object.keys(KINDS).map(function (k, i) { return opt(k, KINDS[k].label, !i); }).join("") + "</select></label>" +
      '<label for="mc-example">Example <select id="mc-example">' + exNames.map(function (k) { return opt(k, api.EXAMPLES[k].label); }).join("") + "</select></label>" +
      '<div style="display:flex;gap:0.5rem;align-items:flex-end;flex-wrap:wrap;padding-bottom:0.55rem"><button type="button" id="mc-load">Load MCMC example</button><button type="button" id="mc-from-page">Copy the contrasts above</button></div></div>' +
      '<label for="mc-data">Arm data, one line per arm: <span id="mc-cols"></span></label>' +
      '<textarea id="mc-data" rows="9" spellcheck="false"></textarea>' +
      '<div class="mc-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(11rem,100%),1fr));margin-top:0.6rem">' +
      '<label for="mc-linear">Model <select id="mc-linear">' + opt("random", "Random effects", true) + opt("fixed", "Fixed effect") + "</select></label>" +
      '<label for="mc-ref">Reference treatment <select id="mc-ref"><option value="">first in alphabet</option></select></label>' +
      '<label for="mc-direction">Ranking <select id="mc-direction">' + opt("high", "Higher values are better", true) + opt("low", "Lower values are better") + "</select></label>" +
      '<label for="mc-chains">Chains <input type="number" id="mc-chains" min="1" max="8" step="1" value="4"></label>' +
      '<label for="mc-adapt">Adaptation (discarded) <input type="number" id="mc-adapt" min="100" step="100" value="5000"></label>' +
      '<label for="mc-iter">Iterations per chain <input type="number" id="mc-iter" min="200" step="1000" value="20000"></label>' +
      '<label for="mc-thin">Keep every <input type="number" id="mc-thin" min="1" step="1" value="1"></label>' +
      '<label for="mc-seed">Seed <input type="number" id="mc-seed" min="0" step="1" value="20261216"></label></div>' +
      '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.4rem"><button type="button" id="mc-run" class="primary">Run MCMC</button><button type="button" id="mc-stop" disabled>Stop the run</button><button type="button" id="mc-csv" disabled>Download MCMC results (CSV)</button></div>' +
      '<progress id="mc-progress" max="1" value="0" aria-label="MCMC progress" style="width:100%;margin-top:0.5rem" hidden></progress>' +
      '<p id="mc-status" role="status" aria-live="polite" class="note">Not run yet.</p>' +
      '<ul id="mc-errors" class="note" hidden></ul>' +
      '<div id="mc-out" hidden>' +
      '<ul id="mc-warnings" class="note" hidden></ul>' +
      '<div class="mc-scroll" role="region" tabindex="0" aria-label="Relative effects table (scrolls sideways on a narrow screen)"><table id="mc-eff"><caption id="mc-eff-cap" style="text-align:left;font-weight:600;padding:0.3rem 0"></caption><thead><tr><th scope="col">Against reference</th><th scope="col">Mean</th><th scope="col">SD</th><th scope="col">Median</th><th scope="col">95% credible interval</th><th scope="col" id="mc-ratio-head">Ratio (95% CrI)</th><th scope="col">MC error</th><th scope="col">Effective draws</th><th scope="col">R-hat</th></tr></thead><tbody id="mc-eff-body"></tbody></table></div>' +
      '<div class="mc-scroll" role="region" tabindex="0" aria-label="Ranking table (scrolls sideways on a narrow screen)"><table id="mc-rank"><caption id="mc-rank-cap" style="text-align:left;font-weight:600;padding:0.3rem 0"></caption><thead id="mc-rank-head"></thead><tbody id="mc-rank-body"></tbody></table></div>' +
      '<p class="note" id="mc-fit"></p>' +
      '<p class="note" id="mc-model-note"></p>' +
      '<details><summary>R code for the same model in gemtc</summary><pre style="white-space:pre-wrap;font-size:0.78rem;overflow-x:auto"><code id="mc-r"></code></pre></details></div>';
    var $ = function (id) { return doc.getElementById(id); }, last = null, job = null;
    function fmt(x, d) { return typeof x === "number" && isFinite(x) ? x.toFixed(d === undefined ? 3 : d) : "NA"; }
    function tr(body, cells) { var r = doc.createElement("tr"); cells.forEach(function (c, i) { var e = doc.createElement(i ? "td" : "th"); if (!i) e.scope = "row"; e.textContent = c; r.appendChild(e); }); $(body).appendChild(r); }
    function list(id, items) { var u = $(id); u.innerHTML = ""; items.forEach(function (t) { var e = doc.createElement("li"); e.textContent = t; u.appendChild(e); }); u.hidden = !items.length; }
    function kind() { return $("mc-kind").value; }
    function refOptions() {
      var sel = $("mc-ref"), keep = sel.value, p; try { p = parse($("mc-data").value, kind()); } catch (e) { p = { treatments: [] }; }
      sel.innerHTML = '<option value="">first in alphabet</option>';
      p.treatments.forEach(function (t) { var o = doc.createElement("option"); o.value = t; o.textContent = t; sel.appendChild(o); });
      if (p.treatments.indexOf(keep) >= 0) sel.value = keep;
    }
    function clear(msg) {
      if (job) { job.cancelled = true; job = null; }
      last = null; $("mc-out").hidden = true; $("mc-csv").disabled = true; $("mc-stop").disabled = true; $("mc-run").disabled = false; $("mc-progress").hidden = true;
      ["mc-eff-body", "mc-rank-body", "mc-rank-head"].forEach(function (id) { $(id).innerHTML = ""; }); list("mc-errors", []); list("mc-warnings", []);
      $("mc-status").textContent = msg || "Inputs changed. Run the MCMC again.";
    }
    function cols() { $("mc-cols").textContent = KINDS[kind()].cols; }
    function render(rep, parsed, seconds) {
      var K = KINDS[rep.kind], ratio = !!K.ratio;
      $("mc-eff-cap").textContent = (rep.linearModel === "random" ? "Random-effects" : "Fixed-effect") + " consistency model: " + K.scale + " of each treatment against " + rep.reference + " (posterior)";
      $("mc-ratio-head").textContent = ratio ? K.ratio + " (95% CrI)" : ""; $("mc-ratio-head").hidden = !ratio;
      rep.vsRef.forEach(function (c) {
        var cells = [c.t2 + " vs " + rep.reference, fmt(c.mean), fmt(c.sd), fmt(c.median), fmt(c.q025) + " to " + fmt(c.q975)];
        if (ratio) cells.push(fmt(Math.exp(c.median)) + " (" + fmt(Math.exp(c.q025)) + " to " + fmt(Math.exp(c.q975)) + ")");
        tr("mc-eff-body", cells.concat([fmt(c.mcse, 4), String(Math.round(c.ess)), fmt(c.rhat)]));
      });
      if (rep.sd) { var s = rep.sd, cs = ["Heterogeneity SD (sd.d)", fmt(s.mean), fmt(s.sd), fmt(s.median), fmt(s.q025) + " to " + fmt(s.q975)]; if (ratio) cs.push(""); tr("mc-eff-body", cs.concat([fmt(s.mcse, 4), String(Math.round(s.ess)), fmt(s.rhat)])); }
      $("mc-rank-cap").textContent = "Ranking (" + (rep.direction === "low" ? "lower" : "higher") + " values are better): SUCRA and the probability of each rank";
      var hr = doc.createElement("tr"); ["Treatment", "SUCRA", "P(best)", "Mean rank"].concat(rep.treatments.map(function (_, k) { return "Rank " + (k + 1); })).forEach(function (t) { var th = doc.createElement("th"); th.scope = "col"; th.textContent = t; hr.appendChild(th); }); $("mc-rank-head").appendChild(hr);
      rankCells(rep).forEach(function (cells) { tr("mc-rank-body", cells); });
      $("mc-fit").textContent = "Model fit: mean residual deviance " + fmt(rep.dic.Dbar, 2) + " on " + rep.dic.dataPoints + " data points, effective number of parameters pD " + fmt(rep.dic.pD, 2) + ", DIC " + fmt(rep.dic.DIC, 2) + ". " +
        "Convergence: largest R-hat " + fmt(rep.maxRhat) + ", smallest effective sample size " + Math.round(rep.minEss) + " of " + rep.run.kept + " draws kept.";
      var wider = (rep.kind === "binom" || rep.kind === "normal") && rep.baselinePriorSd > rep.priorSd;
      $("mc-model-note").textContent = "Priors as in gemtc: effects against the reference" + (wider || rep.kind === "poisson" || rep.kind === "contrast" ? "" : " and study baselines") + " normal with mean 0 and SD " + fmt(rep.priorSd, 2) + " (15 times the largest difference seen in any study, " + fmt(rep.omScale, 3) + ")" +
        (wider ? "; study baselines normal with mean 0 and SD " + fmt(rep.baselinePriorSd, 2) + " (15 times the largest arm value: wider than gemtc's, which would pull baselines this far from 0 towards 0 and shift the effects)" : "") +
        (rep.linearModel === "random" ? "; heterogeneity SD uniform from 0 to " + fmt(rep.sdUpper, 3) : "") + (rep.kind === "poisson" ? "; baseline rates Gamma(0.001, 0.001)" : "") + ". " +
        "MC error is the Monte Carlo standard error of the posterior mean; a different seed changes results by about that much. gemtc run in R agrees within the same error, not digit for digit, because JAGS uses other random numbers.";
      list("mc-warnings", rep.warnings);
      $("mc-r").textContent = rScript(parsed, last.opts);
      $("mc-out").hidden = false; $("mc-csv").disabled = false;
      $("mc-status").textContent = "Done in " + seconds.toFixed(1) + " s: " + rep.treatments.length + " treatments, " + rep.nStudies + " studies, " + rep.run.nChain + " chains, " + rep.run.kept + " draws kept." + (rep.warnings.length ? " Read the warning below." : "");
    }
    function run() {
      clear("Starting.");
      var parsed, mdl, s, opts;
      try {
        parsed = parse($("mc-data").value, kind());
        if (parsed.errors.length) { list("mc-errors", parsed.errors); $("mc-status").textContent = "Not run: " + parsed.errors.length + " problem" + (parsed.errors.length > 1 ? "s" : "") + " in the data."; return; }
        opts = { linearModel: $("mc-linear").value, reference: $("mc-ref").value || undefined, direction: $("mc-direction").value, nChain: $("mc-chains").value, nAdapt: $("mc-adapt").value, nIter: $("mc-iter").value, thin: $("mc-thin").value, seed: $("mc-seed").value };
        opts.direction = E.direction(opts.direction);   // refused before the chains run, not after
        s = settings(opts); mdl = buildModel(parsed, opts);
      } catch (e) { list("mc-errors", [e.message.charAt(0).toUpperCase() + e.message.slice(1)]); $("mc-status").textContent = "Not run."; return; }
      var r = E.start(mdl, s), me = { cancelled: false }, t0 = Date.now(), budget = 200; job = me;
      $("mc-run").disabled = true; $("mc-stop").disabled = false; $("mc-progress").hidden = false; $("mc-progress").value = 0;
      (function slice() {
        if (me.cancelled) return;
        var t1 = Date.now(), done;
        try { done = E.advance(r, budget); } catch (e2) { clear("Not run."); list("mc-errors", ["The sampler stopped: " + e2.message]); return; }
        var dt = Date.now() - t1; budget = Math.max(20, Math.min(200000, Math.round(budget * (dt > 0 ? 60 / dt : 4))));
        $("mc-progress").value = r.done / r.total;
        $("mc-status").textContent = "Running: chain " + Math.min(r.c + 1, r.nChain) + " of " + r.nChain + ", " + Math.round(100 * r.done / r.total) + "% done.";
        if (!done) { global.setTimeout(slice, 0); return; }
        job = null; $("mc-run").disabled = false; $("mc-stop").disabled = true; $("mc-progress").hidden = true;
        var rep = report(parsed, E.summarise(r), opts.direction); last = { rep: rep, parsed: parsed, opts: opts };
        render(rep, parsed, (Date.now() - t0) / 1000);
      })();
    }
    $("mc-run").addEventListener("click", run);
    $("mc-stop").addEventListener("click", function () { clear("Stopped. Nothing is shown from an unfinished run."); });
    $("mc-load").addEventListener("click", function () { var ex = api.EXAMPLES[$("mc-example").value]; if (!ex) return; $("mc-kind").value = ex.kind; $("mc-data").value = ex.text; $("mc-direction").value = ex.direction; cols(); $("mc-ref").value = ""; refOptions(); clear("Example loaded: " + ex.label + ". Run the MCMC."); });
    $("mc-from-page").addEventListener("click", function () {
      var src = doc.getElementById("src"), text;
      try { text = fromPageContrasts(src ? src.value : ""); }
      catch (e) { clear("Not copied: the box above has a line that cannot be read exactly (" + e.message + "). Correct it there first; nothing was copied."); return; }
      if (!text) { clear("No contrasts found in the box above."); return; }
      $("mc-kind").value = "contrast"; $("mc-data").value = text; cols(); refOptions();
      var pref = doc.getElementById("ref"), pd = doc.getElementById("direction");
      if (pref && Array.prototype.some.call($("mc-ref").options, function (o) { return o.value === pref.value.trim(); })) $("mc-ref").value = pref.value.trim();
      if (pd) $("mc-direction").value = pd.value === "positive" ? "high" : "low";
      clear("Contrasts copied: each line is taken as its own two-arm study. Run the MCMC.");
    });
    $("mc-data").addEventListener("input", function () { refOptions(); clear(); });
    $("mc-kind").addEventListener("change", function () { cols(); refOptions(); clear(); });
    ["mc-linear", "mc-ref", "mc-direction", "mc-chains", "mc-adapt", "mc-iter", "mc-thin", "mc-seed"].forEach(function (id) { $(id).addEventListener("change", function () { clear(); }); });
    $("mc-csv").addEventListener("click", function () {
      if (!last) return;
      var blob = new Blob([toCSV(last.rep)], { type: "text/csv" }), a = doc.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "bayesian-nma-mcmc.csv"; doc.body.appendChild(a); a.click(); a.remove(); global.setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    cols();
    api._last = function () { return last; };
  }
  api.mount = mount;

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBnmaPanel = api;
  if (global.document) { if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", mount); else mount(); }
})(typeof window !== "undefined" ? window : globalThis);
