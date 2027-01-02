// P8 refusals: invalid input is refused with a reason and no estimate; stale-free page logic is in the browser spec.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/recurrent-events-ma.js");

const ok = { label: "A", eT: 10, tT: 100, nT: 50, eC: 15, tC: 100, nC: 50, phi: 0.5 };
const ok2 = { label: "B", eT: 12, tT: 120, nT: 60, eC: 20, tC: 118, nC: 59, phi: 0.5 };
function refused(rows, re) {
  const r = E.analyse(rows);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => re.test(e)), r.errors.join(" | "));
  assert.equal(r.poisson, undefined);
}

test("person-time 0 is refused", () => refused([{ ...ok, tT: 0 }, ok2], /person-time/));
test("negative count is refused", () => refused([{ ...ok, eC: -3 }, ok2], /whole numbers/));
test("non-integer count is refused (R escalc returns a number)", () => refused([{ ...ok, eT: 2.5 }, ok2], /whole numbers/));
test("phi without patient numbers is refused", () => refused([{ ...ok, nT: null }, ok2], /phi needs/));
test("negative phi is refused", () => refused([{ ...ok, phi: -0.2 }, ok2], /phi must be/));
test("inverted reported CI is refused", () => refused([{ ...ok, phi: null, rr: 0.8, lo: 0.9, hi: 0.7 }, ok2], /lower < rr < upper/));
test("incomplete reported CI is refused", () => refused([{ ...ok, phi: null, rr: 0.8, lo: 0.6, hi: null }, ok2], /all three/));
test("no studies", () => refused([], /no studies/));

test("k = 1 after dropping a double-zero study: pooling refused, per-study kept", () => {
  const r = E.analyse([ok, { ...ok2, eT: 0, eC: 0 }]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.dropped00, ["B"]);
  assert.equal(r.poisson.ok, false);
  assert.match(r.poisson.error, /at least 2 studies/);
  assert.equal(r.studies.length, 1);
  assert.equal(r.cmel.ok, false);
});

test("separation: one-stage refused with a reason, two-stage keeps the 0.5 correction", () => {
  const rows = [{ label: "a", eT: 0, tT: 100, nT: 50, eC: 5, tC: 100, nC: 50 }, { label: "b", eT: 0, tT: 100, nT: 50, eC: 6, tC: 100, nC: 50 }];
  const r = E.analyse(rows);
  assert.equal(r.cmel.ok, false);
  assert.match(r.cmel.error, /separation/);
  assert.equal(r.cmel.mu, undefined);
  assert.equal(r.poisson.ok, true);
});

test("text parser refuses malformed rows by line and accepts NA / blanks", () => {
  const p = E.parseText("label, eT, tT, nT, eC, tC, nC, phi\nA, 3, 10, NA, 4, 12, , \nB, x, 1, 1, 1, 1, 1\nC, 1, 2, 3\n");
  assert.equal(p.rows.length, 1);
  assert.equal(p.rows[0].nT, null);
  assert.equal(p.rows[0].phi, null);
  assert.equal(p.errors.length, 2);
  assert.match(p.errors[0], /line 3/);
  assert.match(p.errors[1], /line 4/);
});
