// Runs the pre-registered comparison (VALIDATION_PROTOCOL.md section 4) of an engine against the R oracle fixture.
// Returns one record per check: { id, dataset, what, pass, app, ref, diff, tol, note }.
"use strict";
const O = require("./fixtures/oracle.json");

function rowsOf(d) {
  return d.rows.map((r) => ({ label: r.label, eT: r.eT, tT: r.tT, nT: r.nT ?? null, eC: r.eC, tC: r.tC, nC: r.nC ?? null,
    phi: r.phi ?? null, rr: r.rr ?? null, lo: r.lo ?? null, hi: r.hi ?? null }));
}

function runChecks(E, oracle) {
  const OR = oracle || O, out = [];
  const add = (id, dataset, what, app, ref, tol, note) => {
    const diff = Math.abs(app - ref);
    out.push({ id, dataset, what, app, ref, diff, tol, pass: Number.isFinite(app) && Number.isFinite(ref) && diff <= tol, note });
  };
  for (const d of OR.datasets) {
    const rows = rowsOf(d);
    const res = E.analyse(rows);
    if (!res.ok) { out.push({ id: "FIT", dataset: d.id, what: "analyse", pass: false, note: res.errors.join("; ") }); continue; }
    // P1 per-study y and v_P vs escalc (drop00 = TRUE)
    d.rows.forEach((r, i) => {
      const y = [].concat(d.escalc.yi)[i], v = [].concat(d.escalc.vi)[i];   // jsonlite unboxes length-1 vectors
      const s = res.studies.find((t) => t.label === r.label);
      if (y === null) { out.push({ id: "P1", dataset: d.id, what: r.label + " dropped", pass: !s && res.dropped00.includes(r.label) }); return; }
      if (!s) { out.push({ id: "P1", dataset: d.id, what: r.label + " present", pass: false }); return; }
      add("P1", d.id, r.label + " yi", s.y, y, 1e-8);
      add("P1", d.id, r.label + " vi", s.vP, v, 1e-8);
    });
    const pools = [["P2", d.rma_poisson, res.poisson], ["P3", d.rma_nb, res.nb]];
    for (const [id, ref, app] of pools) {
      if (!ref) continue;
      if (ref.error) { out.push({ id, dataset: d.id, what: "refusal (k<2)", pass: !!app && app.ok === false, note: ref.error }); continue; }
      if (!app || !app.ok) { out.push({ id, dataset: d.id, what: "fit", pass: false, note: app && app.error }); continue; }
      for (const [a, b] of [["mu", "mu"], ["se", "se"], ["tau2", "tau2"], ["ci_lb", "ci_lb"], ["ci_ub", "ci_ub"]]) add(id, d.id, a, app[a], ref[b], 1e-6);
      add("P4", d.id, id + " pi_lb (t, k-1)", app.pi_lb, ref.pi_t_lb, 1e-6);
      add("P4", d.id, id + " pi_ub (t, k-1)", app.pi_ub, ref.pi_t_ub, 1e-6);
    }
    if (d.exact_cmel) {
      const c = res.cmel;
      if (d.exact_cmel.error) {
        out.push({ id: "P8", dataset: d.id, what: "one-stage refusal (" + d.exact_cmel.error + ")", pass: c.ok === false, note: c.error });
      } else if (!c.ok) {
        out.push({ id: "P5", dataset: d.id, what: "one-stage fit", pass: false, note: c.error });
      } else {
        const ex = d.exact_cmel;
        add("P5", d.id, "mu vs exact", c.mu, ex.mu, 1e-3);
        add("P5", d.id, "tau2 vs exact", c.tau2, ex.tau2, 1e-3 * Math.max(1, ex.tau2));
        add("P5", d.id, "logLik vs exact", c.loglik, ex.loglik, 1e-4);
        const g = d.rma_glmm_cmel;
        if (g && !g.error) {
          add("P6", d.id, "mu vs rma.glmm", c.mu, g.beta, 0.01);
          add("P6", d.id, "se vs rma.glmm", c.se, g.se, 0.01);
          add("P6", d.id, "tau2 vs rma.glmm", c.tau2, g.tau2, 0.02);
        }
      }
    }
    // P7 IPD approximation checks
    if (d.ipd) {
      let closer = 0, n = 0;
      for (const s of d.ipd.strata) {
        const a = res.studies.find((t) => t.label === s.label);
        if (!a) { out.push({ id: "P7", dataset: d.id, what: s.label + " present", pass: false }); continue; }
        const seP = Math.sqrt(a.vP), seNB = Math.sqrt(a.vNB);
        add("P7", d.id, s.label + " Poisson SE vs IPD Poisson glm SE (relative)", seP / s.pois_se, 1, 1e-6);
        const ratio = seNB / s.nb_se;
        out.push({ id: "P7", dataset: d.id, what: s.label + " NB SE / IPD NB SE in [0.80, 1.25]", app: seNB, ref: s.nb_se, diff: ratio, pass: ratio >= 0.8 && ratio <= 1.25 });
        n++; if (Math.abs(seNB - s.nb_se) < Math.abs(seP - s.nb_se)) closer++;
      }
      if (n) out.push({ id: "P7", dataset: d.id, what: "NB SE closer to IPD NB SE than Poisson SE in >= 80% of strata", app: closer, ref: n, pass: closer / n >= 0.8 });
    }
  }
  return out;
}

function summarise(checks) {
  const by = {};
  for (const c of checks) { by[c.id] = by[c.id] || { pass: 0, n: 0 }; by[c.id].n++; if (c.pass) by[c.id].pass++; }
  return by;
}

module.exports = { runChecks, summarise, rowsOf, oracle: O };
