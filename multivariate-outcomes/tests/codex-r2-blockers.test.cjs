// Codex review of #797 (bc99a2b1), two blockers. Fail-first on bc99a2b1.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require(path.join(__dirname, "..", "..", "shared", "multivariate-outcomes.js"));
const { ORACLE } = require("./compare.cjs");

test("ambiguous row width (14 = 7 outcomes or 4 + 6 correlations) is flagged, not silently guessed", () => {
  const txt = "s1,0.1,0.04,0.2,0.04,0.3,0.04,0.4,0.04,0.5,0.04,0.6,0.04,0.7,0.04\n" +
              "s2,0.2,0.04,0.3,0.04,0.4,0.04,0.5,0.04,0.6,0.04,0.7,0.04,0.8,0.04";
  const r = E.parseText(txt);
  assert.ok(!r.error);
  assert.ok(Array.isArray(r.warnings) && r.warnings.some((w) => /7 outcomes/.test(w) && /4 outcomes plus 6/.test(w) && /outcomes:/.test(w)), JSON.stringify(r.warnings));
  // an explicit outcomes line removes the ambiguity and the warning
  const named = E.parseText("outcomes: A,B,C,D,E,F,G\n" + txt);
  assert.equal(named.p, 7);
  assert.deepEqual(named.warnings, []);
});

test("ambiguous width where only one layout is valid uses that layout", () => {
  // as 4 outcomes + 6 correlations, the slot values 2 and 3 are impossible correlations -> only p = 7 is valid
  const row = (l) => `${l},0.1,0.04,0.2,0.04,0.3,0.04,0.4,0.04,2,0.04,3,0.04,0.7,0.04`;
  const r = E.parseText(row("s1") + "\n" + row("s2"));
  assert.equal(r.p, 7);
  assert.ok(r.warnings.some((w) => /only 7 outcomes/.test(w)));
});

test("REML fit of C4 is invariant to the outcomes' units (x1e9, x1e-9)", () => {
  const d = ORACLE.datasets.C4;
  const sc = (s) => ({ outcomes: d.outcomes, studies: d.studies.map((t) => ({ label: t.label,
    y: t.y.map((v) => (v == null ? v : v * s)), S: t.S.map((r) => r.map((v) => (v == null ? v : v * s * s))) })) });
  const ref = E.fit(sc(1), { method: "REML" });
  for (const s of [1e9, 1e-9]) {
    const r = E.fit(sc(s), { method: "REML" });
    assert.ok(r.ok, r.error);
    r.outcomes.forEach((o, j) => {
      assert.ok(Math.abs(o.mu / s - ref.outcomes[j].mu) < 1e-5, `scale ${s} mu${j}: ${o.mu / s} vs ${ref.outcomes[j].mu}`);
      assert.ok(Math.abs(o.se / s - ref.outcomes[j].se) < 1e-5, `scale ${s} se${j}: ${o.se / s} vs ${ref.outcomes[j].se}`);
    });
    assert.equal(r.rankSigma, ref.rankSigma, "rank diagnostic must not depend on units");
  }
});

// Codex and agy reviews of #797 (7fbac66a)
{
  const fs2 = require('node:fs'), path2 = require('node:path'), t2 = require('node:test'), a2 = require('node:assert/strict');
  const E2 = require('../../shared/multivariate-outcomes.js');
  const O = JSON.parse(fs2.readFileSync(path2.join(__dirname, 'fixtures/oracle.json'), 'utf8'));
  const scaled = (d, s) => ({ outcomes: d.outcomes, studies: d.studies.map((st) => ({ ...st,
    y: st.y.map((v) => v === null ? v : v * s), S: st.S.map((r) => r.map((v) => v === null ? v : v * s * s)) })) });
  for (const name of ['C1', 'C5']) t2(`Riley fit of ${name} does not depend on the outcomes' units`, () => {
    const d = O.datasets[name], base = E2.fitRiley(d);
    a2.equal(base.ok, true, base.error);
    for (const s of [1e-9, 1e-6, 1e6, 1e9]) {
      const r = E2.fitRiley(scaled(d, s));
      a2.equal(r.ok, true, r.error);
      r.outcomes.forEach((o, j) => { const b = base.outcomes[j];
        for (const key of ['mu', 'se', 'psi']) a2.ok(Math.abs(o[key] / s - b[key]) <= 1e-4 * Math.max(Math.abs(b[key]), b.se), `${s} ${o.name} ${key}: ${o[key] / s} vs ${b[key]}`); });
    }
  });
  t2('Riley: the correlation of a pair no study reports together is not given as an estimate', () => {
    const r = E2.fitRiley(O.edges.E4);
    a2.equal(r.ok, true, r.error); a2.equal(r.R[0][2], null); a2.equal(r.R[2][0], null); a2.ok(r.notIdentifiedPairs.some(([x, y]) => x === 0 && y === 2));
  });
  t2('the sensitivity grid is complete or refused, never cut short', () => {
    const html = fs2.readFileSync(path2.join(__dirname, '../index.html'), 'utf8');
    a2.doesNotMatch(html, /grid\.length < 41/);
    const block = html.slice(html.indexOf('if (mode === "sens") {'), html.indexOf('var rows = E.sensitivity'));
    const go = (from, to, step) => { const v = { 'sens-from': from, 'sens-to': to, 'sens-step': step }; let msg = null;
      const grid = new Function('mode', '$', 'clearResults', block.replace('{ ok: false, error: "too many correlations" }', 'null') + ' return grid; }')('sens', (id) => ({ value: v[id] }), (m) => { msg = m; }); return { grid, msg }; };
    const g = go('0', '0.9', '0.01').grid; a2.equal(g.length, 91); a2.equal(g[90], 0.9); a2.equal(g[3], 0.03);
    const big = go('0', '0.9', '0.001'); a2.equal(big.grid, null); a2.match(big.msg, /901/);
  });
}

test('Riley: a solution on the boundary of the correlation matrices is marked as one', () => {
  const E3 = require('../../shared/multivariate-outcomes.js'), O3 = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, 'fixtures/oracle.json'), 'utf8'));
  assert.equal(E3.fitRiley(O3.datasets.C4).boundary, true);
  assert.equal(E3.fitRiley(O3.datasets.C5).boundary, false);
});

// Codex review of #816 (08b502f7): the profile CIs must not depend on the outcomes' units
test("profile CIs do not change when the outcomes are rescaled", () => {
  const X = require('../../shared/multivariate-outcomes.js');
  const Y = [[-3, -2], [-2, 1], [0, -1], [1, 2], [2, 4], [4, 1]];
  const mk = (s) => ({ outcomes: ["a", "b"], studies: Y.map((y, i) => ({ label: "s" + i, y: y.map((v) => v * s), S: [[1, 0.3], [0.3, 2]].map((r) => r.map((v) => v * s * s)) })) });
  const base = X.profileCI(mk(1), { method: "REML" });
  const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);
  near(base.tau[0].lb.value, 1.176316, 1e-4, "SD lower"); near(base.tau[0].ub.value, 5.536376, 1e-4, "SD upper"); near(base.tau[1].ub.value, 4.436356, 1e-4, "SD b upper");
  assert.equal(base.rho[0].lb.value, -1); assert.equal(base.rho[0].ub.value, 1);
  for (const s of [1e-8, 1e-4, 1e4, 1e8]) {
    const r = X.profileCI(mk(s), { method: "REML" });
    assert.equal(r.ok, true);
    r.tau.forEach((t, j) => { near(t.est / s, base.tau[j].est, 1e-5, s + " est"); for (const k of ["lb", "ub"]) near(t[k].value / s, base.tau[j][k].value, 1e-5, `${s} ${k}`); });
    for (const k of ["lb", "ub"]) near(r.rho[0][k].value, base.rho[0][k].value, 1e-5, `${s} rho ${k}`);
  }
});

// Codex review of e7247d20: the constrained fits at A-B = -1 stopped at an inferior optimum, so the profile deviance
// there looked above the cut-off and the lower bound was reported as -0.7016 without warning. Codex, independent R
// optimisation (bounded SDs, partial correlations): deviance 3.239620209 at -1, below 3.841458821, so the CI is
// [-1 (boundary), 1 (boundary)]. The profile now also starts from patterns with the other correlations near +/-1.
test("profile CI: the A-B correlation lower limit is the boundary -1, the deviance there 3.2396 (below the cut-off)", () => {
  const txt = ["outcomes: A,B,C", "s0,1.5266,0.5982,-0.0521,0.0041,NA,NA,0.4,0.4,0.4", "s1,0.6232,0.0998,NA,NA,-2.5417,0.6564,0.4,0.4,0.4",
    "s2,NA,NA,-0.4054,0.0214,-0.0863,0.0128,0.4,0.4,0.4", "s3,0.9092,0.0077,0.3753,0.089,-0.9657,0.1411,0.4,0.4,0.4",
    "s4,0.1217,0.0125,-0.098,0.6473,0.8634,0.1244,0.4,0.4,0.4", "s5,0.837,0.3255,NA,NA,-1.0581,0.7229,0.4,0.4,0.4"].join("\n");
  const p = E.parseText(txt), d = E.buildData(p.outcomes, p.rows), f = E.fit(d);
  assert.equal(f.ok, true);
  const ab = E.profileCI(d, { fit: f }).rho.find((r) => r.names.join("-") === "A-B");
  assert.equal(ab.lb.value, -1); assert.equal(ab.lb.boundary, true);
  assert.ok(Math.abs(ab.lb.devAtLimit - 3.239620209) < 1e-6, String(ab.lb.devAtLimit));
});

// Codex review of #816 (49844e4a): the extra starts verified correlation bounds only, so an SD bound could sit at an
// inferior constrained optimum: B's SD upper bound 3.471 (independent R profiling: deviance 3.506 there, below
// 3.841); correct 3.690473727 (deviance 3.841458821 there). Fail-first on 49844e4a.
test("SD profile bounds are verified with the extra starts (B upper bound 3.6905, not 3.4710)", () => {
  const txt = ["outcomes: A,B,C,D",
    "s0,-0.7908,0.1313,1.0061,0.9717,-1.2869,0.0452,-0.5372,0.5517,0.4,0.4,0.4,0.4,0.4,0.4",
    "s1,2.5468,0.1611,0.7041,0.2634,-0.262,0.0687,-0.949,0.025,0.4,0.4,0.4,0.4,0.4,0.4",
    "s2,-0.4716,0.1036,NA,NA,-0.7061,0.0257,1.6817,0.1483,0.4,0.4,0.4,0.4,0.4,0.4",
    "s3,-0.0826,0.0149,0.4109,0.2047,NA,NA,0.2345,0.0129,0.4,0.4,0.4,0.4,0.4,0.4",
    "s4,0.5597,0.0657,NA,NA,-0.5023,0.012,NA,NA,0.4,0.4,0.4,0.4,0.4,0.4",
    "s5,0.3906,0.0396,-1.457,0.1103,NA,NA,-0.3774,0.2167,0.4,0.4,0.4,0.4,0.4,0.4",
    "s6,1.2073,0.328,-0.3883,0.0151,-0.3535,0.0158,NA,NA,0.4,0.4,0.4,0.4,0.4,0.4"].join("\n");
  const p = E.parseText(txt), d = E.buildData(p.outcomes, p.rows, null);
  const pr = E.profileCI(d, { fit: E.fit(d, { method: "REML" }) });
  const b = pr.tau[1];
  assert.equal(b.name, "B");
  assert.ok(Math.abs(b.ub.value - 3.690473727) < 1e-5, String(b.ub.value));
  assert.ok(Math.abs(b.lb.value - 0.3606) < 1e-4, String(b.lb.value));
});
