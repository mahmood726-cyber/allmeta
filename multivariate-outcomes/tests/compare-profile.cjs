// multivariate-outcomes/tests/compare-profile.cjs
// The pre-registered profile-likelihood CI comparison (../VALIDATION_PROTOCOL.md, Amendment A7) as a function of an
// engine object, so profile-ci.test.cjs and planted-defects-profile.test.cjs run exactly the same checks.
"use strict";
const path = require("path");
const fs = require("fs");

const ORACLE = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));
const PROF = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle-profile.json"), "utf8"));

function median(a) { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : 0.5 * (s[n / 2 - 1] + s[n / 2]); }
function medVar(d, j) { return median(d.studies.filter((s) => s.y[j] !== null).map((s) => s.S[j][j])); }

// Section 4 identification rule (same as compare.cjs), using the metafor point fit of oracle.json.
function identified(d, Rfit, a, b) {
  const thr = (j) => 1e-3 * Math.sqrt(medVar(d, j));
  const co = d.studies.some((s) => s.y[a] !== null && s.y[b] !== null);
  return co && Rfit.tau[a] > thr(a) && Rfit.tau[b] > thr(b);
}

// Normalise a reference bound to {value, boundary, unscored}.
function refBound(ref, side, kind, R) {
  if (ref === "metafor") {
    if (!R || !R.ok) return { unscored: "metafor confint error: " + (R ? R.error : "missing") };
    const v = side === "lb" ? R.lb : R.ub, sign = side === "lb" ? R.lb_sign : R.ub_sign;
    if (sign) return { unscored: `metafor bound marked "${sign}" (search range exhausted)` };
    if (v === null || v === undefined) return { unscored: "metafor returned no bound" };
    const limit = kind === "tau" ? (side === "lb" ? 0 : null) : (side === "lb" ? -1 : 1);
    return { value: v, boundary: limit !== null && v === limit };
  }
  const b = R && R[side];
  if (!b) return { unscored: "independent profile missing" };
  if (b.value === null || b.value === undefined) return { unscored: b.note || "independent profile gave no bound" };
  return { value: b.value, boundary: !!b.boundary };
}

function boundCheck(out, id, appB, rb, tol, extra) {
  if (rb.unscored) { out.push(Object.assign({ id, pass: null, note: rb.unscored }, extra)); return; }
  if (!appB) { out.push(Object.assign({ id, pass: false, note: "app gave no bound", r: rb.value }, extra)); return; }
  let pass;
  // a boundary must match as a flag and as a value (Codex #816: a flag alone passed {value 123} against {value 0})
  if (rb.boundary || appB.boundary) pass = rb.boundary === !!appB.boundary && Number.isFinite(appB.value) && Math.abs(appB.value - rb.value) <= tol;
  else pass = Number.isFinite(appB.value) && Math.abs(appB.value - rb.value) <= tol;
  out.push(Object.assign({ id, pass, app: appB.value, app_boundary: !!appB.boundary, r: rb.value, r_boundary: !!rb.boundary, tol }, extra));
}

function profileChecks(tag, d, Rfit, prof, Rp, ref) {
  const out = [];
  if (!prof || !prof.ok) { out.push({ id: `${tag}:app-profile`, pass: false, note: prof ? prof.error : "no profile" }); return out; }
  if (!Rp || !Rp.ok) { out.push({ id: `${tag}:R-profile`, pass: null, note: Rp ? Rp.error : "missing" }); return out; }
  const p = d.outcomes.length;
  for (let j = 0; j < p; j++) {
    const sc = Math.sqrt(medVar(d, j)), Rt = Rp.tau[j];
    const est = ref === "metafor" ? Rt.est : Rt.est;
    const tol = 1e-4 * Math.max(est, sc);
    const a = prof.tau[j];
    for (const side of ["lb", "ub"]) {
      boundCheck(out, `${tag}:tau[${j}].${side}`, a && a[side], refBound(ref, side, "tau", Rt), tol, { qty: "tau-" + side });
    }
  }
  for (let a = 0; a < p; a++) for (let b = a + 1; b < p; b++) {
    const ap = prof.rho.find((r) => r.a === a && r.b === b);
    if (!identified(d, Rfit, a, b)) {
      if (ref !== "metafor") continue;            // the design check is counted once, not per reference
      out.push({ id: `${tag}:rho[${a},${b}]`, qty: "rho-not-identified", design: true,
        pass: !!(ap && ap.lb === null && ap.ub === null && /^not identified/.test(ap.status || "")),
        note: ap ? ap.status : "app gave no entry" });
      continue;
    }
    const Rr = Rp.rho.find((r) => r.a === a && r.b === b);
    for (const side of ["lb", "ub"]) {
      boundCheck(out, `${tag}:rho[${a},${b}].${side}`, ap && ap[side], refBound(ref, side, "rho", Rr), 1e-3, { qty: "rho-" + side });
    }
  }
  return out;
}

function runProfileComparison(E, opts) {
  const only = opts && opts.only ? new Set(opts.only) : null;   // dataset ids (planted-defect runs use a fast subset)
  const checks = [];
  const groups = [["datasets", ["REML", "ML"], "corpus"], ["edges", ["REML"], "edge"]];
  for (const [grp, methods, label] of groups) {
    for (const [id, byM] of Object.entries(PROF[grp])) {
      if (only && !only.has(id)) continue;
      const d = ORACLE[grp][id];
      for (const m of methods) {
        if (!byM[m]) continue;
        const Rfit = d.fits[m].metafor;
        const fit = E.fit(d, { method: m });
        let prof;
        try { prof = E.profileCI(d, { method: m, fit }); } catch (e) { prof = { ok: false, error: e.message }; }
        for (const ref of ["metafor", "independent"]) {
          profileChecks(`${id}/${m}/${ref}`, d, Rfit, prof, byM[m][ref], ref)
            .forEach((c) => checks.push(Object.assign({ group: label, ref }, c)));
        }
      }
    }
  }
  return checks;
}

function summarise(checks) {
  const by = {};
  for (const c of checks) {
    const key = `${c.group}/${c.ref}${c.design ? "/design" : ""}`;
    by[key] = by[key] || { pass: 0, fail: 0, unscored: 0 };
    if (c.pass === true) by[key].pass++; else if (c.pass === false) by[key].fail++; else by[key].unscored++;
  }
  return by;
}

module.exports = { ORACLE, PROF, runProfileComparison, summarise };
