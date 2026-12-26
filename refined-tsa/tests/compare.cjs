// refined-tsa/tests/compare.cjs -- the pre-registered comparison of the page engine with RTSA 0.2.2, metafor and the
// independent exact reference (VALIDATION_PROTOCOL.md). runComparison(engine, oracle) returns every check with its
// class; summarise(checks) gives the counts. Used by validation.test.cjs, the beats-R tests and planted-defects.test.cjs.
"use strict";

const TOL = {
  rel: 1e-9, root: 2e-4, rootExact: 1e-6, eff: 2e-5, effExact: 1e-6, fut: 1e-3, futExact: 1e-5,
  bind: 1e-3, bindExact: 1e-5, pi: 1e-8, mvt: 1e-8, ciFactor: 2e-5,
};
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const relOk = (a, b, tol) => isNum(a) && isNum(b) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const absOk = (a, b, tol) => isNum(a) && isNum(b) && Math.abs(a - b) <= tol;
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
// RTSA marks "no boundary" with 20 / -20 / NA; the page uses null / Infinity.
const rtsaBound = (x) => (x == null || !isNum(x) || Math.abs(x) >= 20 ? null : x);
const appBound = (x) => (x == null || !isNum(x) ? null : x);

// Messages of the stop() calls in RTSA 0.2.2's R source (amendment A3): an error starting with one of these is an RTSA
// refusal; any other error is an RTSA internal error.
const RTSA_STOPS = ["`alpha` must", "`beta` must", "`cont_vartype` must", "`data` must have", "`es_alpha` must", "`es_beta` must",
  "`futility` must", "`outcome` must", "`re_method` must", "`side` must", "`tau_ci_method` must", "`weights` must",
  "A data.frame containing", "A metaanalysis object is required", "Argument fixed is set to FALSE", "For binary outcome",
  "For continuous outcomes", "For outcome risk ratio", "For outcomes such as risk ratios", "It is not possible to compute the design with futility",
  "Missing data in data.frame", "No futility boundaries were found", "No value for heterogeneity", "Non-binding futility boundaries could not be computed",
  "Not enough information in data", "Outcome metric (outcome) must", "Provide `data`", "Provide expected `timing`", "Root is needed",
  "The required information size is reached already", "There is less than 1% information", "Timings must be such", "Set spending function for beta spending"];
const isRtsaStop = (msg) => RTSA_STOPS.some((p) => String(msg).startsWith(p));

function runComparison(T, O, notCompared) {
  notCompared = notCompared || [];
  const checks = [];
  const only = process.env.COMPARE_ONLY ? new RegExp(process.env.COMPARE_ONLY) : null;   // debugging filter on check ids
  const add = (c) => { if (only && !only.test(c.id)) return c; c.pass = !!c.pass; checks.push(c); return c; };

  // ------------------------------------------------------------ corpus (RTSA() analyses)
  for (const name of Object.keys(O.corpus)) {
    const ds = O.corpus[name];
    const rows = ds.rows.map((r) => ({ study: r.study, eI: r.eI, nI: r.nI, eC: r.eC, nC: r.nC, order: r.order }));
    for (const cid of Object.keys(O.configs)) {
      const cf = O.configs[cid], rt = ds.runs[cid], id = name + "/" + cid;
      if (only && !only.test(id)) continue;
      const sclass = cf.futility === "binding" ? "S2" : null;
      const opts = { outcome: "RR", mc: cf.mc, alpha: cf.alpha, beta: cf.beta, side: cf.side, futility: cf.futility,
        fixed: cf.fixed, randomAdj: cf.random_adj, re: cf.re_method, esAlpha: cf.es_alpha, esBeta: cf.es_beta || "esOF",
        convention: "per-side", profile: "rtsa" };
      let res = null, err = null;
      try { res = T.analyse(rows, opts); } catch (e) { err = e; }
      if (rt.error) {
        if (!isRtsaStop(rt.error)) { notCompared.push({ id, reason: (/^TIMEOUT/.test(rt.error) ? "RTSA timeout: " : "RTSA internal error: ") + rt.error }); continue; }
        add({ kind: "refusal", id, what: "RTSA refusal: " + rt.error, pass: !!err && !!err.refusal, app: err ? err.message : "returned a result" });
        continue;
      }
      if (!res) { add({ kind: "corpus", id, what: "analysis ran", pass: false, app: err && err.message, cls: "app" }); continue; }
      const C = (what, a, b, ok, extra) => add(Object.assign({ kind: "corpus", id, what, app: a, ref: b, pass: ok }, extra || {}));
      // information sizes
      const risRef = rt.HARIS != null ? rt.HARIS : rt.RIS;
      C("RIS used", res.RIS, risRef, res.RIS === risRef);
      C("NF_full", res.ris.NF_full, rt.NF_full, res.ris.NF_full === rt.NF_full);
      if (rt.NR_D2_full != null) C("NR_D2_full", res.ris.NR_D2_full, rt.NR_D2_full, res.ris.NR_D2_full === rt.NR_D2_full);
      if (rt.NR_I2_full != null) C("NR_I2_full", res.ris.NR_I2_full, rt.NR_I2_full, res.ris.NR_I2_full === rt.NR_I2_full);
      if (rt.NR_tau_full != null) {
        const mt = res.ris.minTrial || {};
        const near = isNum(mt.root) && Math.abs(mt.root - Math.round(mt.root)) < 1e-3;
        C("NR_tau_full", res.ris.NR_tau_full, rt.NR_tau_full, res.ris.NR_tau_full === rt.NR_tau_full, near ? { rule: "R2", exactRoot: mt.root } : null);
      }
      C("root", res.root, rt.root, absOk(res.root, rt.root, TOL.root), sclass ? { scls: "S1" } : null);
      C("tau2", res.meta.tau2, rt.tau2, relOk(res.meta.tau2, rt.tau2, TOL.rel));
      C("I2", res.meta.I2, rt.I2, relOk(res.meta.I2, rt.I2, TOL.rel));
      C("D2", res.meta.D2rtsa, rt.D2, relOk(res.meta.D2rtsa, rt.D2, TOL.rel));
      // per-look meta-analysis rows (RTSA results_df rows with a z value, in data order)
      const df = rt.df, nrow = arr(df.z_fixed).length;
      const dataRows = [];
      for (let r = 0; r < nrow; r++) if (df.z_fixed[r] != null) dataRows.push(r);
      C("number of looks", res.looks.length, dataRows.length, res.looks.length === dataRows.length);
      dataRows.forEach((r, j) => {
        const L = res.looks[j]; if (!L) return;
        C("look " + (j + 1) + " z_fixed", L.zFixed, df.z_fixed[r], relOk(L.zFixed, df.z_fixed[r], TOL.rel));
        C("look " + (j + 1) + " z_random", L.zRandom, df.z_random[r], relOk(L.zRandom, df.z_random[r], TOL.rel));
        C("look " + (j + 1) + " log est fixed", L.estFixed, Math.log(df.outcome_fixed[r]), relOk(L.estFixed, Math.log(df.outcome_fixed[r]), TOL.rel));
        C("look " + (j + 1) + " log est random", L.estRandom, Math.log(df.outcome_random[r]), relOk(L.estRandom, Math.log(df.outcome_random[r]), TOL.rel));
        C("look " + (j + 1) + " naive CI fixed", L.naiveFixed, [df.naiveCIfixed_lower[r], df.naiveCIfixed_upper[r]],
          relOk(L.naiveFixed[0], Math.log(df.naiveCIfixed_lower[r]), TOL.rel) && relOk(L.naiveFixed[1], Math.log(df.naiveCIfixed_upper[r]), TOL.rel));
      });
      // boundaries, matched by information fraction (RTSA sma_timing = n / RIS)
      const bRows = [];
      for (let r = 0; r < nrow; r++) if (df.upper[r] != null) bRows.push(r);
      C("number of boundary looks", res.bounds.length, bRows.length, res.bounds.length === bRows.length);
      // Amendment A5: the page's boundaries recomputed at RTSA's information fractions (RTSA's root), so the check
      // against the exact reference (computed at those fractions) is not confounded by the root difference.
      const exAt = rt.exact_upper ? T.analysisBounds({ u: arr(rt.bounds.inf_frac), R: rt.root, alpha: cf.alpha, beta: cf.beta, side: cf.side,
        futility: "none", esAlpha: cf.es_alpha, convention: "per-side" }).upper : null;
      const boundPass = [];
      bRows.forEach((r, j) => {
        const bd = res.bounds[j]; if (!bd) return;
        // the appended final look sits at the design root R (amendment A5): root tolerance there
        const tOk = bd.final ? absOk(bd.u, df.sma_timing[r], TOL.root) : relOk(bd.u, df.sma_timing[r], TOL.rel);
        C("bound " + (j + 1) + " timing", bd.u, df.sma_timing[r], tOk, bd.final && sclass ? { scls: "S4" } : null);
        const ru = rtsaBound(df.upper[r]), au = appBound(bd.upper);
        const tiny = bd.alphaCumSide <= 1e-8 || res.bounds.slice(0, j).some((b) => b.alphaCumSide <= 1e-8);
        const exU = rt.exact_upper ? arr(rt.exact_upper)[j] : undefined;
        const exOk = exU === undefined || !exAt ? undefined : absOk(appBound(exAt[j]), exU, TOL.effExact);
        const upC = C("bound " + (j + 1) + " upper", au, ru, (ru === null && au === null) || absOk(au, ru, cf.futility === "binding" ? TOL.bind : TOL.eff),
          Object.assign(sclass ? { scls: "S2" } : {}, tiny ? { rule: "R1", exactOk: exOk } : {}));
        boundPass[j] = upC.pass;
        if (exU !== undefined && exAt) C("bound " + (j + 1) + " upper vs exact (at RTSA fractions)", exAt[j], exU, exOk);
        if (cf.futility !== "none") {
          const rf = rtsaBound(cf.side === 2 ? df.fut_upper[r] : df.fut_lower[r]), af = appBound(bd.futUpper);
          C("bound " + (j + 1) + " futility", af, rf, (rf === null && af === null) || absOk(af, rf, cf.futility === "binding" ? TOL.bind : TOL.fut), sclass ? { scls: "S2" } : null);
        }
      });
      // TSA-adjusted CIs (rows indexed by analysis time = data look)
      res.bounds.forEach((bd, j) => {
        if (bd.index === null) return;
        const r = bd.index, L = res.looks[r];
        const lo = df.TSAadjCIfixed_lower[r], hi = df.TSAadjCIfixed_upper[r];
        if (lo == null || hi == null || !L) return;
        const tol = TOL.ciFactor * L.seFixed + 1e-9;
        const ok = isNum(L.tsaFixed[0]) ? absOk(L.tsaFixed[0], Math.log(lo), tol) && absOk(L.tsaFixed[1], Math.log(hi), tol) : false;
        // amendment A6: R1 covers a CI only when the boundary at that look itself failed against RTSA
        const tinyB = res.bounds.slice(0, j + 1).some((b) => b.alphaCumSide <= 1e-8) && boundPass[j] === false;
        const exB = rt.exact_upper && exAt ? arr(rt.exact_upper)[j] : undefined;
        C("TSA-adjusted CI fixed, look " + (r + 1), L.tsaFixed, [lo, hi], ok, Object.assign(sclass ? { scls: "S4" } : {},
          tinyB ? { rule: "R1", exactOk: exB === undefined ? undefined : absOk(appBound(exAt[j]), exB, TOL.effExact) } : {}));
        const lr = df.TSAadjCIrandom_lower[r], hr = df.TSAadjCIrandom_upper[r];
        if (!res.fixed && lr != null && hr != null && L.tsaRandom) {
          const tolR = TOL.ciFactor * L.seRandom + 1e-9;
          C("TSA-adjusted CI random, look " + (r + 1), L.tsaRandom, [lr, hr],
            absOk(L.tsaRandom[0], Math.log(lr), tolR) && absOk(L.tsaRandom[1], Math.log(hr), tolR), Object.assign(sclass ? { scls: "S4" } : {},
            tinyB ? { rule: "R1", exactOk: exB === undefined ? undefined : absOk(appBound(exAt[j]), exB, TOL.effExact) } : {}));
        }
      });
      // decision
      const st = arr(rt.seq_inf.stop_time)[0], sd = arr(rt.seq_inf.stop_direction)[0];
      const crossed = sd === "ul" || sd === "ll" || sd === "fut";
      let refDec = "none";
      if (crossed) {
        const bIdx = res.bounds.filter((b) => b.index !== null);
        const look = bIdx[st - 1] ? bIdx[st - 1].index : -1;
        refDec = (sd === "fut" ? "futility" : sd === "ul" ? "efficacy-upper" : "efficacy-lower") + "@" + look;
      }
      const appDec = res.decision ? res.decision.decision + (res.decision.decision === "efficacy" ? (res.looks[res.decision.look].z > 0 ? "-upper" : "-lower") : "") + "@" + res.decision.look : "none";
      // amendment A6: a decision that differs only where a boundary covered by R1 differs is R1 as well
      const decLooks = [appDec, refDec].map((d) => (d === "none" ? Infinity : Number(d.split("@")[1])));
      const lastLook = Math.max(...decLooks.map((x) => (Number.isFinite(x) ? x : -1)));
      const r1Before = res.bounds.some((b, j) => b.index !== null && b.index <= lastLook && boundPass[j] === false && checks.some((c) => c.id === id && c.what === "bound " + (j + 1) + " upper" && c.rule === "R1" && c.exactOk === true));
      C("decision", appDec, refDec, appDec === refDec, Object.assign(sclass ? { scls: "S4" } : {}, r1Before ? { rule: "R1", exactOk: true } : {}));
    }
    // prediction intervals (metafor), rtsa profile (DL + HKSJ) and allmeta profile (REML)
    const rowsP = ds.rows.map((r) => ({ study: r.study, eI: r.eI, nI: r.nI, eC: r.eC, nC: r.nC, order: r.order }));
    const sorted = rowsP.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.study - b.study);
    const prep = T.metaPrepare(sorted, { outcome: "RR" });
    for (const p of ds.pi) {
      const sub = T.metaPrepare(prep.data.slice(0, p.k).map((d) => ({ eI: d.eI, nI: d.nI, eC: d.eC, nC: d.nC })), { outcome: "RR" });
      const id = name + "/PI k=" + p.k;
      if (p.dl_knha && !p.dl_knha.error) {
        const s = T.synthesize(sub, { re: "DL_HKSJ", profile: "rtsa" });
        add({ kind: "pi", id, what: "PI (DL, HKSJ, t k-1) vs metafor knha", app: s.pi && [s.pi.lo, s.pi.hi], ref: [p.dl_knha.pi_lb, p.dl_knha.pi_ub],
          pass: !!s.pi && absOk(s.pi.lo, p.dl_knha.pi_lb, TOL.pi) && absOk(s.pi.hi, p.dl_knha.pi_ub, TOL.pi) });
      }
      // Amendment A4: the REML reference is metafor refitted with threshold 1e-13 (oracle-pi.json) when present.
      const strict = O.piStrict && O.piStrict.corpus[name] ? O.piStrict.corpus[name].find((x) => x.k === p.k) : null;
      const remlRef = strict && !strict.error ? strict : (p.reml && !p.reml.error ? p.reml : null);
      if (remlRef) {
        const s = T.synthesize(sub, { re: "REML", profile: "allmeta" });
        add({ kind: "pi", id, what: "PI (REML, t k-1) vs metafor" + (strict ? " (strict)" : ""), app: s.pi && [s.pi.lo, s.pi.hi], ref: [remlRef.pi_lb, remlRef.pi_ub],
          pass: !!s.pi && absOk(s.pi.lo, remlRef.pi_lb, TOL.pi) && absOk(s.pi.hi, remlRef.pi_ub, TOL.pi) });
      }
    }
  }

  // ------------------------------------------------------------ design probes
  for (const pr of O.probes) {
    const p = pr.spec, id = pr.id, binding = p.futility === "binding";
    if (only && !only.test(id)) continue;
    let d = null, err = null;
    try {
      d = T.design({ timing: arr(p.timing), alpha: p.alpha, beta: p.beta, side: p.side, futility: p.futility,
        esAlpha: p.es_alpha, esBeta: p.es_beta || "esOF", convention: "per-side", profile: "rtsa" });
    } catch (e) { err = e; }
    if (pr.rtsa.error) {
      if (!isRtsaStop(pr.rtsa.error)) { notCompared.push({ id, reason: "RTSA internal error or timeout: " + pr.rtsa.error }); continue; }
      add({ kind: "probe", id, what: "RTSA refusal: " + pr.rtsa.error, pass: !!err, app: err ? err.message : "returned" }); continue;
    }
    if (!d) { add({ kind: "probe", id, what: "design ran", pass: false, app: err && err.message }); continue; }
    const P = (what, a, b, ok, extra) => add(Object.assign({ kind: "probe", id, what, app: a, ref: b, pass: ok }, extra || {}));
    const ex = pr.exact && !pr.exact.error ? pr.exact : null;
    const sc = binding && p.side === 2 ? { scls: "S1" } : null;
    P("root vs RTSA", d.root, pr.rtsa.root, absOk(d.root, pr.rtsa.root, binding ? TOL.bind : TOL.root), sc);
    if (ex) P("root vs exact", d.root, ex.root, absOk(d.root, ex.root, TOL.rootExact));
    const up = arr(pr.rtsa.upper);
    d.upper.forEach((b, k) => {
      const tiny = d.alphaCumSide.slice(0, k + 1).some((c) => c <= 1e-8);
      const ru = rtsaBound(up[k]), au = appBound(b);
      const exOk = ex ? absOk(au, arr(ex.upper)[k], binding ? TOL.bindExact : TOL.effExact) : null;
      P("upper " + (k + 1) + " vs RTSA", au, ru, (ru === null && au === null) || absOk(au, ru, binding ? TOL.bind : TOL.eff),
        Object.assign({}, sc || {}, tiny ? { rule: "R1", exactOk: exOk } : {}));
      if (ex) P("upper " + (k + 1) + " vs exact", au, arr(ex.upper)[k], exOk);
    });
    if (p.futility !== "none") {
      const fr = arr(p.side === 2 ? pr.rtsa.fut_upper : pr.rtsa.fut_lower);
      (d.futUpper || []).forEach((f, k) => {
        const rf = rtsaBound(fr[k]), af = appBound(f);
        P("futility " + (k + 1) + " vs RTSA", af, rf, (rf === null && af === null) || absOk(af, rf, binding ? TOL.bind : TOL.fut), sc);
        if (ex) {
          const ef = rtsaBound(arr(ex.fut)[k]);
          const efx = (p.side === 2 && ef !== null && ef < 0) ? null : ef;
          P("futility " + (k + 1) + " vs exact", af, efx, (efx === null && af === null) || absOk(af, efx, binding ? TOL.bindExact : TOL.futExact));
        }
      });
    }
    // reference self-check (no page): mvtnorm crossing probabilities at the exact reference's boundaries
    if (pr.mvtnorm) {
      arr(pr.mvtnorm.cross).forEach((c, k) => add({ kind: "selfcheck", id, what: "exact ref look " + (k + 1) + " vs mvtnorm", app: c, ref: arr(pr.mvtnorm.target)[k], pass: absOk(c, arr(pr.mvtnorm.target)[k], TOL.mvt) }));
    }
  }

  // ------------------------------------------------------------ analysis probes
  for (const ap of O.aprobes) {
    const p = ap.spec, id = ap.id;
    if (ap.error) { add({ kind: "probe", id, what: "RTSA error", pass: false, app: ap.error }); continue; }
    const ab = T.analysisBounds({ u: arr(ap.u), R: ap.root, alpha: p.alpha, beta: p.beta, side: p.side, futility: p.futility,
      esAlpha: p.es_alpha, esBeta: p.es_beta || "esOF", convention: "per-side" });
    ab.upper.forEach((b, k) => {
      add({ kind: "probe", id, what: "analysis upper " + (k + 1) + " vs RTSA", app: b, ref: arr(ap.upper)[k], pass: absOk(b, rtsaBound(arr(ap.upper)[k]), TOL.eff) });
      add({ kind: "probe", id, what: "analysis upper " + (k + 1) + " vs exact", app: b, ref: arr(ap.exact_upper)[k], pass: absOk(b, arr(ap.exact_upper)[k], TOL.effExact) });
    });
    if (p.futility !== "none") {
      const fr = arr(p.side === 2 ? ap.fut_upper : ap.fut_lower);
      ab.futUpper.forEach((f, k) => {
        const rf = rtsaBound(fr[k]), af = appBound(f);
        add({ kind: "probe", id, what: "analysis futility " + (k + 1) + " vs RTSA", app: af, ref: rf, pass: (rf === null && af === null) || absOk(af, rf, TOL.fut) });
      });
    }
  }

  // ------------------------------------------------------------ ris() probes
  for (const rp of O.ris) {
    const p = rp.spec, id = rp.id, side = p.side ?? 2, alpha = p.alpha ?? 0.05;
    if (rp.error) { add({ kind: "ris", id, what: "RTSA error", pass: false, app: rp.error }); continue; }
    const nf = T.risFixed({ outcome: p.outcome, mc: p.mc, pC: p.pC, alpha, beta: 0.1, side }).NF;
    add({ kind: "ris", id, what: "NF", app: nf, ref: rp.NF, pass: nf === rp.NF });
    if (p.D2 != null) { const v = Math.ceil(nf / (1 - p.D2)); add({ kind: "ris", id, what: "NR_D2", app: v, ref: rp.NR_D2, pass: v === rp.NR_D2 }); }
    if (p.I2 != null) { const v = Math.ceil(nf / (1 - p.I2)); add({ kind: "ris", id, what: "NR_I2", app: v, ref: rp.NR_I2, pass: v === rp.NR_I2 }); }
    if (p.tau2 != null) {
      const mt = T.minTrial({ outcome: p.outcome, mc: p.mc, pC: p.pC, tau2: p.tau2, alpha, beta: 0.1, side, profile: "rtsa" });
      const near = isNum(rp.exact_root) && Math.abs(rp.exact_root - Math.round(rp.exact_root)) < 1e-3;
      add({ kind: "ris", id, what: "minTrial", app: mt.minTrial, ref: rp.minTrial, pass: mt.minTrial === rp.minTrial, rule: near ? "R2" : undefined, exactRoot: rp.exact_root });
      const np = arr(rp.nPax);  // 3 x 4 column-major: trials, per trial, total
      for (let c = 0; c < 4; c++) {
        const refPer = np[c * 3 + 1], refTot = np[c * 3 + 2];
        const ap = mt.perTrial ? mt.perTrial[c] : undefined, at = mt.total ? mt.total[c] : undefined;
        const same = (a, b) => (b == null ? (a == null || !isNum(a)) : a === b);
        add({ kind: "ris", id, what: "participants per trial, column " + (c + 1), app: ap, ref: refPer, pass: same(ap, refPer), rule: near ? "R2" : (refPer == null || refPer < 0 ? "R3" : undefined) });
        add({ kind: "ris", id, what: "total participants, column " + (c + 1), app: at, ref: refTot, pass: same(at, refTot), rule: near ? "R2" : (refTot == null || refTot < 0 ? "R3" : undefined) });
      }
    }
  }
  classify(checks, T);
  return checks;
}

// Mechanical classes (protocol section 4).
function classify(checks) {
  for (const c of checks) {
    if (c.pass) { c.cls = "pass"; continue; }
    if (c.rule === "R1" && c.exactOk === true) c.cls = "R-limitation";
    else if (c.rule === "R2") c.cls = "R-limitation";
    else if (c.rule === "R3") c.cls = "R-limitation";
    else if (c.scls) c.cls = "spec-ambiguity";
    else c.cls = "app-defect";
  }
}

function summarise(checks) {
  const by = {}, cls = { pass: 0, "app-defect": 0, "R-limitation": 0, "spec-ambiguity": 0 };
  for (const c of checks) {
    by[c.kind] = by[c.kind] || { n: 0, pass: 0 };
    by[c.kind].n++; if (c.pass) by[c.kind].pass++;
    cls[c.cls]++;
  }
  const page = checks.filter((c) => c.kind !== "selfcheck");
  return { n: page.length, pass: page.filter((c) => c.pass).length, byKind: by, byClass: cls };
}

module.exports = { runComparison, summarise, TOL, isRtsaStop };
