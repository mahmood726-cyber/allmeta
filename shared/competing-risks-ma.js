/* shared/competing-risks-ma.js -- two-stage meta-analysis of competing-risk outcomes.
 *
 * Stage 1 (inside each study, individual records: time > 0, event 0 = censored, 1 = event of interest,
 * any other positive code = competing event, arm 0/1):
 *   - Aalen-Johansen cumulative incidence F(t) of cause 1 per arm, with the variance estimator used by
 *     cmprsk::cuminc (Gray), read off as a right-continuous step function as cmprsk::timepoints does;
 *     a horizon beyond an arm's last follow-up time is refused (timepoints returns NA there).
 *   - 1 - Kaplan-Meier for cause 1 with competing events treated as censored, for contrast only.
 *   - Cause-specific Cox model (cause 1; competing events censored), Efron ties, model-based SE
 *     (survival::coxph defaults).
 *   - Fine & Gray (1999, JASA 94:496-509) proportional subdistribution hazards model: risk set at a cause-1
 *     time t holds everyone still under observation plus earlier competing-event subjects weighted
 *     G(t-)/G(T_j-), G = Kaplan-Meier of the censoring distribution (one censoring group, as cmprsk::crr's
 *     default); Breslow ties; sandwich variance I^-1 (sum_i (eta_i + psi_i)^2) I^-1 of Fine & Gray section 3,
 *     whose psi term accounts for the estimated censoring weights.
 *   Studies in which every cause-1 event falls in one arm (or there are none) are refused for csHR and sHR:
 *   the maximum-likelihood estimate is infinite (cmprsk::crr returns a non-converged finite number there).
 * Stage 2: inverse-variance pooling of one estimand (RD, log RR, log csHR, log sHR) by REML (default) or fixed
 *   effect, HKSJ CI as metafor test = "knha", prediction interval mu +/- qt(.975, k-1) sqrt(tau2 + se^2) (k >= 2).
 *
 * No code from cmprsk (GPL) is copied; the estimators are written from their published definitions and checked
 * against cmprsk 2.2-12 / survival 3.8-6 / metafor 5.0-1 (competing-risks-ma/tests/oracle.R).
 */
(function (global) {
  "use strict";
  var Stats = (typeof module !== "undefined" && module.exports && typeof require === "function")
    ? require("./stats-qt.js") : global.AlmStats;
  var Z975 = 1.959963984540054;

  function qt975(df) { return Stats.qt(0.975, df); }

  // ---------------------------------------------------------------- input
  // One delimiter per line (tab, comma or semicolon; whitespace only when none of those is present). Empty fields
  // are kept, so "A,,0.5,0.1" is a 4-field row with a missing value, not "A,0.5,0.1" (Codex #790).
  function splitLine(line) {
    var sep = line.indexOf("\t") >= 0 ? "\t" : line.indexOf(",") >= 0 ? "," : line.indexOf(";") >= 0 ? ";" : null;
    if (sep === null) return line.split(/\s+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length; });
    return line.split(sep).map(function (s) { return s.trim(); });
  }
  function isNum(s) { return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s); }
  // A header row: every numeric column holds a word (letters), none of them a missing-value token. Only the first
  // non-comment line can be a header; a row of NA values is data and is refused by line.
  var MISSING = /^(|na|n\/a|nan|null|none|missing|\.|-)$/i;
  // Inf / NaN spellings are values (refused by line as non-finite), never header words.
  var NONFINITE = /^[-+]?(inf|infinity|nan)$/i;
  function isHeaderCells(cells) { return cells.every(function (c) { return /[a-z]/i.test(c) && !MISSING.test(c) && !NONFINITE.test(c) && !isNum(c); }); }

  // IPD text: columns study, time, event, arm (header optional). Returns { ok, studies:[{label,time,status,arm}] }.
  function parseIPD(text) {
    var lines = String(text || "").split(/\r?\n/), rows = [], errors = [], first = true;
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].replace(/#.*$/, "").trim();
      if (!raw) continue;
      var f = splitLine(raw), wasFirst = first; first = false;
      if (wasFirst && f.length === 4 && isHeaderCells(f.slice(1))) continue; // header
      if (f.length !== 4) { errors.push("line " + (i + 1) + ": need exactly 4 columns (study, time, event, arm), found " + f.length); continue; }
      if (!f[0]) { errors.push("line " + (i + 1) + ": the study label is empty"); continue; }
      if (!isNum(f[1]) || !isNum(f[2]) || !isNum(f[3])) { errors.push("line " + (i + 1) + ": time, event and arm must be numbers"); continue; }
      var t = parseFloat(f[1]), e = parseFloat(f[2]), a = parseFloat(f[3]);
      if (!(t > 0) || !isFinite(t)) { errors.push("line " + (i + 1) + ": time must be > 0"); continue; }
      if (!(e >= 0) || Math.floor(e) !== e) { errors.push("line " + (i + 1) + ": event must be 0 (censored), 1 (event of interest) or 2 (competing)"); continue; }
      if (a !== 0 && a !== 1) { errors.push("line " + (i + 1) + ": arm must be 0 or 1"); continue; }
      rows.push({ study: f[0], time: t, event: e === 0 ? 0 : (e === 1 ? 1 : 2), arm: a });
    }
    if (errors.length) return { ok: false, error: errors.slice(0, 5).join("; ") + (errors.length > 5 ? " (+" + (errors.length - 5) + " more)" : "") };
    if (!rows.length) return { ok: false, error: "no data rows" };
    var order = [], by = Object.create(null);   // labels such as "constructor" are ordinary keys
    rows.forEach(function (r) {
      if (!by[r.study]) { by[r.study] = { label: r.study, time: [], status: [], arm: [] }; order.push(r.study); }
      by[r.study].time.push(r.time); by[r.study].status.push(r.event); by[r.study].arm.push(r.arm);
    });
    return { ok: true, studies: order.map(function (k) { return by[k]; }) };
  }

  // Aggregate text: study, yi, sei  (one estimand, stated scale)  or  study, F1, se1, F0, se0 (per-arm CIF at t).
  function parseAggregate(text, kind) {
    var lines = String(text || "").split(/\r?\n/), out = [], errors = [], first = true;
    var need = kind === "arms" ? 5 : 3;
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].replace(/#.*$/, "").trim();
      if (!raw) continue;
      var f = splitLine(raw), wasFirst = first; first = false;
      if (wasFirst && f.length === need && isHeaderCells(f.slice(1))) continue; // header
      if (f.length !== need) { errors.push("line " + (i + 1) + ": need exactly " + need + " columns, found " + f.length); continue; }
      if (!f[0]) { errors.push("line " + (i + 1) + ": the study label is empty"); continue; }
      var nums = f.slice(1, need);
      if (!nums.every(isNum)) { errors.push("line " + (i + 1) + ": non-numeric or missing value (" + nums.join(", ") + ")"); continue; }
      var v = nums.map(parseFloat);
      if (!v.every(isFinite)) { errors.push("line " + (i + 1) + ": a value is too large to be a number (" + nums.join(", ") + ")"); continue; }
      if (kind === "arms") {
        if (!(v[0] >= 0 && v[0] <= 1 && v[2] >= 0 && v[2] <= 1)) { errors.push("line " + (i + 1) + ": CIF must be in [0, 1]"); continue; }
        if (!(v[1] >= 0 && v[3] >= 0)) { errors.push("line " + (i + 1) + ": SE must be >= 0"); continue; }
        out.push({ label: f[0], F1: v[0], se1: v[1], F0: v[2], se0: v[3] });
      } else {
        if (!(v[1] > 0 && v[1] * v[1] > 0 && isFinite(v[1] * v[1]))) { errors.push("line " + (i + 1) + ": SE must be > 0 (and its square a finite number)"); continue; }
        out.push({ label: f[0], yi: v[0], sei: v[1] });
      }
    }
    if (errors.length) return { ok: false, error: errors.slice(0, 5).join("; ") };
    if (!out.length) return { ok: false, error: "no data rows" };
    return { ok: true, rows: out };
  }

  // ---------------------------------------------------------------- stage 1 helpers
  function sortIdx(time) {
    var idx = time.map(function (_, i) { return i; });
    idx.sort(function (a, b) { return time[a] - time[b]; });
    return idx;
  }
  // distinct-time groups of one arm (or the whole study): [{t, n_risk, d1, d2, dc}]
  function timeGroups(time, status) {
    var idx = sortIdx(time), n = idx.length, out = [], i = 0;
    while (i < n) {
      var t = time[idx[i]], d1 = 0, d2 = 0, dc = 0, j = i;
      while (j < n && time[idx[j]] === t) {
        var s = status[idx[j]];
        if (s === 1) d1++; else if (s === 0) dc++; else d2++;
        j++;
      }
      out.push({ t: t, nr: n - i, d1: d1, d2: d2, dc: dc });
      i = j;
    }
    return out;
  }

  // Aalen-Johansen CIF of cause 1 and its cmprsk::cuminc variance, evaluated at horizon h (right-continuous).
  function cifAt(time, status, h) {
    if (!time.length) return { ok: false, reason: "arm has no participants" };
    var g = timeGroups(time, status), tmax = g[g.length - 1].t;
    if (h > tmax) return { ok: false, reason: "horizon beyond last follow-up (" + tmax + ")" };
    var S = 1, F = 0, V = 0, v1 = 0, v2 = 0, v3 = 0;
    for (var k = 0; k < g.length && g[k].t <= h; k++) {
      var rs = g[k].nr, nd1 = g[k].d1, nd2 = g[k].d2, nd = nd1 + nd2;
      if (nd === 0) continue;
      var Sn = S * (rs - nd) / rs;
      if (nd1 > 0) F = F + S * nd1 / rs;
      var t5, t6, t3, t4;
      if (nd2 > 0 && Sn > 0) {
        t5 = nd2 > 1 ? 1 - (nd2 - 1) / (rs - 1) : 1;              // tie correction
        t6 = S * S * t5 * nd2 / (rs * rs);
        t3 = 1 / Sn; t4 = F / Sn;
        v1 += t4 * t4 * t6; v2 += t3 * t4 * t6; v3 += t3 * t3 * t6;
      }
      if (nd1 > 0) {
        t5 = nd1 > 1 ? 1 - (nd1 - 1) / (rs - 1) : 1;              // tie correction
        t6 = S * S * t5 * nd1 / (rs * rs);
        t3 = Sn > 0 ? 1 / Sn : 0;
        t4 = 1 + t3 * F;
        v1 += t4 * t4 * t6; v2 += t3 * t4 * t6; v3 += t3 * t3 * t6;
        V = v1 + F * F * v3 - 2 * F * v2;
      }
      S = Sn;
    }
    return { ok: true, est: F, var: V, tmax: tmax };
  }

  // 1 - Kaplan-Meier for cause 1, competing events treated as censored.
  function km1At(time, status, h) {
    if (!time.length) return { ok: false };
    var g = timeGroups(time, status), tmax = g[g.length - 1].t;
    if (h > tmax) return { ok: false };
    var S = 1;
    for (var k = 0; k < g.length && g[k].t <= h; k++) if (g[k].d1 > 0) S *= (g[k].nr - g[k].d1) / g[k].nr;
    return { ok: true, est: 1 - S };
  }

  function armSplit(st, a) {
    var t = [], s = [];
    for (var i = 0; i < st.time.length; i++) if (st.arm[i] === a) { t.push(st.time[i]); s.push(st.status[i]); }
    return { time: t, status: s };
  }

  // Cause-specific Cox model, binary covariate, Efron ties (coxph default), model-based SE.
  // Root of a decreasing score U(b) (concave log partial likelihood) by bracketing + safeguarded Newton. If U keeps
  // one sign out to |b| = BMAX the likelihood is monotone and the MLE is infinite: refused, never reported
  // (Codex #790: Newton from 0 overshot finite roots and walked monotone likelihoods to -201).
  var BMAX = 30;
  function solveScore(derivs) {
    var d0 = derivs(0);
    if (!isFinite(d0.U)) return { ok: false, reason: "score not finite" };
    if (d0.U === 0) return { ok: true, b: 0, it: 0 };
    var dir = d0.U > 0 ? 1 : -1, lo = 0, hi = dir, dh = derivs(hi), it = 0;
    while (dh.U * dir > 0) {
      lo = hi; hi = 2 * hi;
      if (Math.abs(hi) > BMAX) return { ok: false, infinite: true, reason: "the likelihood is monotone (no finite maximum): the hazard-ratio estimate is infinite" };
      dh = derivs(hi);
      if (!isFinite(dh.U)) return { ok: false, reason: "score not finite" };
    }
    // now U(lo) has sign dir and U(hi) the opposite sign (or 0)
    var a = Math.min(lo, hi), c = Math.max(lo, hi), b = 0.5 * (a + c);
    for (it = 0; it < 300; it++) {
      var dv = derivs(b);
      if (dv.U === 0) break;
      if (dv.U > 0) a = b; else c = b;                    // U decreasing: root lies right of a, left of c
      var nb = dv.I > 0 ? b + dv.U / dv.I : NaN;
      if (!(nb > a && nb < c)) nb = 0.5 * (a + c);
      var done = Math.abs(nb - b) < 1e-12 * Math.max(1, Math.abs(b)) || (c - a) < 1e-12 * Math.max(1, Math.abs(b));
      b = nb;
      if (done) break;
    }
    var fin = derivs(b);
    if (!(fin.I > 0)) return { ok: false, reason: "information not positive at the estimate" };
    if (!(Math.abs(fin.U) / Math.sqrt(fin.I) < 1e-6)) return { ok: false, reason: "the score equation did not converge" };
    return { ok: true, b: b, it: it + 1 };
  }

  function coxCS(st) {
    var idx = sortIdx(st.time), n = idx.length;
    // groups in decreasing time to accumulate risk sets
    var groups = [], i = n - 1;
    while (i >= 0) {
      var t = st.time[idx[i]], m0 = 0, m1 = 0, e0 = 0, e1 = 0;
      while (i >= 0 && st.time[idx[i]] === t) {
        var z = st.arm[idx[i]];
        if (z === 1) m1++; else m0++;
        if (st.status[idx[i]] === 1) { if (z === 1) e1++; else e0++; }
        i--;
      }
      groups.push({ m0: m0, m1: m1, e0: e0, e1: e1 });
    }
    function derivs(b) {
      var eb = Math.exp(b), R0 = 0, R1 = 0, U = 0, I = 0, ll = 0;
      for (var g = 0; g < groups.length; g++) {
        R0 += groups[g].m0; R1 += groups[g].m1;
        var d = groups[g].e0 + groups[g].e1;
        if (!d) continue;
        var D0 = groups[g].e0, D1 = groups[g].e1;
        ll += b * D1; U += D1;
        for (var r = 0; r < d; r++) {
          var phi = r / d;                                          // Efron
          var s0 = (R0 - phi * D0) + eb * (R1 - phi * D1), s1 = eb * (R1 - phi * D1);
          var e = s1 / s0;
          ll -= Math.log(s0); U -= e; I += e - e * e;
        }
      }
      return { ll: ll, U: U, I: I };
    }
    var sol = solveScore(derivs);
    if (!sol.ok) return { ok: false, reason: "Cox: " + sol.reason, infinite: !!sol.infinite };
    var b = sol.b, dv = derivs(b);
    return { ok: true, coef: b, se: Math.sqrt(1 / dv.I), iterations: sol.it };
  }

  // Fine-Gray proportional subdistribution hazards, binary covariate, as cmprsk::crr (one censoring group).
  function fineGray(st, opts) {
    opts = opts || {};
    var idx = sortIdx(st.time), n = idx.length;
    var T = idx.map(function (i) { return st.time[i]; }), D = idx.map(function (i) { return st.status[i]; }),
        Z = idx.map(function (i) { return st.arm[i]; });
    // distinct time groups (ascending)
    var gs = [], i = 0;
    while (i < n) { var j = i; while (j < n && T[j] === T[i]) j++; gs.push({ t: T[i], from: i, to: j }); i = j; }
    // censoring KM at t-: Gm[g] = prod over earlier groups of (1 - censored/at risk)
    var Gm = new Array(gs.length), G = 1;
    for (var g = 0; g < gs.length; g++) {
      Gm[g] = G;
      var nr = n - gs[g].from, dc = 0;
      for (var q = gs[g].from; q < gs[g].to; q++) if (D[q] === 0) dc++;
      G *= (nr - dc) / nr;
    }
    // per cause-1 time: at-risk counts by arm (T >= t) and competing weight sums B_z = sum 1/G(T_j-) over T_j < t
    var fail = [], B0 = 0, B1 = 0, atRisk0 = 0, atRisk1 = 0;
    for (q = 0; q < n; q++) { if (Z[q] === 1) atRisk1++; else atRisk0++; }
    var comp = []; // running B before each group, for psi
    for (g = 0; g < gs.length; g++) {
      var d1 = 0, d1z = 0;
      for (q = gs[g].from; q < gs[g].to; q++) if (D[q] === 1) { d1++; d1z += Z[q]; }
      comp.push({ B0: B0, B1: B1 });
      if (d1 > 0) {
        var W0 = atRisk0 + Gm[g] * B0, W1 = atRisk1 + Gm[g] * B1;   // Fine-Gray weighted risk set
        fail.push({ g: g, d: d1, dz: d1z, W0: W0, W1: W1, G: Gm[g] });
      }
      for (q = gs[g].from; q < gs[g].to; q++) {
        if (Z[q] === 1) atRisk1--; else atRisk0--;
        if (D[q] >= 2) { if (Z[q] === 1) B1 += 1 / Gm[g]; else B0 += 1 / Gm[g]; }
      }
    }
    if (!fail.length) return { ok: false, reason: "no events of interest" };
    var nz1 = 0, nz0 = 0;
    fail.forEach(function (f) { nz1 += f.dz; nz0 += f.d - f.dz; });
    if (!opts.noSeparationCheck && (nz1 === 0 || nz0 === 0))
      return { ok: false, reason: "all events of interest in one arm: the sHR estimate is infinite" };
    function derivs(b) {
      var eb = Math.exp(b), U = 0, I = 0;
      for (var k = 0; k < fail.length; k++) {
        var f = fail[k], s0 = f.W0 + eb * f.W1, e = eb * f.W1 / s0;
        U += f.dz - f.d * e; I += f.d * (e - e * e);
      }
      return { U: U, I: I };
    }
    var sol = solveScore(derivs);
    if (!sol.ok) return { ok: false, reason: "Fine-Gray: " + sol.reason, infinite: !!sol.infinite };
    var b = sol.b, it = sol.it - 1, dv = derivs(b);
    var eb = Math.exp(b);
    // per failure time: a_k = d/S0, Ebar_k
    fail.forEach(function (f) { f.S0 = f.W0 + eb * f.W1; f.a = f.d / f.S0; f.E = eb * f.W1 / f.S0; });
    var nf = fail.length;
    // prefix sums over failures (by time) of a and a*E ; suffix sums of a*G*(1-E), a*G*E
    var pA = new Array(nf + 1), pAE = new Array(nf + 1), sP = new Array(nf + 1), sQ = new Array(nf + 1), sR = new Array(nf + 1);
    pA[0] = 0; pAE[0] = 0;
    for (var k = 0; k < nf; k++) { pA[k + 1] = pA[k] + fail[k].a; pAE[k + 1] = pAE[k] + fail[k].a * fail[k].E; }
    sP[nf] = 0; sQ[nf] = 0; sR[nf] = 0;
    for (k = nf - 1; k >= 0; k--) {
      sP[k] = sP[k + 1] + fail[k].a * fail[k].G * (1 - fail[k].E);  // for Z = 1 terms
      sQ[k] = sQ[k + 1] + fail[k].a * fail[k].G * fail[k].E;
      sR[k] = sR[k + 1] + fail[k].a * fail[k].G;
    }
    // index of first failure with group >= g, and Ebar at a failure group
    var firstFailAtOrAfter = new Array(gs.length + 1), fk = nf, Eat = {};
    for (g = gs.length - 1; g >= 0; g--) {
      if (fk > 0 && fail[fk - 1].g >= g) { while (fk > 0 && fail[fk - 1].g >= g) fk--; }
      firstFailAtOrAfter[g] = fk;
    }
    firstFailAtOrAfter[gs.length] = nf;
    fail.forEach(function (f) { Eat[f.g] = f.E; });
    // psi: censoring martingale term
    var ss2 = 0, V2 = 0, nrisk;
    var useCensTerm = !opts.naiveVariance;
    for (g = 0; g < gs.length; g++) {
      nrisk = n - gs[g].from;
      var dc = 0;
      for (q = gs[g].from; q < gs[g].to; q++) if (D[q] === 0) dc++;
      var qu = 0;
      if (dc > 0) {
        var k0 = firstFailAtOrAfter[g], cb = comp[g];
        // q(u) = sum_{t_k >= u} a_k G_k [ e^b B1(u) (1 - E_k) - B0(u) E_k ],  B over competing with T < u
        qu = eb * cb.B1 * sP[k0] - cb.B0 * sQ[k0];
        ss2 -= dc * qu / (nrisk * nrisk);
      }
      for (q = gs[g].from; q < gs[g].to; q++) {
        var z = Z[q], kk = firstFailAtOrAfter[g + 1];   // failures with t_k > T_q start at kk; kk = number with t_k <= T_q
        var kle = kk;
        var ez = z === 1 ? eb : 1;
        // eta: dN part
        var eta = D[q] === 1 ? (z - Eat[g]) : 0;
        // d Lambda part over t_k <= T_q (still at risk)
        eta -= ez * (z * pA[kle] - pAE[kle]);
        // competing subjects stay in the risk set after T_q with weight G(t_k-)/G(T_q-)
        if (D[q] >= 2) {
          var sumAGzE = z * sR[kk] - (sQ[kk]);                                                        // sum a G (z - E) over t_k > T_q
          eta -= ez * sumAGzE / Gm[g];
        }
        var psi = useCensTerm ? (ss2 + (D[q] === 0 ? qu / nrisk : 0)) : 0;
        V2 += (eta + psi) * (eta + psi);
      }
    }
    var se = opts.naiveVariance ? Math.sqrt(1 / dv.I) : Math.sqrt(V2) / dv.I;
    if (!isFinite(b) || !isFinite(se)) return { ok: false, reason: "Fine-Gray fit failed" };
    return { ok: true, coef: b, se: se, info: dv.I, iterations: it + 1 };
  }

  // ---------------------------------------------------------------- per-study analysis
  function analyseStudy(st, horizon) {
    var n = st.time.length, a0 = armSplit(st, 0), a1 = armSplit(st, 1);
    var cnt = function (a, c) { return a.status.filter(function (s) { return c === 2 ? s >= 2 : s === c; }).length; };
    var res = {
      label: st.label, n: n, n_arm: [a0.time.length, a1.time.length],
      n_cause1: [cnt(a0, 1), cnt(a1, 1)], n_cause2: [cnt(a0, 2), cnt(a1, 2)], n_cens: [cnt(a0, 0), cnt(a1, 0)]
    };
    if (!a0.time.length || !a1.time.length) {
      var r0 = "study needs participants in both arms";
      res.cif = null; res.rd = res.logrr = res.cs = res.sd = { ok: false, reason: r0 };
      return res;
    }
    if (horizon != null) {
      var c0 = cifAt(a0.time, a0.status, horizon), c1 = cifAt(a1.time, a1.status, horizon);
      var k0 = km1At(a0.time, a0.status, horizon), k1 = km1At(a1.time, a1.status, horizon);
      res.cif = { arm0: c0, arm1: c1, km1_arm0: k0.ok ? k0.est : null, km1_arm1: k1.ok ? k1.est : null };
      if (!c0.ok || !c1.ok) {
        var why = "arm " + (!c0.ok ? "0" : "1") + ": " + (!c0.ok ? c0.reason : c1.reason);
        res.rd = { ok: false, reason: why }; res.logrr = { ok: false, reason: why };
      } else {
        var vrd = c1.var + c0.var;
        res.rd = vrd > 0 ? { ok: true, yi: c1.est - c0.est, vi: vrd }
          : { ok: false, reason: "zero variance (no events of interest by the horizon in either arm)" };
        if (!(c0.est > 0 && c1.est > 0)) res.logrr = { ok: false, reason: "cumulative incidence is 0 in arm " + (c0.est > 0 ? "1" : "0") + " at the horizon: log ratio undefined (no continuity correction)" };
        else {
          var vlr = c1.var / (c1.est * c1.est) + c0.var / (c0.est * c0.est);
          res.logrr = vlr > 0 ? { ok: true, yi: Math.log(c1.est / c0.est), vi: vlr } : { ok: false, reason: "zero variance" };
        }
      }
    }
    if (res.n_cause1[0] + res.n_cause1[1] === 0) {
      res.cs = res.sd = { ok: false, reason: "no events of interest" };
    } else if (res.n_cause1[0] === 0 || res.n_cause1[1] === 0) {
      var sep = "all events of interest in arm " + (res.n_cause1[0] ? "0" : "1") + ": the hazard-ratio estimate is infinite";
      res.cs = { ok: false, reason: sep }; res.sd = { ok: false, reason: sep };
    } else {
      var cx = coxCS(st), fg = fineGray(st);
      var eff = function (m) {
        if (!m.ok) return m;
        return m.se * m.se > 0 ? { ok: true, yi: m.coef, vi: m.se * m.se, se: m.se } : { ok: false, reason: "zero variance (the standard error is 0)" };
      };
      res.cs = eff(cx); res.sd = eff(fg);
    }
    return res;
  }

  // ---------------------------------------------------------------- stage 2
  function pool(yi, vi, labels, opts) {
    opts = opts || {};
    var k = yi.length;
    if (k < 1) return { ok: false, reason: "no study can contribute to this estimand", k: 0 };
    for (var c = 0; c < k; c++) if (!isFinite(yi[c]) || !(vi[c] > 0) || !isFinite(vi[c]) || !isFinite(1 / vi[c]))
      return { ok: false, reason: "study " + (labels && labels[c] != null ? labels[c] : c + 1) + ": the estimate and its variance must be finite, and the variance above 0", k: k };
    var w = vi.map(function (v) { return 1 / v; }), sw = 0, swy = 0;
    for (var i = 0; i < k; i++) { sw += w[i]; swy += w[i] * yi[i]; }
    var fe = { mu: swy / sw, se: Math.sqrt(1 / sw) };
    var Q = 0; for (i = 0; i < k; i++) Q += w[i] * (yi[i] - fe.mu) * (yi[i] - fe.mu);
    var tau2 = 0;
    if (k >= 2) {
      // REML: Fisher scoring truncated at 0, with step halving so the restricted likelihood never decreases, and a
      // convergence check. Plain scoring cycled between 0.306 and 0 on some data and returned 0 (Codex #790).
      var stat = function (t) {
        var ww = vi.map(function (v) { return 1 / (v + t); }), s1 = 0, s2 = 0, s3 = 0, sy = 0, sl = 0;
        for (var j = 0; j < k; j++) { s1 += ww[j]; s2 += ww[j] * ww[j]; s3 += ww[j] * ww[j] * ww[j]; sy += ww[j] * yi[j]; sl += Math.log(vi[j] + t); }
        var m = sy / s1, r1 = 0, r2 = 0;
        for (j = 0; j < k; j++) { var e = yi[j] - m; r1 += ww[j] * e * e; r2 += ww[j] * ww[j] * e * e; }
        return { ll: -0.5 * (sl + Math.log(s1) + r1), score: 0.5 * (r2 - (s1 - s2 / s1)), info: 0.5 * (s2 - 2 * s3 / s1 + (s2 * s2) / (s1 * s1)) };
      };
// The restricted likelihood can have several maxima (Codex #790: 0 was returned with a higher one inside). The
      // score is scanned from 0 to past its last sign change; each + to - crossing is a maximum, solved by Fisher
      // steps kept inside the bracket; the maximum with the highest likelihood is used (0 when the score there <= 0).
      var ymin = Math.min.apply(null, yi), ymax = Math.max.apply(null, yi), top = k / (k - 1) * (ymax - ymin) * (ymax - ymin) + Math.max.apply(null, vi);
      var ts = [0], t0 = 1e-3 * Math.min.apply(null, vi), ratio = Math.pow(Math.max(2, 2 * top / t0), 1 / 400);
      for (var u = 0; u <= 400; u++) ts.push(t0 * Math.pow(ratio, u));
      var sc = ts.map(function (t) { return stat(t).score; }), best = !(sc[0] > 0) ? { t: 0, ll: stat(0).ll } : null;
      for (u = 0; u < ts.length && sc[u] > 0; u++) if (u === ts.length - 1) {
        // every scanned score is positive: the maximum lies beyond the scan
        var hi0 = ts[u] * 2, g0 = 0; while (stat(hi0).score > 0 && g0++ < 200) hi0 *= 2;
        ts.push(hi0); sc.push(stat(hi0).score); break;
      }
      for (u = 0; u + 1 < ts.length; u++) {
        if (!(sc[u] > 0 && sc[u + 1] <= 0)) continue;
        var lo = ts[u], hi = ts[u + 1], t1 = 0.5 * (lo + hi), cur = null, conv = false;
        for (var it = 0; it < 500; it++) {
          cur = stat(t1);
          if (cur.score === 0) { conv = true; break; }
          if (cur.score > 0) lo = t1; else hi = t1;
          var nt = t1 + cur.score / cur.info;
          if (!(nt > lo && nt < hi)) nt = 0.5 * (lo + hi);
          var moved = Math.abs(nt - t1);
          t1 = nt;
          if (moved < 1e-13 * Math.max(1e-8, t1) || hi - lo < 1e-13 * Math.max(1e-8, t1)) { cur = stat(t1); conv = true; break; }
        }
        if (!conv || !(Math.abs(cur.score) / Math.sqrt(cur.info) < 1e-6)) return { ok: false, reason: "REML estimation of tau2 did not converge", k: k };
        if (!best || cur.ll > best.ll) best = { t: t1, ll: cur.ll };
      }
      if (!best) return { ok: false, reason: "REML estimation of tau2 did not converge (no upper bracket)", k: k };
      tau2 = best.t;
    }
    var wr = vi.map(function (v) { return 1 / (v + tau2); }), swr = 0, swry = 0;
    for (i = 0; i < k; i++) { swr += wr[i]; swry += wr[i] * yi[i]; }
    var muR = swry / swr, seR = Math.sqrt(1 / swr);
    var reml = { mu: muR, se: seR, tau2: tau2, ci_lb: muR - Z975 * seR, ci_ub: muR + Z975 * seR };
    var out = { ok: true, k: k, labels: labels, yi: yi, vi: vi, fe: fe, reml: reml, Q: Q,
                I2: k >= 2 && Q > 0 ? Math.max(0, (Q - (k - 1)) / Q) : 0 };
    if (k >= 2) {
      var qtk = qt975(k - 1), rs = 0;
      for (i = 0; i < k; i++) rs += wr[i] * (yi[i] - muR) * (yi[i] - muR);
      var seK = Math.sqrt(rs / ((k - 1) * swr));
      out.knha = { mu: muR, se: seK, ci_lb: muR - qtk * seK, ci_ub: muR + qtk * seK, narrower_than_wald: seK * qtk < seR * Z975 };
      var sp = Math.sqrt(tau2 + seR * seR);
      out.pi = { lb: muR - qtk * sp, ub: muR + qtk * sp, df: k - 1 };
    } else {
      out.pi = null; out.pi_reason = "prediction interval undefined for k < 2";
    }
    return out;
  }

  var ESTIMANDS = {
    rd: { label: "CIF difference at t", ratio: false, needsHorizon: true },
    logrr: { label: "CIF ratio at t", ratio: true, needsHorizon: true },
    cs: { label: "cause-specific HR", ratio: true, needsHorizon: false },
    sd: { label: "subdistribution HR (Fine-Gray)", ratio: true, needsHorizon: false }
  };

  function run(studies, opts) {
    opts = opts || {};
    var est = opts.estimand || "sd", h = opts.horizon;
    if (!ESTIMANDS[est]) return { ok: false, error: "unknown estimand " + est };
    if (h != null && !(h > 0)) return { ok: false, error: "horizon must be > 0" };
    if (ESTIMANDS[est].needsHorizon && h == null) return { ok: false, error: "this estimand needs a horizon t" };
    var per = studies.map(function (s) { return analyseStudy(s, h); });
    var yi = [], vi = [], labels = [], excluded = [];
    per.forEach(function (r) {
      var e = r[est];
      if (e && e.ok) { yi.push(e.yi); vi.push(e.vi); labels.push(r.label); }
      else excluded.push({ label: r.label, reason: e ? e.reason : "not estimable" });
    });
    var p = pool(yi, vi, labels, opts);
    var res = { ok: p.ok, estimand: est, horizon: h, studies: per, pooled: p, excluded: excluded };
    if (!p.ok) res.error = p.reason;
    return res;
  }

  function runAggregate(rows, opts) {
    opts = opts || {};
    var kind = opts.kind || "effects", yi = [], vi = [], labels = [], excluded = [];
    rows.forEach(function (r) {
      if (kind === "arms") {
        var est = opts.estimand === "logrr" ? "logrr" : "rd";
        if (est === "rd") {
          var v = r.se1 * r.se1 + r.se0 * r.se0;
          if (v > 0) { yi.push(r.F1 - r.F0); vi.push(v); labels.push(r.label); } else excluded.push({ label: r.label, reason: "zero variance" });
        } else if (r.F1 > 0 && r.F0 > 0) {
          var v2 = (r.se1 * r.se1) / (r.F1 * r.F1) + (r.se0 * r.se0) / (r.F0 * r.F0);
          if (v2 > 0) { yi.push(Math.log(r.F1 / r.F0)); vi.push(v2); labels.push(r.label); } else excluded.push({ label: r.label, reason: "zero variance" });
        } else excluded.push({ label: r.label, reason: "cumulative incidence 0 in an arm: log ratio undefined" });
      } else { yi.push(r.yi); vi.push(r.sei * r.sei); labels.push(r.label); }
    });
    var p = pool(yi, vi, labels, opts);
    return { ok: p.ok, error: p.ok ? undefined : p.reason, pooled: p, excluded: excluded };
  }

  // R script reproducing the per-study fits and the pooling (cmprsk / survival / metafor).
  function rScript(studies, opts) {
    opts = opts || {};
    var h = opts.horizon, L = [];
    L.push("# competing-risks-ma: Verify in R (cmprsk, survival, metafor)");
    L.push("library(cmprsk); library(survival); library(metafor)");
    // Labels go into a CSV field (double quotes doubled) inside an R single-quoted string (\\ and ' escaped), so no
    // label can end the string and run as R code (Codex #790).
    var csvField = function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; };
    var rStr = function (x) { return String(x).replace(/\\/g, "\\\\").replace(/'/g, "\\'"); };
    L.push("d <- read.csv(text = '");
    L.push("study,time,event,arm");
    studies.forEach(function (s) { for (var i = 0; i < s.time.length; i++) L.push(rStr(csvField(s.label) + "," + s.time[i] + "," + s.status[i] + "," + s.arm[i])); });
    L.push("', stringsAsFactors = FALSE)");
    L.push("h <- " + (h == null ? "NA" : h));
    L.push("per <- do.call(rbind, lapply(split(d, d$study), function(s) {");
    L.push("  ci <- if (!is.na(h)) timepoints(cuminc(s$time, s$event, group = s$arm), h) else NULL");
    L.push("  g <- function(x, nm) if (!is.null(x) && nm %in% rownames(x)) x[nm, 1] else NA");
    L.push("  cx <- tryCatch(coxph(Surv(time, event == 1) ~ arm, data = s), error = function(e) NULL)");
    L.push("  fg <- tryCatch(crr(s$time, s$event, cov1 = cbind(arm = s$arm)), error = function(e) NULL)");
    L.push("  data.frame(study = s$study[1], F0 = g(ci$est, '0 1'), v0 = g(ci$var, '0 1'), F1 = g(ci$est, '1 1'), v1 = g(ci$var, '1 1'),");
    L.push("    cs = if (is.null(cx)) NA else coef(cx)[1], cs_se = if (is.null(cx)) NA else sqrt(vcov(cx)[1, 1]),");
    L.push("    sd = if (is.null(fg)) NA else fg$coef[1], sd_se = if (is.null(fg)) NA else sqrt(fg$var[1, 1]), sd_conv = if (is.null(fg)) NA else fg$converged)");
    L.push("}))");
    L.push("print(per)");
    L.push("# Check: drop studies the app excluded (separation, zero variance, horizon beyond follow-up) before pooling.");
    var est = opts.estimand || "sd";
    var yv = { rd: ["per$F1 - per$F0", "per$v1 + per$v0"], logrr: ["log(per$F1 / per$F0)", "per$v1 / per$F1^2 + per$v0 / per$F0^2"],
      cs: ["per$cs", "per$cs_se^2"], sd: ["per$sd", "per$sd_se^2"] }[est];
    if (opts.keep && opts.keep.length) L.push("per <- per[per$study %in% c(" + opts.keep.map(function (x) { return JSON.stringify(String(x)); }).join(", ") + "), ]");
    L.push("res <- rma(" + yv[0] + ", " + yv[1] + ", method = '" + (opts.method === "fe" ? "FE" : "REML") + "'); print(res)");
    L.push("k <- res$k; if (k >= 2) print(c(pi.lb = res$b[1] - qt(.975, k - 1) * sqrt(res$tau2 + res$se^2), pi.ub = res$b[1] + qt(.975, k - 1) * sqrt(res$tau2 + res$se^2)))");
    return L.join("\n");
  }

  var api = {
    parseIPD: parseIPD, parseAggregate: parseAggregate, cifAt: cifAt, km1At: km1At, coxCS: coxCS, fineGray: fineGray,
    analyseStudy: analyseStudy, pool: pool, run: run, runAggregate: runAggregate, rScript: rScript, ESTIMANDS: ESTIMANDS
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCompetingRisks = api;
})(typeof window !== "undefined" ? window : globalThis);
