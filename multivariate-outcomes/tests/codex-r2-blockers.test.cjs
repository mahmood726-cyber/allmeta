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
