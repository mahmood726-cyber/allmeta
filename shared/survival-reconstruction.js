/*
 * registry-ipd engine — Registry-Native Pseudo-IPD Reconstructor (ct.gov / AACT only)
 * ----------------------------------------------------------------------------------
 * Reconstructs PSEUDO individual-patient time-to-event data from ClinicalTrials.gov /
 * AACT *summary* fields only. There is NO Kaplan-Meier curve and NO true IPD in AACT;
 * the input is exact registry-reported anchors (KM-estimate points, number-at-risk,
 * median, hazard ratio). The edge over digitization tools is ZERO digitization error
 * and full provenance — NOT universal superiority. See README for the scoped claim.
 *
 * Single UMD module (Node + browser). Sections:
 *   1. small numeric utilities (PAVA, RNG, hashing, quantile)
 *   2. survival primitives (KM from IPD, median, RMST, 1-Wasserstein)
 *   3. Cox PH single-covariate (Breslow ties) for the self-audit HR check
 *   4. Tier A — two methods: Guyot inverse-KM (constant censoring) AND censoring-informed
 *      anchor-exact (RESOLVE-IPD CEN-KM style); best-of selected by min 1-Wasserstein to anchors
 *   5. Tier B — parametric (exponential) with seeded bootstrap envelope
 *   6. tiering + self-audit checks (C1..C9) + Bronze/Silver/Gold badge
 *   7. top-level reconstruct()
 *
 * Reference: Guyot P. et al. (2012) BMC Med Res Methodol 12:9.
 */
(function (root, factory) {
  // From registry-ipd/src/engine.js (R-validated, 22/22; goldstandard benchmarked vs ~55
  // real IPD datasets). guyotCore() was rewritten here on 26 December 2026 and differs from
  // upstream; keep it when copying a newer version. QP with risk tables is a local draft
  // extension (December 2026): constraint-tested and compared with IPDfromKM, not equivalent to it.
  // (Convention note: future *claim-only* ports into Ahmadmeta should carry an "Experimental"
  // label; this module is exempt because it ships with a numerical-baseline parity spec.)
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { var api = factory(); root.RIPD = api; root.AlmSurvivalRecon = api; }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ============================================================ 1. utilities

  // Pool-Adjacent-Violators enforcing a NON-INCREASING sequence (isotonic, decreasing).
  // Returns {y, adjusted, maxAdj} where adjusted counts how many points moved.
  function pavaDecreasing(s) {
    const n = s.length;
    const y = s.slice();
    // Work on the negated series to reuse increasing-PAVA logic.
    const v = y.map(x => -x);
    const w = new Array(n).fill(1);
    const val = v.slice();
    const blockW = w.slice();
    const blockStart = []; const blockVal = []; const blockWt = [];
    for (let i = 0; i < n; i++) {
      let cv = val[i], cw = blockW[i], cs = i;
      while (blockVal.length > 0 && blockVal[blockVal.length - 1] >= cv) {
        const pv = blockVal.pop(), pw = blockWt.pop(); cs = blockStart.pop();
        cv = (pv * pw + cv * cw) / (pw + cw); cw = pw + cw;
      }
      blockVal.push(cv); blockWt.push(cw); blockStart.push(cs);
    }
    // expand blocks back
    let idx = n; const out = new Array(n);
    for (let b = blockVal.length - 1; b >= 0; b--) {
      const start = blockStart[b];
      for (let k = start; k < idx; k++) out[k] = -blockVal[b];
      idx = start;
    }
    let adjusted = 0, maxAdj = 0;
    for (let i = 0; i < n; i++) {
      const dlt = Math.abs(out[i] - s[i]);
      if (dlt > 1e-12) { adjusted++; if (dlt > maxAdj) maxAdj = dlt; }
    }
    return { y: out, adjusted, maxAdj };
  }

  // mulberry32 — small, fast, fully deterministic seeded PRNG.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // deterministic 32-bit string hash (so seed = hash(nct_id) is reproducible)
  function hashStr(str) {
    let h = 2166136261 >>> 0;
    str = String(str == null ? '' : str);
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function quantileSorted(sorted, p) {
    if (sorted.length === 0) return NaN;
    if (sorted.length === 1) return sorted[0];
    const idx = p * (sorted.length - 1);
    const lo = Math.floor(idx), hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  // ====================================================== 2. survival primitives

  // Kaplan-Meier estimate from pseudo-IPD rows [{time,status}] (status 1=event,0=censor).
  // Returns step points: [{t, S, nRisk, d, c}] with S right-continuous after event times.
  function kmFromIPD(ipd) {
    if (!ipd.length) return [];
    const rows = ipd.slice().sort((a, b) => a.time - b.time || a.status - b.status);
    const times = [...new Set(rows.map(r => r.time))].sort((a, b) => a - b);
    let nRisk = rows.length, S = 1;
    const steps = [];
    for (const t of times) {
      // Match the exact unique times above: tolerance windows can count rows twice.
      const atT = rows.filter(r => r.time === t);
      const d = atT.filter(r => r.status === 1).length;
      const c = atT.filter(r => r.status === 0).length;
      if (d > 0) S *= (1 - d / nRisk);
      steps.push({ t, S, nRisk, d, c });
      nRisk -= (d + c);
    }
    return steps;
  }

  // Median survival from KM steps = smallest event time with S <= 0.5 (null if not reached).
  // With {interpolate:true}, linearly interpolate the 0.5-crossing between the bracketing points —
  // important for COARSE registry curves, whose step median otherwise snaps up to the next posted
  // timepoint (validated: external same-endpoint median error 40% -> 6% with interpolation).
  // Without interpolation the rule is survival::survfit's (summary(fit)$table["median"]): on an S = 0.5 plateau
  // (to sqrt(machine eps), either side) the median is the midpoint between the plateau start and the next time the
  // curve drops (the plateau start when it never drops again).
  const PLATEAU_TOL = 1.4901161193847656e-8;   // sqrt(.Machine$double.eps), survfit's quantile tolerance
  function medianFromKM(steps, opts) {
    let pt = 0, ps = 1;
    if (opts && opts.interpolate) {
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        if (s.S <= 0.5 + 1e-12) return (ps > 0.5 && ps - s.S > 1e-12) ? pt + (ps - 0.5) / (ps - s.S) * (s.t - pt) : s.t;
        pt = s.t; ps = s.S;
      }
      return null;
    }
    // survival 3.8-6 survmean() minmin(), which gives summary(survfit)$table["median"]: the first time with
    // S < 0.5 + tol; if that S is within tol of 0.5 and the curve later drops strictly below it, the midpoint
    // to the first such time. The tolerance applies on BOTH sides of 0.5 (S = 0.5 + 1e-9 is a 0.5 plateau).
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (s.S < 0.5 + PLATEAU_TOL) {
        if (Math.abs(s.S - 0.5) < PLATEAU_TOL)
          for (let j = i + 1; j < steps.length; j++) if (steps[j].S < s.S) return (s.t + steps[j].t) / 2;
        return s.t;
      }
    }
    return null;
  }

  // Restricted mean survival time to horizon tau (area under the KM step function).
  function rmst(steps, tau) {
    if (!steps.length) return 0;
    let area = 0, prevT = 0, prevS = 1;
    for (const s of steps) {
      const t = Math.min(s.t, tau);
      if (t > prevT) area += prevS * (t - prevT);
      prevT = s.t; prevS = s.S;
      if (s.t >= tau) return area;
    }
    if (tau > prevT) area += prevS * (tau - prevT);
    return area;
  }

  // Evaluate a KM step function (from kmFromIPD) at arbitrary time t (right-continuous).
  function evalKM(steps, t) {
    let S = 1;
    for (const s of steps) { if (s.t <= t) S = s.S; else break; }
    return S;
  }

  // 1-Wasserstein (L1) distance between two survival curves over [0,tau].
  function wasserstein1(stepsA, stepsB, tau, grid) {
    grid = grid || 400;
    let acc = 0; const dt = tau / grid;
    for (let i = 0; i < grid; i++) {
      const t = (i + 0.5) * dt;
      acc += Math.abs(evalKM(stepsA, t) - evalKM(stepsB, t)) * dt;
    }
    return acc;
  }

  // ====================================================== 3. Cox PH (single covariate)

  // Cox partial-likelihood for ONE binary covariate x (1=experimental, 0=control),
  // Breslow ties, Newton-Raphson. Optional ridge penalty stabilises near-separation.
  // rows: [{time, status, x}]. Returns {beta, hr, iters, separated, penalized}.
  function coxLogHR(rows, opts) {
    opts = opts || {};
    const ridge = opts.ridge || 0;
    const nEventExp = rows.filter(r => r.status === 1 && r.x === 1).length;
    const nEventCtl = rows.filter(r => r.status === 1 && r.x === 0).length;
    // `separated` = COMPLETE separation (an arm has no events at all). Quasi-separation
    // (both arms have events but near-perfectly ordered) is NOT caught here — the
    // non-convergence guard below handles it via an auto-ridge retry.
    const separated = nEventExp === 0 || nEventCtl === 0;
    const lam = ridge || (separated ? 1.0 : 0); // auto-ridge under complete separation
    // unique event times
    const evTimes = [...new Set(rows.filter(r => r.status === 1).map(r => r.time))].sort((a, b) => a - b);
    let beta = 0, iters = 0, converged = false;
    for (; iters < 100; iters++) {
      let U = 0, I = 0;
      for (const et of evTimes) {
        // Use the same exact-time rule for event groups and their risk sets.
        const risk = rows.filter(r => r.time >= et);
        const ev = rows.filter(r => r.status === 1 && r.time === et);
        let S0 = 0, S1 = 0;
        for (const r of risk) { const e = Math.exp(beta * r.x); S0 += e; S1 += r.x * e; }
        const dt = ev.length;
        const sumX = ev.reduce((a, r) => a + r.x, 0);
        const p = S0 > 0 ? S1 / S0 : 0;
        U += sumX - dt * p;            // x^2 = x for binary
        I += dt * (p - p * p);
      }
      U -= lam * beta;                 // ridge gradient
      I += lam;
      if (I <= 1e-12) break;
      const step = U / I;
      beta += step;
      if (Math.abs(step) < 1e-8) { iters++; converged = true; break; }
      if (!isFinite(beta)) { beta = Math.sign(U) * 5; break; }
    }
    // Quasi-separation / divergence guard: an unpenalised Newton fit that never met the
    // step tolerance has diverged (beta can reach ~30, HR ~1e13) and would silently
    // contaminate the bootstrap logHR envelope. Retry ONCE with a ridge so the estimate
    // is bounded; the retry is deterministic and does not alter any already-converged fit.
    if (!converged && lam === 0 && !opts._retry) {
      return coxLogHR(rows, Object.assign({}, opts, { ridge: 1.0, _retry: true }));
    }
    return { beta, hr: Math.exp(beta), iters, separated, penalized: lam > 0, converged };
  }

  // ====================================================== 4. Tier A — Guyot inverse-KM

  // Tier A inversion, written from Guyot et al. (2012), equations 3 to 8. The curve is cut at the at-risk
  // times. In every part but the last, the number censored is found so that the published number at risk at
  // the start of the next part is met. Two choices are this module's own: the censored of a part are placed
  // at the middles of equal slices (the paper uses c / (censored + 1)), and in the last part everybody who
  // is left is censored at the last curve point; normalizeAndExpand() then uses the total number of events.
  // Returns the deaths d[] and censored cen[] at each curve point.
  function guyotCore(tS, S, tRisk, nRisk) {
    const last = tS.length - 1, d = tS.map(() => 0), cen = tS.map(() => 0);

    // Part = the curve points from one at-risk time up to the next. When no curve point lies between two
    // at-risk times, the later number is the one that holds at the next curve point.
    const parts = [];
    tRisk.forEach((time, i) => {
      let from = tS.findIndex(t => t >= time - 1e-9);
      if (from < 0) from = last;
      const prev = parts[parts.length - 1];
      if (prev && prev.from === from) prev.n = nRisk[i]; else parts.push({ from, n: nRisk[i] });
    });
    parts.forEach((p, i) => { p.to = i + 1 < parts.length ? parts[i + 1].from - 1 : last; });

    // Censored per curve point when m patients leave part p at a constant rate (eq. 4 and 5).
    function spread(p, m) {
      const count = new Array(p.to - p.from + 1).fill(0);
      const start = tS[p.from], length = tS[p.to + 1] - start;
      for (let j = 0, k = 0; j < m; j++) {
        const time = start + length * (j + 0.5) / m;
        while (p.from + k < p.to && tS[p.from + k + 1] <= time + 1e-12) k++;
        count[k]++;
      }
      return count;
    }

    // Deaths along part p (eq. 6), the number still at risk after it (eq. 7) and the fitted survival.
    function walk(p, fitted, lost) {
      let n = p.n;
      for (let k = p.from; k <= p.to; k++) {
        const expected = k === 0 || n === 0 ? 0 : fitted > 0 ? Math.round(n * (1 - S[k] / fitted)) : S[k] > 0 ? 0 : n;
        d[k] = Math.min(n, Math.max(0, expected));
        if (d[k] > 0) fitted *= 1 - d[k] / n;
        cen[k] = lost[k - p.from];
        n = Math.max(0, n - d[k] - cen[k]);
      }
      return { left: n, fitted };
    }

    let fitted = 1;
    parts.forEach((p, i) => {
      const next = parts[i + 1];
      if (!next) {
        const end = walk(p, fitted, new Array(p.to - p.from + 1).fill(0));
        cen[last] = end.left;
        return;
      }
      // eq. 3: at risk at the next time if nobody were censored, minus the published number
      let censored = Math.round((S[p.from] > 0 ? p.n * (S[next.from] / S[p.from]) : 0) - next.n), end;
      for (let round = 0; round < 5000; round++) {
        censored = Math.max(0, censored);
        end = walk(p, fitted, spread(p, censored));
        const excess = end.left - next.n;
        if (excess === 0) break;
        censored += excess;                      // eq. 8
        if (excess < 0 && censored <= 0) break;  // no censoring left to take away
      }
      fitted = end.fitted;
    });
    return { d, cen };
  }

  // Conserving normalization + expansion. A forward capacity walk fixes the population
  // at EXACTLY N (every patient leaves the risk set once), then reconcile to totEvents by
  // SWAPPING censor<->event (never adding bodies). Remaining at-risk are tail-censored.
  function normalizeAndExpand(tS, d, cen, N, totEvents, followUp, flags) {
    const nt = tS.length;
    const D = d.slice(), C = cen.slice();
    let n = N;
    for (let k = 0; k < nt; k++) {
      if (D[k] < 0) D[k] = 0; if (D[k] > n) D[k] = n;
      if (C[k] < 0) C[k] = 0; if (C[k] > n - D[k]) C[k] = n - D[k];
      n = n - D[k] - C[k];
    }
    let tailC = Math.max(0, n);                 // remaining at-risk -> administrative censor
    const tailT = (followUp != null) ? followUp : tS[nt - 1];
    if (totEvents != null) {
      let delta = totEvents - D.reduce((a, b) => a + b, 0);
      // Distribute the correction PROPORTIONAL to the curve's death profile d[k] (never at t=0),
      // so reconciling to the registry total preserves KM anchor fidelity instead of piling
      // events at the earliest censor. Guyot's constant-censoring assumption systematically
      // mis-splits death/censor when censoring is non-uniform; the registry total fixes the count.
      if (delta > 0) {
        let guard = 0;
        while (delta > 0 && guard++ < 1000) {
          const wsum = D.reduce((a, d, k) => a + (k > 0 && C[k] > 0 ? d : 0), 0);
          if (wsum <= 0) break;
          let moved = 0;
          for (let k = 1; k < nt && delta > 0; k++) {
            if (C[k] <= 0) continue;
            const want = Math.max(0, Math.round(delta * D[k] / wsum));
            const take = Math.min(want, C[k], delta);
            C[k] -= take; D[k] += take; delta -= take; moved += take;
          }
          if (moved === 0) break;
        }
        // any residual: spill to the latest available censor, then the administrative tail
        for (let k = nt - 1; k >= 1 && delta > 0; k--) { const take = Math.min(C[k], delta); C[k] -= take; D[k] += take; delta -= take; }
        while (delta > 0 && tailC > 0) { tailC--; D[nt - 1]++; delta--; }
      } else if (delta < 0) {
        let need = -delta;
        const dsum = D.reduce((a, d, k) => a + (k > 0 ? d : 0), 0);
        for (let k = nt - 1; k >= 1 && need > 0; k--) {
          const want = dsum > 0 ? Math.min(D[k], Math.round((-delta) * D[k] / dsum)) : D[k];
          const take = Math.min(want, D[k], need);
          D[k] -= take; C[k] += take; need -= take;
        }
        for (let k = nt - 1; k >= 1 && need > 0; k--) { const take = Math.min(D[k], need); D[k] -= take; C[k] += take; need -= take; }
        delta = -need;
      }
      if (delta !== 0) flags.push('event_reconciliation_residual:' + delta);
    }
    const ipd = [];
    for (let k = 0; k < nt; k++) {
      for (let j = 0; j < D[k]; j++) ipd.push({ time: tS[k], status: 1 });
      for (let j = 0; j < C[k]; j++) ipd.push({ time: tS[k], status: 0 });
    }
    for (let j = 0; j < tailC; j++) ipd.push({ time: tailT, status: 0 });
    return ipd; // exactly N rows by construction
  }

  function reconstructArmGuyot(arm, flags) {
    let pts = arm.km_points.slice().filter(p => isFinite(p.t) && isFinite(p.S)).sort((a, b) => a.t - b.t);
    // ensure origin
    if (pts.length === 0 || pts[0].t > 1e-9 || pts[0].S < 1 - 1e-9) {
      if (!(Math.abs(pts[0] && pts[0].t) < 1e-9)) pts = [{ t: 0, S: 1 }].concat(pts);
    }
    const tS = pts.map(p => p.t);
    let Svec = pts.map(p => Math.min(1, Math.max(0, p.S)));
    const pav = pavaDecreasing(Svec);
    if (pav.adjusted > 0) flags.push(`monotonicity_adjusted:${pav.adjusted}(max${pav.maxAdj.toFixed(3)})`);
    Svec = pav.y;

    const nar = (arm.nar_points || []).slice().filter(p => isFinite(p.t) && isFinite(p.n)).sort((a, b) => a.t - b.t);
    const tRisk = nar.map(p => p.t);
    const nRisk = nar.map(p => Math.round(p.n));
    // ensure a risk anchor at the first clicked time
    if (tRisk.length === 0 || tRisk[0] > tS[0] + 1e-9) { tRisk.unshift(tS[0]); nRisk.unshift(arm.N || nRisk[0] || 1); }

    const core = guyotCore(tS, Svec, tRisk, nRisk);
    const N = arm.N != null ? arm.N : nRisk[0];
    const ipd = normalizeAndExpand(tS, core.d, core.cen, N, arm.total_events, arm.follow_up_max, flags);
    return { ipd, tS, Svec, tRisk, nRisk };
  }

  // Censoring-informed / anchor-EXACT reconstruction (RESOLVE-IPD CEN-KM style, 2025).
  // Deaths are taken DIRECTLY from the registry curve with at-risk held constant within each
  // interval; censoring is placed only at NAR-anchor boundaries. The reconstructed KM therefore
  // passes through every registry anchor exactly (≈0 Wasserstein) — correct when censoring is
  // administrative (concentrated at the cutoff), which Guyot's constant-censoring assumption
  // mishandles. The two methods are complementary; reconstruct() picks the better fit per trial.
  function reconstructArmAnchorExact(arm, flags) {
    let pts = arm.km_points.slice().filter(p => isFinite(p.t) && isFinite(p.S)).sort((a, b) => a.t - b.t);
    if (pts.length === 0 || pts[0].t > 1e-9 || pts[0].S < 1 - 1e-9) {
      if (!(pts[0] && Math.abs(pts[0].t) < 1e-9)) pts = [{ t: 0, S: 1 }].concat(pts);
    }
    const tS = pts.map(p => p.t);
    let Svec = pavaDecreasing(pts.map(p => Math.min(1, Math.max(0, p.S)))).y;
    const nt = tS.length;
    const nar = (arm.nar_points || []).slice().filter(p => isFinite(p.t) && isFinite(p.n)).sort((a, b) => a.t - b.t);
    const N = arm.N != null ? arm.N : (nar[0] ? Math.round(nar[0].n) : 1);
    // map each NAR time to the nearest curve-anchor index at or after it
    const narTarget = {};
    for (const p of nar) {
      let k = 0; while (k < nt && tS[k] < p.t - 1e-9) k++;
      narTarget[Math.min(k, nt - 1)] = Math.round(p.n);
    }
    const D = new Array(nt).fill(0), C = new Array(nt).fill(0);
    let n = N;
    for (let k = 1; k < nt; k++) {
      const ratio = Svec[k - 1] > 0 ? Svec[k] / Svec[k - 1] : 1;   // conditional survival from the curve
      let d = Math.round(n * (1 - ratio));
      if (d < 0) d = 0; if (d > n) d = n;
      D[k] = d; let after = n - d;
      if (narTarget[k] != null) { const c = Math.max(0, after - narTarget[k]); C[k] = c; after -= c; }
      n = after;
    }
    const ipd = normalizeAndExpand(tS, D, C, N, arm.total_events, arm.follow_up_max, flags);
    return { ipd, tS, Svec };
  }

  // Titman (2026) quadratic-programming reconstruction, adapted to the structured-registry regime.
  // On the cumulative-hazard scale the posted curve fixes the per-interval hazards h_k, so events are
  // d_k = h_k·n_k and the at-risk recursion n_{k+1} = n_k(1-h_k) - c_k is LINEAR in the unknown
  // censoring counts c_k; the registry total-event count E is a LINEAR constraint E = Σ h_k n_k. The
  // remaining censoring degree of freedom is resolved by the convex QP  min ½‖c‖²  s.t. E(c)=E, c≥0,
  // whose minimum-norm non-negative solution is closed-form: c_k = max(0, λ A_k), A_k = ∂E/∂c_k,
  // λ = (E - E0)/Σ A_k², E0 = N(1 - S_K). With NAR/marked censoring this is exact; here it best-fits
  // the curve under the event-count constraint. Beats anchor-exact under heavy administrative censoring
  // (validate/titman_qp.js). Degrades to curve-only when no total_events is posted.
  function reconstructArmQP(arm, flags) {
    if ((arm.nar_points || []).length) return reconstructArmQPNar(arm, flags);
    let pts = arm.km_points.slice().filter(p => isFinite(p.t) && isFinite(p.S)).sort((a, b) => a.t - b.t);
    if (!(pts[0] && Math.abs(pts[0].t) < 1e-9)) pts = [{ t: 0, S: 1 }].concat(pts);
    const tS = pts.map(p => p.t);
    const Svec = pavaDecreasing(pts.map(p => Math.min(1, Math.max(0, p.S)))).y;
    const nt = tS.length;
    const N = arm.N != null ? arm.N : 1;
    const h = [0];                                   // h[k] = discrete hazard over interval ending at tS[k]
    for (let k = 1; k < nt; k++) h[k] = Math.min(0.999, Math.max(0, Svec[k - 1] > 0 ? 1 - Svec[k] / Svec[k - 1] : 0));
    // curve-only at-risk n0 and event ceiling E0 = N(1 - S_K)
    const n0 = new Array(nt + 1); n0[1] = N;
    for (let k = 1; k < nt; k++) n0[k + 1] = n0[k] * (1 - h[k]);
    let E0 = 0; for (let k = 1; k < nt; k++) E0 += h[k] * n0[k];
    // sensitivities A_k = ∂E/∂c_k = -Σ_{m>k} h_m Π_{l=k+1}^{m-1}(1-h_l)  (≤ 0, constant)
    const A = new Array(nt).fill(0);
    for (let k = 1; k < nt; k++) {
      let a = 0;
      for (let m = k + 1; m < nt; m++) { let prod = 1; for (let l = k + 1; l <= m - 1; l++) prod *= (1 - h[l]); a += h[m] * prod; }
      A[k] = -a;
    }
    let sumA2 = 0; for (let k = 1; k < nt; k++) sumA2 += A[k] * A[k]; if (sumA2 <= 0) sumA2 = 1;
    const E = arm.total_events;
    const Etarget = (E != null && E > 0) ? Math.min(E, E0) : E0;
    const lambda = (Etarget - E0) / sumA2;            // ≤ 0
    const c = new Array(nt).fill(0);
    for (let k = 1; k < nt; k++) c[k] = Math.max(0, lambda * A[k]);
    // Realise pseudo-IPD directly: d_k events SPREAD across interval (tS[k-1], tS[k]] and c_k censored
    // at the interval end tS[k]. Spreading (not piling at the anchor) is what makes the at-risk sets —
    // and hence the Cox HR — correct; placing every event at the anchor time biases the HR.
    const ipd = [];
    let n = N;
    for (let k = 1; k < nt; k++) {
      const dk = Math.min(Math.round(h[k] * n), n);
      const t0 = tS[k - 1], t1 = tS[k];
      for (let i = 0; i < dk; i++) ipd.push({ time: t0 + (t1 - t0) * (i + 0.5) / Math.max(1, dk), status: 1 });
      const ck = Math.min(Math.round(c[k]), n - dk);
      for (let i = 0; i < ck; i++) ipd.push({ time: t1, status: 0 });
      n -= dk + ck;
    }
    const tailT = arm.follow_up_max != null ? arm.follow_up_max : tS[nt - 1];
    for (let i = 0; i < Math.max(0, Math.round(n)); i++) ipd.push({ time: tailT, status: 0 });
    return { ipd, tS, Svec };
  }

  // Curve/table-first extension of the QP route. Fractional censor mass is solved
  // per risk interval; phi is the fraction censored before that cell's events.
  // Bisection tunes phi to the posted total. A bounded integer beam then keeps
  // the actual KM within 0.01 at EVERY posted point and the risk table exact.
  // Feasibility below is for this censor-placement model/search, not a proof
  // about all possible IPD. No events are invented beyond the observed curve.
  function reconstructArmQPNar(arm, flags, riskTargets) {
    const N = arm.N, nar = (riskTargets || arm.nar_points).slice().sort((a, b) => a.t - b.t);
    const pts = arm.km_points.slice().sort((a, b) => a.t - b.t);
    if (!Number.isInteger(N) || N <= 0) throw new Error('Number at risk requires a positive integer N');
    if (!pts.length || pts.some((p, i) => !Number.isFinite(p.t) || p.t < 0 || !Number.isFinite(p.S) ||
        p.S < 0 || p.S > 1 || (i && (p.t <= pts[i-1].t || p.S > pts[i-1].S))))
      throw new Error('Curve requires distinct times and nonincreasing survival in [0,1]');
    if (pts[0].t > 0) pts.unshift({ t: 0, S: 1 });
    if (Math.abs(pts[0].S - 1) > .01) throw new Error('Curve at zero is incompatible with N at risk');
    const last = pts[pts.length-1].t, end = arm.follow_up_max == null ? last : arm.follow_up_max;
    if (!Number.isFinite(end) || end < last) throw new Error('Risk table/curve exceeds follow-up');
    let prev = { t: -1, n: N };
    for (const p of nar) {
      if (!Number.isFinite(p.t) || p.t < 0 || p.t > end || p.t <= prev.t ||
          !Number.isInteger(p.n) || p.n < 0 || p.n > prev.n || (p.t === 0 && p.n !== N))
        throw new Error('Invalid number-at-risk table: require distinct times, decreasing integer counts and N at zero within follow-up');
      prev = p;
    }
    if (nar[0].t > 0) nar.unshift({ t: 0, n: N });
    const requested = arm.total_events;
    if (requested != null && (!Number.isInteger(requested) || requested < 0 || requested > N))
      throw new Error('Invalid total_events for risk-table reconstruction');
    // Preserve an already feasible total-only solution, including its times.
    // Unlike the rejected projection's shortcut, this checks the KM too.
    if (!riskTargets) {
      const base = reconstructArmQP(Object.assign({}, arm, {nar_points:[]}), []);
      const km = kmFromIPD(base.ipd);
      if (base.ipd.length === N && base.ipd.reduce((s,x)=>s+x.status,0) === requested &&
          arm.nar_points.every(p=>Math.abs(base.ipd.filter(x=>x.time>=p.t).length-p.n)<=1) &&
          arm.km_points.every(p=>Math.abs(evalKM(km,p.t)-p.S)<=.01+1e-12))
        return finish(base.ipd,{method:'retained-feasible-total-only',iterations:0,residual:0});
    }
    function survival(t) {
      if (t >= last) return pts[pts.length-1].S;
      const k = pts.findIndex(p => p.t >= t);
      if (k === 0) return pts[0].S;
      const a = pts[k-1], b = pts[k], w = (t-a.t)/(b.t-a.t);
      // A zero endpoint cannot be interpolated on the log scale.
      return b.S === 0 ? a.S*(1-w) : Math.exp(Math.log(a.S)*(1-w)+Math.log(b.S)*w);
    }
    const groups = nar.map((p, b) => {
      const hi = b+1 < nar.length ? nar[b+1].t : end;
      const dep = b+1 < nar.length ? p.n-nar[b+1].n : p.n;
      const times = [p.t, ...pts.map(x => x.t).filter(t => t > p.t && t < hi), hi];
      return { n: p.n, dep, lo: p.t, hi, cells: times.slice(1).map((t, j) => ({
        lo: times[j], hi: t, S: survival(t), h: survival(times[j]) > 0 ? 1-survival(t)/survival(times[j]) : 0,
        anchor: pts.some(p => p.t === t), tail: times[j] >= last
      })) };
    });
    function fit(phi) {
      const cells = [];
      groups.forEach((g, b) => {
        function run(C) {
          let n = g.n, sum = 0;
          const rows = g.cells.map(x => {
            const c = g.hi > g.lo ? C*(x.hi-x.lo)/(g.hi-g.lo) : C;
            const d = x.h*Math.max(0, n-phi*c);
            n -= d+c; sum += d+c;
            return Object.assign({}, x, { d, c, b });
          });
          return { rows, sum };
        }
        let lo = 0, hi = g.dep;
        for (let k = 0; k < 50; k++) {
          const mid = (lo+hi)/2;
          if (run(mid).sum > g.dep) hi = mid; else lo = mid;
        }
        const r = run(lo);
        // Do not scale the hazard to force an incompatible table. Integer
        // feasibility is checked against the original posted curve below.
        cells.push(...r.rows);
      });
      return cells;
    }
    const total = cells => cells.reduce((s,x) => s+x.d,0);
    const high = fit(0), low = fit(1), target = requested == null ? total(fit(.5)) : requested;
    let lo = 0, hi = 1;
    for (let k = 0; k < 36; k++) {
      const mid = (lo+hi)/2;
      if (total(fit(mid)) > target) lo = mid; else hi = mid;
    }
    const phi = (lo+hi)/2;
    // Integer risk budgets are exact. Candidate early censors p and events d
    // give S_new = S_old * (1-d/(n-p)); late censors do not change KM.
    // Retain several survival paths per (risk count,event count), because
    // rounding a fractional schedule without this guard can exceed 0.01.
    function integerFit(cells, phi) {
      let beam = [{ n: N, e: 0, S: 1, score: 0, path: [] }], cum = 0, b = -1;
      let remaining = total(cells);
      for (let i = 0; i < cells.length; i++) {
        const x = cells[i], g = groups[x.b], final = i+1 === cells.length || cells[i+1].b !== x.b;
        if (b !== x.b) { b = x.b; cum = 0; }
        cum += x.d+x.c; remaining -= x.d;
        const next = [];
        for (const q of beam) {
          const idealGo = Math.round(cum) - (g.n-q.n);
          const maxGo = q.n-(g.n-g.dep);
          const gos = final ? [maxGo] : Array.from({length:5},(_,j)=>idealGo+j-2);
          for (const go of gos) {
            if (go < 0 || go > maxGo) continue;
            const h = q.S > 0 ? Math.max(0,1-x.S/q.S) : 0;
            const idealD = Math.round(h*(q.n-phi*go)/Math.max(1e-12,1-phi*h));
            const ds = x.tail || x.h === 0 ? [0] : Array.from({length:5},(_,j)=>idealD+j-2);
            for (const d of ds) {
              if (d < 0 || d > go) continue;
              const c = go-d, optimalP = h > 0 ? q.n-d/h : phi*c;
              const ps = [...new Set([0,c,Math.round(phi*c),Math.floor(optimalP),Math.ceil(optimalP)])];
              for (const p of ps) {
                if (p < 0 || p > c || (d && q.n-p < d)) continue;
                const S = d ? q.S*(1-d/(q.n-p)) : q.S, error = Math.abs(S-x.S);
                if (x.anchor && error > .01+1e-12) continue;
                const e = q.e+d;
                const score = q.score + error*error*1e4 + .02*Math.pow(go-idealGo,2) + .002*Math.pow(p-phi*c,2);
                next.push({ n:q.n-go, e, S, score,
                  rank:score+.5*Math.pow(e+remaining-target,2), path:q.path.concat([{lo:x.lo,hi:x.hi,d,c,p}]) });
              }
            }
          }
        }
        next.sort((a,b)=>a.rank-b.rank || a.score-b.score || a.e-b.e);
        const seen = new Set(); beam = [];
        for (const q of next) {
          const key = q.n+':'+q.e+':'+Math.round(q.S*2000);
          if (seen.has(key)) continue;
          seen.add(key); beam.push(q); if (beam.length === 64) break;
        }
        if (!beam.length) return null;
      }
      beam.sort((a,b)=>Math.abs(a.e-target)-Math.abs(b.e-target) || a.score-b.score);
      return beam[0];
    }
    let best = null, attempts = 0;
    const phis = [...new Set([phi,0,1,.5])];
    for (const p of phis) {
      const q = integerFit(p === 0 ? high : p === 1 ? low : fit(p),p); attempts++;
      if (q && (!best || Math.abs(q.e-target) < Math.abs(best.e-target) ||
          (Math.abs(q.e-target) === Math.abs(best.e-target) && q.score < best.score))) best = Object.assign(q,{phi:p});
      if (best && best.e === target) break;
    }
    if (!best && !riskTargets) {
      // Rounded posted KM and integer risk counts can conflict by one patient
      // (e.g. 43/60 > .70+.01). Use the existing +/-1 table tolerance only
      // when exact counts cannot satisfy the curve guard.
      let relaxed = null;
      for (let i = 0; i < nar.length; i++) for (const delta of [-1,1]) {
        if (nar[i].t === 0) continue;
        const alt = nar.map((p,j)=>({t:p.t,n:p.n+(j===i?delta:0)}));
        try {
          const r = reconstructArmQPNar(arm, [], alt);
          if (!relaxed || Math.abs(r.constraints.total_events.difference) < Math.abs(relaxed.constraints.total_events.difference)) relaxed = r;
        } catch (e) {
          if (!/risk|Curve/.test(e.message)) throw e;
        }
      }
      if (relaxed) {
        if (relaxed.constraints.unmet.length) flags.push('qp_constraint_unmet:'+arm.arm_id+':total_events');
        return relaxed;
      }
    }
    if (!best) throw new Error('Curve and number-at-risk constraints incompatible with integer censor-placement search; no pseudo-IPD emitted');
    const ipd = [];
    best.path.forEach(x => {
      const span = x.hi-x.lo;
      for (let j=0;j<x.p;j++) ipd.push({time:x.lo+span*.01*(j+.5)/x.p,status:0});
      for (let j=0;j<x.d;j++) ipd.push({time:x.lo+span*(.02+.96*(j+.5)/x.d),status:1});
      for (let j=0;j<x.c-x.p;j++) ipd.push({time:x.hi-span*.01*(j+.5)/(x.c-x.p),status:0});
    });
    // Do not leave an avoidable one-patient total miss after integerisation.
    // Changing a departure's status leaves every risk count unchanged. Accept
    // only changes on observed falling cells that pass every original KM guard;
    // choose the smallest squared curve error deterministically. Each accepted
    // change reduces the event difference by one, so at most N are possible.
    // At most MAX_REFINEMENTS single-patient corrections per arm: each trial of a correction rebuilds the curve, so a
    // large arm would otherwise take minutes. A capped arm reports the remaining event difference instead.
    const MAX_REFINEMENTS = Math.max(4, Math.min(100, Math.floor(40000 / Math.max(1, ipd.length))));
    let refinements = 0, events = best.e, refinementCapped = false;
    while (requested != null && events !== requested) {
      if (refinements >= MAX_REFINEMENTS) { refinementCapped = true; break; }
      const status = events < requested ? 1 : 0;
      let pick = -1, score = Infinity, seenBlock = '', block = 0;
      for (let i = 0; i < ipd.length; i++) {
        const row = ipd[i], k = pts.findIndex(p=>p.t>=row.time);
        if (i && row.status !== ipd[i-1].status) block++;
        if (row.status === status || k <= 0 || pts[k].S === pts[k-1].S) continue;
        // Neighbours of the same status in one cell change the curve almost alike: try one of them.
        if (seenBlock === k+':'+block) continue;
        seenBlock = k+':'+block;
        const old = row.status; row.status = status;
        const km = kmFromIPD(ipd), errors = arm.km_points.map(p=>Math.abs(evalKM(km,p.t)-p.S));
        row.status = old;
        if (errors.some(e=>e>.01+1e-12)) continue;
        const loss = errors.reduce((s,e)=>s+e*e,0);
        if (loss < score) { score = loss; pick = i; }
      }
      if (pick < 0) break;
      ipd[pick].status = status; events += status ? 1 : -1; refinements++;
    }
    return finish(ipd, {method:'censor-position-bisection-integer-beam',phi:best.phi,iterations:36,attempts,
      beam_width:64,fractional_range:[total(low),total(high)],integer_refinements:refinements,refinement_capped:refinementCapped,max_refinements:MAX_REFINEMENTS,residual:0,tolerance:1e-8});
    function finish(ipd, solver) {
      const km = kmFromIPD(ipd), rebuilt = ipd.reduce((s,x)=>s+x.status,0);
      const deviation = Math.max(...arm.km_points.map(p => Math.abs(evalKM(km,p.t)-p.S)));
      const points = arm.nar_points.map(p => ({t:p.t,posted:p.n,reconstructed:ipd.filter(r=>r.time>=p.t).length}));
      if (ipd.length !== N || deviation > .01+1e-12 || points.some(p=>Math.abs(p.posted-p.reconstructed)>1))
        throw new Error('Curve/risk-table postcondition failed; no pseudo-IPD emitted');
      const difference = requested == null ? null : rebuilt-requested, met = difference === 0;
      const capped = !!(solver && solver.refinement_capped);
      const reason = requested != null && !met && capped ?
        'The search for a closer total stopped at its limit of ' + solver.max_refinements + ' single-patient corrections for an arm of this size; a closer total may exist. The curve and risk table were kept.' :
        requested != null && !met ?
        (difference < 0 ? 'Upper event limit: curve tolerance (0.01), risk-table departures and censor-only unobserved tail bind. ' :
          'Lower event limit: the posted curve requires more failures with these risk-table departures. ') +
        'Closest total found by bounded integer censor placement, not a global infeasibility proof.' : null;
      const constraints = {
        curve: {tolerance:.01,met:true,max_deviation:deviation},
        nar: {tolerance:1,met:true,points},
        total_events: {posted:requested == null ? null : requested,rebuilt,difference,
          feasible:requested == null ? null : met,reason,reconstructed:rebuilt,met:requested == null ? null : met,
          scope:'bounded integer censor-placement model'},
        unmet:reason ? ['total_events'] : [], reason,
        solver
      };
      if (reason) flags.push('qp_constraint_unmet:'+arm.arm_id+':total_events');
      return {ipd,tS:pts.map(p=>p.t),Svec:pts.map(p=>p.S),constraints};
    }
  }

  // right-continuous survival step from sparse registry anchors
  function anchorStepFn(km_points) {
    const p = km_points.slice().sort((a, b) => a.t - b.t);
    return function (t) { let S = 1; for (const q of p) { if (q.t <= t + 1e-9) S = q.S; else break; } return S; };
  }
  // 1-Wasserstein (L1 area) between a reconstruction's KM and the registry anchor step
  function armAnchorWasserstein(arm, ipd) {
    if (!arm.km_points || !arm.km_points.length) return 0;
    const km = kmFromIPD(ipd), aStep = anchorStepFn(arm.km_points);
    const tau = Math.max.apply(null, arm.km_points.map(p => p.t)) || 1;
    const grid = 240, dt = tau / grid; let acc = 0;
    for (let i = 0; i < grid; i++) { const t = (i + 0.5) * dt; acc += Math.abs(evalKM(km, t) - aStep(t)) * dt; }
    return acc;
  }

  // NOTE: HR-calibration deliberately reconstructs the experimental arm with Guyot (the only
  // method exposing the total_events knob that the calibration bisection solves on); QP is
  // curve-locked (events capped at E0=N(1-S_K)) and cannot be driven to an arbitrary HR. A
  // known consequence is that a QP-selected trial's calibrated experimental arm is Guyot while
  // its comparator stays QP — an internal method mismatch tracked for a future single-method
  // calibration pass. Do NOT route 'qp' here without redesigning calibrateHR.
  function armReconByMethod(arm, method, flags) {
    return method === 'anchor-exact' ? reconstructArmAnchorExact(arm, flags) : reconstructArmGuyot(arm, flags);
  }

  // HR-CALIBRATION: make the reconstructed pseudo-IPD reproduce the registry-reported HR by
  // 1-D-solving the experimental arm's censoring level (total_events). More events in the
  // experimental arm => it looks worse => higher HR, so beta is monotincreasing in total_events;
  // bisection converges. Anchors are preserved (total_events only re-splits death/censor), so the
  // result stays consistent with BOTH the reported curve and the published effect — the right
  // object for downstream IPD meta-analysis. Not a validation of recovery (it imposes the HR).
  function calibrateHR(trial, result, flags) {
    const hr = trial.hr; if (!hr || hr.value == null) return;
    if (result.expIdx == null || result.ctlIdx == null) return;
    const expSpec = trial.arms[result.expIdx];
    const ctlIpd = result.arms[result.ctlIdx].ipd;
    const N = expSpec.N; if (!N) return;
    const target = Math.log(hr.value);
    const betaFor = (te) => {
      const a2 = Object.assign({}, expSpec, { total_events: te });
      const ipd = armReconByMethod(a2, result.method, []).ipd;
      return coxLogHR(ipd.map(r => ({ time: r.time, status: r.status, x: 1 }))
        .concat(ctlIpd.map(r => ({ time: r.time, status: r.status, x: 0 })))).beta;
    };
    // Bracket the full feasible event range [1, N]. A nonzero floor (e.g. 0.03*N) would
    // exclude the true root for strongly-protective, low-event trials (common in CV/oncology),
    // silently clamping teStar upward and forcing MORE experimental events than the registry
    // reported — breaking the very total_events anchor this engine preserves.
    let lo = 1, hi = N;
    const blo = betaFor(lo), bhi = betaFor(hi);
    let teStar, outOfBracket = false;
    if (target <= blo) { teStar = lo; outOfBracket = true; }
    else if (target >= bhi) { teStar = hi; outOfBracket = true; }
    else {
      for (let it = 0; it < 30 && hi - lo > 1; it++) {
        const mid = Math.round((lo + hi) / 2);
        if (betaFor(mid) < target) lo = mid; else hi = mid;
      }
      teStar = hi;
    }
    const a2 = Object.assign({}, expSpec, { total_events: teStar });
    result.arms[result.expIdx].ipd = armReconByMethod(a2, result.method, flags).ipd;
    const achieved = Math.exp(betaFor(teStar));
    result.calibrated = { target_hr: hr.value, achieved_hr: +achieved.toFixed(4), exp_total_events: teStar, out_of_bracket: outOfBracket };
    // The registry HR could not be reached within the feasible event range — the reported
    // achieved_hr is the closest attainable, NOT a successful calibration. Flag it.
    if (outOfBracket) flags.push('hr_uncalibrated_out_of_bracket');
    flags.push('hr_calibrated:te=' + teStar + ',hr=' + achieved.toFixed(3));
  }

  // ====================================================== 5. Tier B — parametric

  // Calibrate a per-arm survival model and emit pseudo-IPD. Exponential by default;
  // Weibull when shape is identifiable from (median, events, follow-up).
  function parametricArm(params, rng) {
    const { N, median, lambda, cutoff, shape, targetEvents } = params;
    const k = shape || 1;
    const b = median / Math.pow(Math.log(2), 1 / k);  // scale from median
    const lam = (k === 1) ? (lambda != null ? lambda : Math.log(2) / median) : null;
    const T = [];
    for (let i = 0; i < N; i++) {
      const u = Math.max(1e-12, rng());
      T.push(k === 1 ? -Math.log(u) / lam : b * Math.pow(-Math.log(u), 1 / k));
    }
    // Condition on the registry-reported event count: set the admin cutoff to the
    // order statistic between the E-th and (E+1)-th smallest latent time => EXACTLY
    // E observed events. Falls back to a fixed cutoff when targetEvents is absent.
    let C = cutoff;
    if (targetEvents != null && targetEvents >= 0 && targetEvents <= N) {
      if (targetEvents === 0) C = -1;                 // all censored
      else if (targetEvents === N) C = Infinity;
      else { const s = T.slice().sort((a, b) => a - b); C = (s[targetEvents - 1] + s[targetEvents]) / 2; }
    }
    const ipd = [];
    for (let i = 0; i < N; i++) {
      const ev = T[i] <= C;
      ipd.push({ time: ev ? T[i] : Math.min(T[i], isFinite(C) ? Math.max(C, 0) : T[i]), status: ev ? 1 : 0 });
    }
    return ipd;
  }

  // Solve admin cutoff C so expected events match total_events for exponential.
  function solveCutoffExp(lambda, N, totEvents) {
    if (totEvents == null || N == null) return null;
    const frac = totEvents / N;
    if (frac <= 0 || frac >= 1) return null;
    return -Math.log(1 - frac) / lambda;
  }

  function logCItoSD(point, lo, hi, oneSided) {
    if (lo != null && hi != null && lo > 0 && hi > 0) return (Math.log(hi) - Math.log(lo)) / (2 * 1.959964);
    const bound = (hi != null && hi > 0) ? hi : (lo != null && lo > 0 ? lo : null);
    if (bound != null && point > 0) return Math.abs(Math.log(bound) - Math.log(point)) / 1.644854; // one-sided
    return 0;
  }

  function reconstructTierB(trial, flags, opts) {
    opts = opts || {};
    const B = opts.bootstrap == null ? 1000 : opts.bootstrap;
    const seed = hashStr(trial.nct_id) ^ 0x9e3779b9;
    const arms = trial.arms;
    const ctlIdx = arms.findIndex(a => a.role === 'comparator');
    const expIdx = arms.findIndex(a => a.role === 'experimental');
    const ci = ctlIdx >= 0 ? ctlIdx : 0;
    const ei = expIdx >= 0 ? expIdx : 1;
    const hr = trial.hr || {};

    function buildOnce(rng, medianMul, hrMul) {
      const out = [];
      const cMed = arms[ci].median.value * (medianMul[ci] || 1);
      const cLam = Math.log(2) / cMed;
      const cCut = arms[ci].follow_up_max || (cMed * 3);
      out[ci] = { ipd: parametricArm({ N: arms[ci].N, median: cMed, lambda: cLam, cutoff: cCut, targetEvents: arms[ci].total_events }, rng), lambda: cLam };
      // experimental: PH anchor on HR if available, else its own median
      let eLam, primary;
      if (hr.value) { eLam = cLam * hr.value * (hrMul || 1); primary = 'hr'; }
      else { const eMed = arms[ei].median.value * (medianMul[ei] || 1); eLam = Math.log(2) / eMed; primary = 'median'; }
      const eMedEff = Math.log(2) / eLam;
      const eCut = arms[ei].follow_up_max || (eMedEff * 3);
      out[ei] = { ipd: parametricArm({ N: arms[ei].N, median: eMedEff, lambda: eLam, cutoff: eCut, targetEvents: arms[ei].total_events }, rng), lambda: eLam, primary };
      return out;
    }

    // central (unperturbed) draw
    const rng0 = mulberry32(seed);
    const central = buildOnce(rng0, {}, 1);
    if (central[ei].primary === 'hr' && arms[ei].median && arms[ei].median.value) {
      const medRatio = arms[ci].median.value / arms[ei].median.value;
      if (Math.abs(Math.log(medRatio) - Math.log(hr.value)) > Math.log(1.15))
        flags.push('hr_median_inconsistent');
    }
    flags.push('assumption:parametric_exponential');

    // bootstrap envelope
    const medSDc = arms[ci].median ? logCItoSD(arms[ci].median.value, arms[ci].median.ci_low, arms[ci].median.ci_high) : 0;
    const hrSD = logCItoSD(hr.value, hr.ci_low, hr.ci_high, hr.one_sided);
    const meds = [], lhrs = [], rmsts = [];
    let bseed = seed;
    for (let b = 0; b < B; b++) {
      bseed = (bseed + 0x6D2B79F5) >>> 0;
      const rng = mulberry32(bseed);
      const mm = {}; mm[ci] = Math.exp(gauss(rng) * medSDc);
      const hm = Math.exp(gauss(rng) * hrSD);
      const draw = buildOnce(rng, mm, hm);
      const kmE = kmFromIPD(draw[ei].ipd), kmC = kmFromIPD(draw[ci].ipd);
      const me = medianFromKM(kmE); if (me != null) meds.push(me);
      const cox = coxLogHR(draw[ei].ipd.map(r => ({ ...r, x: 1 })).concat(draw[ci].ipd.map(r => ({ ...r, x: 0 }))));
      lhrs.push(cox.beta);
      const tau = Math.min(maxTime(draw[ei].ipd), maxTime(draw[ci].ipd));
      rmsts.push(rmst(kmE, tau) - rmst(kmC, tau));
    }
    meds.sort((a, b) => a - b); lhrs.sort((a, b) => a - b); rmsts.sort((a, b) => a - b);
    // When the experimental event fraction is < 50% the KM never reaches S<=0.5, so every
    // bootstrap median is null and meds is (near-)empty. quantileSorted([]) returns NaN, which
    // JSON-serialises to null and is indistinguishable from a missing arm. Emit an explicit
    // null + flag instead of a silent [NaN, NaN].
    const medReached = meds.length >= 0.5 * B;
    if (!medReached) flags.push('exp_median_not_reached');
    const envelope = {
      median_exp: medReached ? [quantileSorted(meds, 0.025), quantileSorted(meds, 0.975)] : null,
      logHR: [quantileSorted(lhrs, 0.025), quantileSorted(lhrs, 0.975)],
      rmst_diff: [quantileSorted(rmsts, 0.025), quantileSorted(rmsts, 0.975)],
      bootstrap: B
    };
    const armsOut = arms.map((a, i) => ({ arm_id: a.arm_id, label: a.label, role: a.role, ipd: central[i].ipd }));
    return { arms: armsOut, envelope, expIdx: ei, ctlIdx: ci };
  }

  function gauss(rng) { // Box-Muller
    let u = 0, v = 0; while (u === 0) u = rng(); while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function maxTime(ipd) { return ipd.reduce((m, r) => Math.max(m, r.time), 0); }

  // ============================================ 5b. Royston–Parmar flexible parametric (spline)

  // We have EXACT registry (t,S) anchors, so the RP model log H(t) = s(log t; gamma) is fit by
  // ordinary least squares on (x=log t, y=log(-log S)) — no IPD/MLE needed. Restricted cubic
  // spline basis (Royston & Parmar 2002). Yields a smooth, monotone, extrapolatable S(t):
  // S(t) = exp(-exp(eta(log t))).
  function rcsBasis(x, knots) {
    const m = knots.length, kmin = knots[0], kmax = knots[m - 1];
    const cube = (z) => (z > 0 ? z * z * z : 0);
    const out = [x];
    for (let j = 1; j < m - 1; j++) {
      const kj = knots[j], lam = (kmax - kj) / (kmax - kmin);
      out.push(cube(x - kj) - lam * cube(x - kmin) - (1 - lam) * cube(x - kmax));
    }
    return out; // length m-1
  }
  function gaussSolve(A, b) {
    const n = b.length, M = A.map((r, i) => r.concat(b[i]));
    for (let col = 0; col < n; col++) {
      let piv = col; for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      const tmp = M[col]; M[col] = M[piv]; M[piv] = tmp;
      const d = M[col][col] || 1e-12;
      for (let r = 0; r < n; r++) { if (r === col) continue; const f = M[r][col] / d; for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c]; }
    }
    return M.map((r, i) => r[n] / (r[i] || 1e-12));
  }
  function olsSolve(X, y) {
    const p = X[0].length, A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
    for (let i = 0; i < X.length; i++) for (let j = 0; j < p; j++) { b[j] += X[i][j] * y[i]; for (let k = 0; k < p; k++) A[j][k] += X[i][j] * X[i][k]; }
    for (let j = 0; j < p; j++) A[j][j] += 1e-8; // ridge for stability
    return gaussSolve(A, b);
  }
  function fitRoystonParmar(km_points) {
    const pts = km_points.filter(p => p.t > 0 && p.S > 1e-6 && p.S < 1 - 1e-9).sort((a, b) => a.t - b.t);
    if (pts.length < 3) return null;
    const xs = pts.map(p => Math.log(p.t));
    const ys = pts.map(p => Math.log(-Math.log(p.S)));         // complementary log-log
    const n = pts.length, ndf = n >= 8 ? 3 : n >= 5 ? 2 : 1;   // spline df scales with anchor count
    const knots = [xs[0]];
    for (let j = 1; j < ndf; j++) knots.push(quantileSorted(xs, j / ndf));
    knots.push(xs[xs.length - 1]);
    const X = xs.map(x => [1].concat(rcsBasis(x, knots)));
    const gamma = olsSolve(X, ys);
    const predict = (t) => {
      if (t <= 0) return 1;
      const eta = [1].concat(rcsBasis(Math.log(t), knots)).reduce((s, bb, i) => s + bb * gamma[i], 0);
      return Math.min(1, Math.max(0, Math.exp(-Math.exp(eta))));
    };
    return { predict, gamma, knots, df: ndf };
  }
  // Replace coarse anchors with a dense, monotone RP-smoothed set (optionally extrapolated to tau).
  function densifyWithRP(trial, flags, extrapolateTo) {
    const t2 = JSON.parse(JSON.stringify(trial));
    let applied = false;
    for (const a of t2.arms) {
      if (!a.km_points || a.km_points.length < 3) continue;
      const rp = fitRoystonParmar(a.km_points);
      if (!rp) continue;
      const ts = a.km_points.map(p => p.t).filter(x => x > 0);
      const tmin = Math.min.apply(null, ts), tmax = extrapolateTo || Math.max.apply(null, ts);
      const G = 24, dense = [{ t: 0, S: 1 }];
      let prev = 1;
      for (let i = 1; i <= G; i++) {
        const t = tmin + (tmax - tmin) * i / G;
        let S = Math.min(prev, rp.predict(t));   // enforce monotone non-increasing
        prev = S; dense.push({ t: +t.toFixed(4), S: +S.toFixed(6) });
      }
      a.km_points = dense; applied = true;
    }
    if (applied && flags) flags.push('smoothed:rp');
    return t2;
  }

  // ====================================================== 6. tiering + self-audit

  function classifyTier(trial) {
    const arms = trial.arms || [];
    if (!arms.length) return 'C';
    let tier = 'A';
    for (const a of arms) {
      const kmN = (a.km_points || []).length;
      // Tier A = KM curve at >=3 timepoints + a population N. NAR is OPTIONAL (AACT has ~0
      // structured number-at-risk); without it, reconstruction uses N + total events and censors
      // to the tail (IPDfromKM "no number-at-risk" mode). total_events optional but improves fidelity.
      const hasA = kmN >= 3 && a.N != null;
      const hasB = a.median && a.median.value != null && a.N != null &&
        (a.total_events != null || a.follow_up_max != null);
      let t = hasA ? 'A' : (hasB ? 'B' : 'C');
      // trial HR required for Tier B coupling
      if (t === 'B' && !(trial.hr && trial.hr.value != null)) t = 'C';
      tier = minTier(tier, t);
    }
    return tier;
  }
  function minTier(a, b) { const r = { A: 3, B: 2, C: 1 }; return r[a] <= r[b] ? a : b; }

  // Self-audit: compare reconstructed pseudo-IPD back to registry anchors.
  function selfAudit(trial, result) {
    const checks = {};
    const arms = trial.arms;
    const recByRole = {};
    result.arms.forEach(a => { recByRole[a.role] = a; });

    // C1 total-event match
    let c1ok = true, c1detail = [];
    for (const a of arms) {
      const rec = result.arms.find(x => x.arm_id === a.arm_id);
      if (!rec || a.total_events == null) continue;
      const re = rec.ipd.filter(r => r.status === 1).length;
      const tol = result.tier === 'A' ? 0 : Math.max(1, Math.round(0.01 * a.total_events));
      const ok = Math.abs(re - a.total_events) <= tol;
      c1ok = c1ok && ok; c1detail.push({ arm: a.arm_id, recon: re, reg: a.total_events });
    }
    checks.C1_total_events = { pass: c1ok, detail: c1detail };

    // C2 anchor survival fidelity (Tier A only)
    let c2ok = true, c2max = 0;
    if (result.tier === 'A') {
      for (const a of arms) {
        const rec = result.arms.find(x => x.arm_id === a.arm_id);
        if (!rec) continue;
        const km = kmFromIPD(rec.ipd);
        for (const p of (a.km_points || [])) {
          const diff = Math.abs(evalKM(km, p.t) - p.S);
          if (diff > c2max) c2max = diff;
        }
      }
      c2ok = c2max <= 1e-3 + 1e-9;
    }
    checks.C2_anchor_fidelity = { pass: c2ok, maxDiff: c2max, applies: result.tier === 'A' };

    // C3 median within 5%
    let c3ok = true, c3detail = [];
    for (const a of arms) {
      const rec = result.arms.find(x => x.arm_id === a.arm_id);
      if (!rec || !a.median || a.median.value == null) continue;
      const rm = medianFromKM(kmFromIPD(rec.ipd), { interpolate: true });
      if (rm == null) { c3ok = false; c3detail.push({ arm: a.arm_id, recon: null, reg: a.median.value }); continue; }
      const ok = Math.abs(rm - a.median.value) / a.median.value <= 0.05;
      c3ok = c3ok && ok; c3detail.push({ arm: a.arm_id, recon: rm, reg: a.median.value });
    }
    checks.C3_median = { pass: c3ok, detail: c3detail };

    // C4 reconstructed HR vs registry HR (within 10% on HR scale AND inside CI)
    let c4 = { pass: true, applies: false };
    if (trial.hr && trial.hr.value != null && result.expIdx != null) {
      const ei = result.arms[result.expIdx], ci = result.arms[result.ctlIdx];
      if (ei && ci) {
        const rows = ei.ipd.map(r => ({ time: r.time, status: r.status, x: 1 }))
          .concat(ci.ipd.map(r => ({ time: r.time, status: r.status, x: 0 })));
        const cox = coxLogHR(rows);
        const within = Math.abs(Math.log(cox.hr) - Math.log(trial.hr.value)) <= Math.log(1.10);
        const inCI = (trial.hr.ci_low == null || trial.hr.ci_high == null) ? true :
          (cox.hr >= trial.hr.ci_low - 1e-9 && cox.hr <= trial.hr.ci_high + 1e-9);
        c4 = { pass: within && inCI, applies: true, recon_hr: cox.hr, reg_hr: trial.hr.value, within, inCI, separated: cox.separated };
      }
    }
    checks.C4_hr = c4;

    // C5 monotonicity (hard)
    let c5ok = true;
    for (const rec of result.arms) {
      const km = kmFromIPD(rec.ipd); let prev = 1;
      for (const s of km) { if (s.S > prev + 1e-9) { c5ok = false; break; } prev = s.S; }
    }
    checks.C5_monotonic = { pass: c5ok, hard: true };

    // C6 NAR consistency within +/-1 (Tier A)
    let c6ok = true;
    const anyNar = arms.some(a => (a.nar_points || []).length > 0);
    if (result.tier === 'A' && anyNar) {
      for (const a of arms) {
        const rec = result.arms.find(x => x.arm_id === a.arm_id);
        if (!rec) continue;
        const km = kmFromIPD(rec.ipd);
        for (const np of (a.nar_points || [])) {
          // n at risk just before time np.t
          let nr = rec.ipd.length, consumed = 0;
          for (const s of km) { if (s.t < np.t - 1e-9) consumed += s.d + s.c; else break; }
          nr = rec.ipd.length - consumed;
          if (Math.abs(nr - np.n) > 1) { c6ok = false; }
        }
      }
    }
    checks.C6_nar = { pass: c6ok, applies: result.tier === 'A' && anyNar };

    // C7 population conservation (hard)
    let c7ok = true;
    for (const a of arms) {
      const rec = result.arms.find(x => x.arm_id === a.arm_id);
      if (!rec || a.N == null) continue;
      if (rec.ipd.length !== a.N) c7ok = false;
    }
    checks.C7_conservation = { pass: c7ok, hard: true };

    // C8 no event after follow-up cutoff
    let c8ok = true;
    for (const a of arms) {
      const rec = result.arms.find(x => x.arm_id === a.arm_id);
      if (!rec || a.follow_up_max == null) continue;
      if (rec.ipd.some(r => r.status === 1 && r.time > a.follow_up_max + 1e-6)) c8ok = false;
    }
    checks.C8_followup = { pass: c8ok };

    // C9 HR direction integrity (hard): the reconstructed HR direction must not CONTRADICT the
    // registry's favored arm. Only fails on a clear contradiction (both registry and reconstructed
    // HR confidently off 1.0) so near-null/ambiguous effects don't trip it. The HR is never inverted.
    let c9ok = true, c9detail = null;
    if (trial.hr && trial.hr.favors_arm_id != null) {
      const fav = arms.find(a => a.arm_id === trial.hr.favors_arm_id);
      if (!fav) { c9ok = false; c9detail = 'favors_arm_id does not resolve to an arm'; }
      else if (checks.C4_hr.applies && checks.C4_hr.recon_hr != null && result.expIdx != null) {
        const regDir = Math.log(trial.hr.value);              // <0 ⇒ favours experimental
        const recDir = Math.log(checks.C4_hr.recon_hr);       // exp-vs-ctl
        const favExp = trial.hr.favors_arm_id === arms[result.expIdx].arm_id;
        const confident = Math.abs(regDir) > Math.log(1.10) && Math.abs(recDir) > Math.log(1.10);
        if (confident && (recDir < 0) !== favExp) { c9ok = false; c9detail = 'reconstructed HR direction contradicts the registry favored arm'; }
      }
    }
    checks.C9_direction = { pass: c9ok, hard: true, detail: c9detail };

    const hardFail = !checks.C5_monotonic.pass || !checks.C7_conservation.pass || !checks.C9_direction.pass;
    let badge = 'none';
    if (!hardFail && result.tier !== 'C') {
      const soft = [checks.C1_total_events.pass, checks.C2_anchor_fidelity.pass || !checks.C2_anchor_fidelity.applies,
      checks.C3_median.pass, (checks.C4_hr.pass || !checks.C4_hr.applies),
      checks.C6_nar.pass || !checks.C6_nar.applies, checks.C8_followup.pass];
      const allSoft = soft.every(Boolean);
      if (result.tier === 'A' && allSoft) badge = 'gold';
      else if (result.tier === 'A') badge = 'silver';
      else if (result.tier === 'B' && checks.C1_total_events.pass && checks.C3_median.pass && checks.C4_hr.pass) badge = 'silver';
      else if (result.tier === 'B' && checks.C3_median.pass) badge = 'bronze';
    }
    return { checks, badge, hardFail };
  }

  // ====================================================== 7. top-level reconstruct

  function reconstruct(trial, opts) {
    opts = opts || {};
    // opt-in: ignore registry total_events (pure curve-only) — used to compare against the
    // censoring-informed reconstruction for the agreement gate.
    if (opts.ignoreTotalEvents) {
      trial = JSON.parse(JSON.stringify(trial));
      (trial.arms || []).forEach(a => { a.total_events = null; });
    }
    const flags = [];
    // optional Royston–Parmar smoothing of coarse Tier-A curves before reconstruction
    if (opts.smooth === 'rp') trial = densifyWithRP(trial, flags, opts.extrapolateTo);
    const tier = classifyTier(trial);

    if (tier === 'C') {
      return {
        nct_id: trial.nct_id, tier: 'C', ipd: null, arms: null,
        verdict: 'insufficient_registry_data',
        available: trial.hr && trial.hr.value != null ? ['hr'] : [],
        flags, audit: { badge: 'none', checks: {} }, exportable: false
      };
    }

    // HR direction guard — resolve reference, NEVER invert (only swap labels)
    if (trial.hr && trial.hr.value != null && trial.hr.favors_arm_id == null) {
      flags.push('hr_reference_ambiguous');
    }

    let result;
    if (tier === 'A') {
      // Best-of ensemble: run Guyot (constant-censoring) and anchor-exact (censoring-informed),
      // select the method with the lower total 1-Wasserstein to the registry anchors per trial.
      // When the registry posts a total-event count, the Titman QP is the validated-best censoring-
      // informed reconstruction — use it directly. The anchor-Wasserstein best-of CANNOT select it,
      // because censoring is invisible to the anchors (it does not change the KM at the posted points),
      // so a method that fits anchors equally well but mis-places censoring would be chosen instead.
      // Without an event count, fall back to the curve-only best-of (Guyot vs anchor-exact).
      const hasTable = trial.arms.some(a => (a.nar_points || []).length);
      const hasEvents = trial.arms.length > 0 && trial.arms.every(a => a.total_events != null &&
        (a.total_events > 0 || (a.total_events === 0 && hasTable)));
      const METHODS = (opts.method === 'guyot') ? { guyot: reconstructArmGuyot }
        : (opts.method === 'anchor-exact') ? { 'anchor-exact': reconstructArmAnchorExact }
          : (opts.method === 'qp') ? { qp: reconstructArmQP }
            : (hasEvents) ? { qp: reconstructArmQP }
              : { guyot: reconstructArmGuyot, 'anchor-exact': reconstructArmAnchorExact };
      let best = null;
      for (const name in METHODS) {
        const f2 = [], arms = []; let w = 0;
        for (const a of trial.arms) {
          const r = METHODS[name](a, f2);
          const out = { arm_id: a.arm_id, label: a.label, role: a.role, ipd: r.ipd };
          if (r.constraints) out.constraints = r.constraints;
          arms.push(out);
          w += armAnchorWasserstein(a, r.ipd);
        }
        if (!best || w < best.w) best = { name, arms, w, f2 };
      }
      flags.push('method:' + best.name);
      flags.push('wasserstein_to_anchors:' + best.w.toFixed(4));
      best.f2.forEach(x => flags.push(x));
      const ei = trial.arms.findIndex(a => a.role === 'experimental');
      const ci = trial.arms.findIndex(a => a.role === 'comparator');
      result = { tier, arms: best.arms, method: best.name, wasserstein: best.w,
        expIdx: ei >= 0 ? ei : null, ctlIdx: ci >= 0 ? ci : null, envelope: null };
    } else {
      const b = reconstructTierB(trial, flags, opts);
      result = { tier, arms: b.arms, expIdx: b.expIdx, ctlIdx: b.ctlIdx, envelope: b.envelope };
    }

    if (opts.calibrateHR && tier === 'A') {
      if (result.arms.some(a => a.constraints)) flags.push('hr_calibration_skipped:qp_nar_constraints');
      else calibrateHR(trial, result, flags);
    }

    const audit = selfAudit(trial, result);
    return {
      nct_id: trial.nct_id, tier, arms: result.arms, envelope: result.envelope,
      method: result.method || null, wasserstein_to_anchors: result.wasserstein != null ? result.wasserstein : null,
      calibrated: result.calibrated || null,
      flags, audit, exportable: audit.badge !== 'none'
    };
  }

  // ============================================ 7b. Competing risks (Aalen–Johansen)
  //
  // When the endpoint is cause-specific (e.g. time-to-progression with death as a COMPETING event),
  // treating 1-KM as the cumulative incidence is biased: censoring a competing event assumes the
  // patient could still have the event of interest, which they cannot. The Aalen–Johansen estimator
  // gives the correct cause-specific CIF. ipd rows carry cause ∈ {0 censor, 1 event-of-interest,
  // 2 competing}. Invariant: CIF1(t)+CIF2(t)+S(t) = 1 at every step.
  function cifAalenJohansen(ipd) {
    const rows = ipd.slice().sort((a, b) => a.time - b.time);
    const times = [...new Set(rows.map(r => r.time))].sort((a, b) => a - b);
    let n = rows.length, S = 1, cif1 = 0, cif2 = 0;
    const out = [];
    for (const t of times) {
      // As in KM, exact ties form disjoint groups; every row exits once.
      const at = rows.filter(r => r.time === t);
      const d1 = at.filter(r => r.cause === 1).length;
      const d2 = at.filter(r => r.cause === 2).length;
      const c = at.filter(r => !(r.cause > 0)).length;
      if (n > 0) { cif1 += S * (d1 / n); cif2 += S * (d2 / n); S *= (1 - (d1 + d2) / n); }
      out.push({ t, cif1, cif2, S });
      n -= (d1 + d2 + c);
    }
    return out;
  }
  // Naive cause-1 cumulative incidence = 1 - KM treating the competing event as censoring (biased high).
  function cifNaive1(ipd) {
    const km = kmFromIPD(ipd.map(r => ({ time: r.time, status: r.cause === 1 ? 1 : 0 })));
    return km.map(s => ({ t: s.t, cif1: 1 - s.S }));
  }
  // Reconstruct cause-labeled pseudo-IPD: event-of-interest from the curve, then relabel
  // `competing_events` of the censored rows as the competing cause (cause 2), spread over time.
  function reconstructCompetingRisks(trial, opts) {
    opts = opts || {};
    const base = reconstruct(trial, opts);
    if (!base.arms) return base;
    base.arms.forEach((arm, idx) => {
      const spec = trial.arms[idx];
      const comp = spec.competing_events != null ? spec.competing_events : (opts.competing && opts.competing[arm.arm_id]);
      const ipd = arm.ipd.map(r => ({ time: r.time, cause: r.status === 1 ? 1 : 0 }));
      if (comp && comp > 0) {
        const censIdx = ipd.map((r, i) => r.cause === 0 ? i : -1).filter(i => i >= 0).sort((a, b) => ipd[a].time - ipd[b].time);
        const k = Math.min(comp, censIdx.length);
        for (let j = 0; j < k; j++) ipd[censIdx[Math.floor(j * censIdx.length / k)]].cause = 2; // spread across time
      }
      arm.ipd_cr = ipd;
      arm.cif = cifAalenJohansen(ipd);
    });
    base.competing_risks = true;
    return base;
  }

  // ============================================ 7c. Multi-constraint joint reconstruction
  //
  // "Use all the registry data at once": reconstruct pseudo-IPD consistent with the curve AND the
  // total-event count (censoring-informed, carried on trial.arms[].total_events) AND the registry HR
  // (calibration) simultaneously, and report which constraints are jointly satisfied. (The
  // maximum-entropy stance over what the registry leaves open is the ensemble in §8.)
  function reconstructJoint(trial, opts) {
    opts = opts || {};
    const r = reconstruct(trial, Object.assign({ calibrateHR: !!(trial.hr && trial.hr.value != null) }, opts));
    const sat = {};
    if (r.arms) {
      let mx = 0;
      for (const a of trial.arms) {
        const rec = r.arms.find(x => x.arm_id === a.arm_id);
        if (!rec || !(a.km_points || []).length) continue;
        const km = kmFromIPD(rec.ipd);
        for (const p of a.km_points) mx = Math.max(mx, Math.abs(evalKM(km, p.t) - p.S));
      }
      sat.curve_anchor_sup_err = +mx.toFixed(4);
      sat.events = trial.arms.map(a => {
        const rec = r.arms.find(x => x.arm_id === a.arm_id);
        return { arm: a.arm_id, registry: a.total_events != null ? a.total_events : null,
          recon: rec ? rec.ipd.filter(x => x.status === 1).length : null };
      });
      if (r.calibrated) sat.hr = { target: r.calibrated.target_hr, achieved: r.calibrated.achieved_hr };
    }
    r.joint_constraints = sat;
    return r;
  }

  // ============================================ 7d. Fractional-polynomial time-varying HR (non-PH)
  //
  // A single Cox HR is misleading under non-proportional hazards. On the reconstructed two-arm
  // pseudo-IPD we estimate a PIECEWISE rate-ratio HR(t) (piecewise-exponential), then fit a
  // first-order fractional polynomial logHR(t)=β0+β1·t^p (Royston/Jansen style) and test PH
  // (β1≈0). Pool across trials with inverse-variance weights for a time-varying network/meta effect.
  function piecewiseHR(expIpd, ctlIpd, breaks) {
    if (!breaks) {
      const ev = expIpd.concat(ctlIpd).filter(r => r.status === 1).map(r => r.time).sort((a, b) => a - b);
      if (ev.length < 6) breaks = [ev[Math.floor(ev.length / 2)] || 1];
      else breaks = [ev[Math.floor(ev.length / 3)], ev[Math.floor(2 * ev.length / 3)]];
    }
    const bounds = [0].concat(breaks, [Infinity]);
    const out = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const lo = bounds[i], hi = bounds[i + 1];
      const tally = (ipd) => {
        let d = 0, pt = 0;
        for (const r of ipd) {
          if (r.time > lo) { pt += Math.min(r.time, hi) - lo; if (r.status === 1 && r.time <= hi) d++; }
        }
        return { d, pt };
      };
      const e = tally(expIpd), c = tally(ctlIpd);
      if (e.pt <= 0 || c.pt <= 0) continue;
      const rateE = (e.d + 0.5) / e.pt, rateC = (c.d + 0.5) / c.pt; // Anscombe-style continuity
      const logHR = Math.log(rateE / rateC);
      const se = Math.sqrt(1 / (e.d + 0.5) + 1 / (c.d + 0.5));
      out.push({ t_mid: isFinite(hi) ? (lo + hi) / 2 : lo, lo, hi: isFinite(hi) ? hi : null, logHR, hr: Math.exp(logHR), se, d_exp: e.d, d_ctl: c.d });
    }
    return out;
  }
  function fractionalPolyHR(pieces) {
    // weighted FP1 fit logHR = b0 + b1 * t^p over piece midpoints; choose best p; PH test on b1.
    const pts = pieces.filter(p => isFinite(p.logHR) && p.se > 0);
    if (pts.length < 2) return null;
    const powers = [-2, -1, -0.5, 0, 0.5, 1, 2];
    let best = null;
    for (const p of powers) {
      const fx = (t) => p === 0 ? Math.log(t || 1e-6) : Math.pow(t || 1e-6, p);
      let Sw = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0;
      for (const pt of pts) { const w = 1 / (pt.se * pt.se), x = fx(pt.t_mid), y = pt.logHR; Sw += w; Sx += w * x; Sy += w * y; Sxx += w * x * x; Sxy += w * x * y; }
      const det = Sw * Sxx - Sx * Sx; if (Math.abs(det) < 1e-12) continue;
      const b1 = (Sw * Sxy - Sx * Sy) / det, b0 = (Sy - b1 * Sx) / Sw;
      let rss = 0; for (const pt of pts) { const r = pt.logHR - (b0 + b1 * fx(pt.t_mid)); rss += r * r / (pt.se * pt.se); }
      const seB1 = Math.sqrt(Sw / det);
      if (!best || rss < best.rss) best = { power: p, b0, b1, rss, z_b1: b1 / seB1 };
    }
    if (best) best.nonproportional = Math.abs(best.z_b1) > 1.96; // β1 significantly ≠ 0 ⇒ NPH
    return best;
  }
  function poolTimeVaryingHR(perTrialPieces) {
    // inverse-variance pool of logHR within matched time windows across trials
    const byWin = {};
    perTrialPieces.forEach(pieces => pieces.forEach((p, i) => { (byWin[i] = byWin[i] || []).push(p); }));
    return Object.keys(byWin).map(i => {
      const ps = byWin[i];
      let Sw = 0, Swy = 0; ps.forEach(p => { const w = 1 / (p.se * p.se); Sw += w; Swy += w * p.logHR; });
      const lhr = Swy / Sw, se = Math.sqrt(1 / Sw);
      return { window: +i, k: ps.length, hr: +Math.exp(lhr).toFixed(3), ci: [+Math.exp(lhr - 1.96 * se).toFixed(3), +Math.exp(lhr + 1.96 * se).toFixed(3)] };
    });
  }

  // ============================================ 8. Multiple-imputation uncertainty (Tier A)
  //
  // Registry constraints do NOT uniquely determine the IPD: the censoring level/timing and the
  // reconstruction method are under-identified. We sample those free degrees of freedom (a
  // maximum-entropy / multiple-imputation stance — least-committal over what the registry doesn't
  // pin down) to produce an ensemble of plausible pseudo-IPD datasets, then report point estimates
  // with CREDIBLE INTERVALS (percentile of the imputation distribution). This turns single-number
  // outputs into honest uncertainty — the gap the validation exposed. Seeded => reproducible.
  function clamp01(x) { return Math.min(1, Math.max(0, x)); }
  function reconstructEnsemble(trial, opts) {
    opts = opts || {};
    const M = opts.M || 200;
    const tier = classifyTier(trial);
    if (tier !== 'A') {
      const r = reconstruct(trial, opts);
      return { tier, point: r, ensemble: null, note: 'ensemble uncertainty is implemented for Tier A' };
    }
    const seed0 = (hashStr(trial.nct_id || '') ^ 0x1234abcd) >>> 0;
    const med = {}, rmstA = {}, lhr = [];
    trial.arms.forEach(a => { med[a.arm_id] = []; rmstA[a.arm_id] = []; });
    const tau = Math.min.apply(null, trial.arms.filter(a => (a.km_points || []).length)
      .map(a => a.km_points[a.km_points.length - 1].t)) || 1;
    // Resolve arm indices with the same fallback the rest of the codebase uses (gallery/export):
    // when the harvester could not role-label the arms (e.g. two active treatments), default to
    // experimental = arms[1], comparator = arms[0] so the HR credible interval is still produced.
    let ei = trial.arms.findIndex(a => a.role === 'experimental');
    let ci = trial.arms.findIndex(a => a.role === 'comparator');
    if (trial.arms.length === 2) {
      if (ei < 0 && ci < 0) { ei = 1; ci = 0; }
      else if (ei < 0) ei = (ci === 0 ? 1 : 0);
      else if (ci < 0) ci = (ei === 0 ? 1 : 0);
    }
    // The dominant under-identified DOF is the CENSORING LEVEL. Anchor it to the curve-only event
    // count E0 (≈ no intermediate censoring, the maximum plausible events) and the registry-reported
    // total_events when present; impute total_events across [floor, E0] so the ensemble spans the
    // genuine curve-only↔heavily-censored range (this is what calibrates the HR interval).
    const e0 = {};
    { const cr = reconstruct(trial, { ignoreTotalEvents: true });
      if (cr.arms) cr.arms.forEach(a => { e0[a.arm_id] = a.ipd.filter(x => x.status === 1).length; }); }
    for (let m = 0; m < M; m++) {
      const rng = mulberry32((seed0 + Math.imul(m + 1, 2654435761)) >>> 0);
      const t2 = JSON.parse(JSON.stringify(trial));
      for (const a of t2.arms) {
        // (i) registry rounding on the KM anchors (~±0.005); PAVA inside reconstruct re-monotonises
        a.km_points = a.km_points.map(p => ({ t: p.t, S: clamp01(p.S + (rng() - 0.5) * 0.01) }));
        // (ii) censoring-level uncertainty — the dominant HR driver. Sample events across the full
        // plausible band [0.55*E0, E0]; if the registry reports a count, widen a band around it too.
        const E0 = e0[a.arm_id];
        if (E0 != null && E0 > 0) {
          const reg = a.total_events;
          let e;
          if (opts.pinEvents && reg != null) {
            // event count TRUSTED: the censoring split is pinned, leaving only a small residual
            // (event timing within intervals). A tight ±5% band — the reconstruction variance a
            // posted total-event count actually leaves, much smaller than the curve-only band.
            e = Math.max(0, Math.round(reg * (1 + (rng() - 0.5) * 0.10)));
          } else {
            // censoring-level uncertainty unbounded by a count: sample the full plausible band.
            const lo = Math.round(0.55 * E0), hiB = E0;
            e = Math.round(lo + rng() * (hiB - lo));
            if (reg != null) { // mixture: half hug the registry count (±30%), half span the band
              e = rng() < 0.5 ? Math.max(0, Math.round(reg * (1 + (rng() - 0.5) * 0.30))) : e;
            }
          }
          a.total_events = Math.min(a.N != null ? a.N : e, Math.max(1, e));
        }
      }
      // (iii) model uncertainty: Guyot vs anchor-exact
      const method = rng() < 0.5 ? 'guyot' : 'anchor-exact';
      let r; try { r = reconstruct(t2, { method }); } catch { continue; }
      if (!r.arms) continue;
      for (const a of r.arms) {
        const km = kmFromIPD(a.ipd);
        const mm = medianFromKM(km, { interpolate: true });
        if (mm != null) med[a.arm_id].push(mm);
        rmstA[a.arm_id].push(rmst(km, tau));
      }
      if (ei >= 0 && ci >= 0) {
        const e = r.arms[ei], c = r.arms[ci];
        lhr.push(coxLogHR(e.ipd.map(x => ({ time: x.time, status: x.status, x: 1 }))
          .concat(c.ipd.map(x => ({ time: x.time, status: x.status, x: 0 })))).beta);
      }
    }
    const q = (arr, p) => { if (!arr.length) return null; const s = arr.slice().sort((a, b) => a - b); return quantileSorted(s, p); };
    const ciOf = (arr) => arr.length ? { est: +q(arr, 0.5).toFixed(4), lo: +q(arr, 0.025).toFixed(4), hi: +q(arr, 0.975).toFixed(4), n: arr.length } : null;
    const point = reconstruct(trial, opts);  // central estimate (no jitter)
    const medianCI = {}; const rmstCI = {};
    trial.arms.forEach(a => { medianCI[a.arm_id] = ciOf(med[a.arm_id]); rmstCI[a.arm_id] = ciOf(rmstA[a.arm_id]); });
    const hrCI = lhr.length ? { est: +Math.exp(q(lhr, 0.5)).toFixed(4), lo: +Math.exp(q(lhr, 0.025)).toFixed(4), hi: +Math.exp(q(lhr, 0.975)).toFixed(4), n: lhr.length } : null;
    return { tier, M, point, ensemble: { hr: hrCI, median: medianCI, rmst: rmstCI, tau: +tau.toFixed(2) } };
  }

  return {
    reconstruct, reconstructEnsemble, reconstructCompetingRisks, reconstructJoint,
    piecewiseHR, fractionalPolyHR, poolTimeVaryingHR, classifyTier,
    // expose internals for tests
    _: {
      pavaDecreasing, mulberry32, hashStr, quantileSorted,
      kmFromIPD, medianFromKM, rmst, evalKM, wasserstein1,
      coxLogHR, guyotCore, normalizeAndExpand,
      reconstructArmGuyot, reconstructArmAnchorExact, reconstructArmQP, armAnchorWasserstein, anchorStepFn,
      reconstructTierB, selfAudit, parametricArm, solveCutoffExp,
      fitRoystonParmar, rcsBasis, densifyWithRP, cifAalenJohansen, cifNaive1
    }
  };
}));
