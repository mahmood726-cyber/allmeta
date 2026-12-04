// Shared comparison of the engine against the committed R oracle (protocol section 4).
// compare(api) -> [{ id, kind, pass, detail }]. Used by parity.test.cjs and planted-defects.test.cjs.
"use strict";
const path = require("path");
const oracle = require(path.join(__dirname, "fixtures", "oracle.json"));

const TOL = { cif: 1e-10, km: 1e-10, cox: 1e-6, crr: 1e-5, fe: 1e-8, knha: 5e-5, pi: 5e-5 };
const remlTol = (r) => Math.max(5e-5, 1e-3 * Math.abs(r));

function compare(api, opts) {
  opts = opts || {};
  const checks = [];
  const add = (id, kind, pass, detail) => checks.push({ id, kind, pass: !!pass, detail: detail || "" });
  const near = (a, b, tol) => typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= tol;
  const sets = opts.sets ? oracle.sets.filter((s) => opts.sets.includes(s.id)) : oracle.sets;
  for (const set of sets) {
    const studies = set.studies.map((s) => ({ label: s.label, time: s.time, status: s.status, arm: s.arm }));
    set.per_study.forEach((ps, si) => {
      const st = studies[si];
      const id0 = set.id + "/" + ps.label;
      for (const h of [].concat(set.horizons)) {
        const R = ps.horizons[String(h)];
        const app = api.analyseStudy(st, h);
        for (const a of ["0", "1"]) {
          const ra = R[a], ac = app.cif ? app.cif["arm" + a] : null;
          const tm = Math.max(...st.time.filter((_, i) => st.arm[i] === Number(a)));
          const id = id0 + "@" + h + "/arm" + a;
          if (ra.cif != null) {
            add(id + "/cif", "per-arm", ac && ac.ok && near(ac.est, ra.cif, TOL.cif), ac && ac.ok ? `app ${ac.est} R ${ra.cif}` : "app refused");
            add(id + "/cifvar", "per-arm", ac && ac.ok && near(ac.var, ra.var, TOL.cif), ac && ac.ok ? `app ${ac.var} R ${ra.var}` : "app refused");
          } else if (h > tm) {
            add(id + "/cif-refused", "refusal", ac && !ac.ok, "beyond follow-up: R NA, app must refuse");
          } else {
            // cuminc has no curve for a cause absent from the study: the correct CIF is 0 with variance 0 (R limitation class)
            add(id + "/cif-zero", "r-limitation", ac && ac.ok && ac.est === 0 && ac.var === 0, "no cause-1 events in study: R NA, app 0");
          }
          const akm = app.cif ? app.cif["km1_arm" + a] : null;
          if (ra.km1 != null) add(id + "/km1", "per-arm", near(akm, ra.km1, TOL.km), `app ${akm} R ${ra.km1}`);
          else add(id + "/km1-refused", "refusal", akm == null, "1-KM beyond follow-up");
        }
      }
      const app = api.analyseStudy(st, null);
      const both = ps.n_cause1[0] > 0 && ps.n_cause1[1] > 0;
      if (both) {
        add(id0 + "/cs-coef", "per-study", app.cs.ok && near(app.cs.yi, ps.cox.coef, TOL.cox), `app ${app.cs.yi} R ${ps.cox.coef}`);
        add(id0 + "/cs-se", "per-study", app.cs.ok && near(app.cs.se, ps.cox.se, TOL.cox), `app ${app.cs.se} R ${ps.cox.se}`);
        if (ps.crr.converged === true) {
          add(id0 + "/sd-coef", "per-study", app.sd.ok && near(app.sd.yi, ps.crr.coef, TOL.crr), `app ${app.sd.yi} R ${ps.crr.coef}`);
          add(id0 + "/sd-se", "per-study", app.sd.ok && near(app.sd.se, ps.crr.se, TOL.crr), `app ${app.sd.se} R ${ps.crr.se}`);
        } else {
          add(id0 + "/sd-crr-nonconverged", "r-limitation", false, "crr did not converge with events in both arms (unexpected)");
        }
      } else {
        add(id0 + "/cs-refused", "refusal", !app.cs.ok, app.cs.ok ? "app returned " + app.cs.yi : app.cs.reason);
        add(id0 + "/sd-refused", "refusal", !app.sd.ok, app.sd.ok ? "app returned " + app.sd.yi : app.sd.reason);
      }
    });
    for (const key of Object.keys(set.pooled)) {
      const R = set.pooled[key];
      const [est, hs] = key.split("@");
      const map = { loghr_cs: "cs", loghr_sd: "sd", rd: "rd", logrr: "logrr" };
      const res = api.run(studies, { estimand: map[est], horizon: hs != null ? Number(hs) : null });
      const id = set.id + "/pooled/" + key;
      const rl = [].concat(R.labels || []);
      if (R.k === 0) { add(id + "/refused", "refusal", !res.ok, res.ok ? "app pooled k=" + res.pooled.k : res.error); continue; }
      const al = res.pooled && res.pooled.labels ? res.pooled.labels : [];
      add(id + "/studies", "pooled", JSON.stringify(al) === JSON.stringify(rl), `app [${al}] R [${rl}]`);
      if (!res.ok) { add(id + "/fit", "pooled", false, res.error); continue; }
      const p = res.pooled;
      add(id + "/fe-mu", "pooled", near(p.fe.mu, R.fe.mu, TOL.fe), `app ${p.fe.mu} R ${R.fe.mu}`);
      add(id + "/fe-se", "pooled", near(p.fe.se, R.fe.se, TOL.fe), `app ${p.fe.se} R ${R.fe.se}`);
      add(id + "/reml-mu", "pooled", near(p.reml.mu, R.reml.mu, remlTol(R.reml.mu)), `app ${p.reml.mu} R ${R.reml.mu}`);
      add(id + "/reml-se", "pooled", near(p.reml.se, R.reml.se, remlTol(R.reml.se)), `app ${p.reml.se} R ${R.reml.se}`);
      add(id + "/reml-tau2", "pooled", near(p.reml.tau2, R.reml.tau2 ?? 0, remlTol(R.reml.tau2 ?? 0)), `app ${p.reml.tau2} R ${R.reml.tau2}`);
      if (R.k >= 2) {
        add(id + "/knha-lb", "pooled", near(p.knha.ci_lb, R.knha.ci_lb, TOL.knha), `app ${p.knha.ci_lb} R ${R.knha.ci_lb}`);
        add(id + "/knha-ub", "pooled", near(p.knha.ci_ub, R.knha.ci_ub, TOL.knha), `app ${p.knha.ci_ub} R ${R.knha.ci_ub}`);
        add(id + "/pi-lb", "pooled", p.pi && near(p.pi.lb, R.pi_t.lb, TOL.pi), `app ${p.pi && p.pi.lb} R ${R.pi_t.lb}`);
        add(id + "/pi-ub", "pooled", p.pi && near(p.pi.ub, R.pi_t.ub, TOL.pi), `app ${p.pi && p.pi.ub} R ${R.pi_t.ub}`);
      } else {
        add(id + "/pi-undefined", "refusal", p.pi == null, "k = 1: prediction interval undefined");
      }
    }
  }
  return checks;
}

function summarise(checks) {
  const by = {};
  for (const c of checks) {
    by[c.kind] = by[c.kind] || { pass: 0, n: 0 };
    by[c.kind].n++; if (c.pass) by[c.kind].pass++;
  }
  const pass = checks.filter((c) => c.pass).length;
  return { pass, n: checks.length, by, failures: checks.filter((c) => !c.pass) };
}

module.exports = { compare, summarise, oracle, TOL };
