// Shared helpers: load the R fixture, convert each case into engine input, compare.
"use strict";
const path = require("path");
const fs = require("fs");

const FIXTURE = path.join(__dirname, "fixtures", "oracle.json");
const ENGINE = path.join(__dirname, "..", "..", "shared", "vibration-of-effects.js");

function arr(x) { return x == null ? [] : Array.isArray(x) ? x : [x]; }

function loadFixture() { return JSON.parse(fs.readFileSync(FIXTURE, "utf8")); }

function caseInput(c) {
  const core = c.type === "binary" ? ["study", "ai", "n1i", "ci", "n2i"] : ["study", "yi", "vi"];
  const tagColumns = Object.keys(c.rows[0]).filter((k) => !core.includes(k));
  const rows = c.rows.map((r) => {
    const o = { study: r.study, tags: {} };
    core.slice(1).forEach((k) => { o[k] = r[k]; });
    tagColumns.forEach((t) => { o.tags[t] = r[t] == null ? null : String(r[t]); });
    return o;
  });
  const cfg = c.cfg;
  return {
    data: { type: c.type, rows, tagColumns },
    cfg: {
      scale: c.scale,
      inclusion: arr(cfg.inclusion).map((f) => ({ column: f.column,
        levels: arr(f.levels).map((l) => ({ label: l.label, type: l.type, values: arr(l.values).map(String) })) })),
      measures: arr(cfg.measures), cc: arr(cfg.cc).map(String), models: arr(cfg.models), tau2: arr(cfg.tau2),
      ci: arr(cfg.ci), kMin: cfg.kMin, alpha: cfg.alpha,
    },
  };
}

// Load the engine from source text (optionally mutated) as a fresh module.
function loadEngine(mutate) {
  const Module = require("module");
  let src = fs.readFileSync(ENGINE, "utf8").replace(/\r\n/g, "\n");
  if (mutate) {
    const out = mutate(src);
    if (out === src) throw new Error("mutation did not change the engine source");
    src = out;
  }
  const m = new Module(ENGINE, module);
  m.filename = ENGINE;
  m.paths = Module._nodeModulePaths(path.dirname(ENGINE));
  m._compile(src, ENGINE);
  return m.exports;
}

const TOL = 1e-6;
function close(a, b, tol) { return a != null && b != null && Math.abs(a - b) <= tol; }
function closeTau(a, b) { return a != null && b != null && Math.abs(a - b) <= Math.max(1e-6, 1e-5 * Math.abs(b)); }

// Run every case and compare against R; returns { checks, failures, counts }.
function compareAll(V, fixture) {
  const out = { checks: 0, pass: 0, failures: [], counts: { cases: 0, specs: 0, fitted: 0, refused: 0 }, byKind: {} };
  function check(kind, ok, detail) {
    out.checks++; out.byKind[kind] = out.byKind[kind] || { n: 0, pass: 0 }; out.byKind[kind].n++;
    if (ok) { out.pass++; out.byKind[kind].pass++; } else out.failures.push(kind + ": " + detail);
  }
  for (const c of Object.values(fixture.cases)) {
    out.counts.cases++;
    const { data, cfg } = caseInput(c);
    const app = V.run(data, cfg);
    const r = c.result;
    check("grid size", app.grid.size === r.size, `${c.id} ${app.grid.size} vs ${r.size}`);
    const rs = arr(r.specs);
    for (let i = 0; i < rs.length; i++) {
      const R = rs[i], A = app.specs[i];
      out.counts.specs++;
      const id = `${c.id}#${R.index}`;
      check("refusal status", A.status === R.status, `${id} app ${A.status} R ${R.status}`);
      check("k", A.k === R.k, `${id} k ${A.k} vs ${R.k}`);
      if (R.status === "fit" && A.status === "fit") {
        out.counts.fitted++;
        check("estimate", close(A.estimate, R.estimate, TOL), `${id} ${A.estimate} vs ${R.estimate}`);
        check("se", close(A.se, R.se, TOL), `${id} ${A.se} vs ${R.se}`);
        check("ci", close(A.ciLo, R.ciLo, TOL) && close(A.ciHi, R.ciHi, TOL), `${id} [${A.ciLo},${A.ciHi}] vs [${R.ciLo},${R.ciHi}]`);
        check("tau2", closeTau(A.tau2, R.tau2), `${id} ${A.tau2} vs ${R.tau2}`);
        check("-log10 p", close(A.mlog10p, R.mlog10p, TOL), `${id} ${A.mlog10p} vs ${R.mlog10p}`);
      } else if (R.status === "refused") out.counts.refused++;
    }
    const S = app.summary, RS = r.summary;
    check("n fitted", app.nFit === r.nFit, `${c.id} ${app.nFit} vs ${r.nFit}`);
    for (const key of ["P1", "P50", "P99", "range", "RP", "RP_text", "shareSig", "shareBelow", "shareAbove", "shareSigBelow", "shareSigAbove",
      "mlog10p_P1", "mlog10p_P50", "mlog10p_P99"]) {
      check("metric " + key, close(S[key], RS[key], TOL), `${c.id} ${key} ${S[key]} vs ${RS[key]}`);
    }
    if (c.scale === "ratio" || c.type === "binary") check("metric ROR", close(S.ROR, RS.ROR, TOL * Math.max(1, RS.ROR)), `${c.id} ROR ${S.ROR} vs ${RS.ROR}`);
    check("metric janus", S.janus === RS.janus, `${c.id} janus ${S.janus} vs ${RS.janus}`);
    const rc = arr(r.contributions);
    check("contribution factors", rc.length === app.contributions.length, `${c.id} ${app.contributions.length} vs ${rc.length}`);
    rc.forEach((F) => {
      const AF = app.contributions.find((x) => x.factor === F.factor);
      if (!AF) { check("contribution factor present", false, `${c.id} ${F.factor}`); return; }
      arr(F.levels).forEach((L, j) => {
        const AL = AF.levels[j];
        const tag = `${c.id} ${F.factor}=${L.level}`;
        check("level n", AL && AL.level === L.level && AL.n === L.n && AL.nFit === L.nFit, `${tag} n ${AL && AL.n}/${AL && AL.nFit} vs ${L.n}/${L.nFit}`);
        for (const key of ["median", "P1", "P99", "shareSig", "shareBelow"]) {
          const a = AL ? AL[key] : undefined, b = L[key];
          check("level " + key, (a == null && b == null) || close(a, b, TOL), `${tag} ${key} ${a} vs ${b}`);
        }
      });
    });
    if (r.authors) {
      const A = r.authors, rel = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
      if (c.scale === "ratio" || c.type === "binary") {
        check("authors HR_01/50/99", rel(S.P1bt, A.HR_01) && rel(S.P50bt, A.HR_50) && rel(S.P99bt, A.HR_99), `${c.id} ${S.P1bt},${S.P50bt},${S.P99bt} vs ${A.HR_01},${A.HR_50},${A.HR_99}`);
        check("authors rHR", rel(S.ROR, A.rHR), `${c.id} ${S.ROR} vs ${A.rHR}`);
      } else {
        check("authors range", rel(Math.log(A.rHR), S.range), `${c.id} ${S.range} vs log(${A.rHR})`);
      }
      check("authors rPvalue", rel(S.RP, A.rPvalue), `${c.id} ${S.RP} vs ${A.rPvalue}`);
    }
  }
  return out;
}

module.exports = { loadFixture, caseInput, loadEngine, compareAll, arr, FIXTURE, ENGINE };
