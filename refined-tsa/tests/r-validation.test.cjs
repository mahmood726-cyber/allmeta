"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../refined-tsa.js");
const ref = require("./fixtures/repair-r.json");
const close = (a, b, tol=1e-8) => assert.ok(Math.abs(a-b) <= tol*Math.max(1,Math.abs(b)), `${a} vs R ${b}`);
for (const ca of require("./cases.cjs")) {
  test(`displayed ${ca.id} results match R (metafor, meta and independent integration)`, () => {
    const r = T.analyse(ca.rows, ca.opts), expected = ref.cases[ca.id];
    assert.equal(r.RIS, expected.RIS);
    r.looks.forEach((l,i) => {
      const e = expected.looks[i];
      close(l.est,e.est); close(l.z,e.z); close(l.tau2,e.tau2);
      const naive = !r.fixed && l.seRandom !== null ? l.naiveRandom : l.naiveFixed;
      naive.forEach((x,j) => close(x,e.naive[j]));
      if (e.pi) { close(l.pi.lo,e.pi[0]); close(l.pi.hi,e.pi[1]); }
      if (e.upper != null) {
        close(l.upper,e.upper,1e-6);
        const tsa = !r.fixed && l.seRandom !== null ? l.tsaRandom : l.tsaFixed;
        tsa.forEach((x,j) => close(x,e.tsa[j],1e-6));
      }
    });
  });
}

test("requested trial order is applied in allmeta, while RTSA retains input order", () => {
  const rows = T.parseText("B,20,100,20,100\nA,10,100,20,100\nC,14,100,20,100");
  rows.forEach((r,i) => { r.order = [2,1,3][i]; });
  const opts = {mc:.8,pC:.2,fixed:true};
  assert.deepEqual(T.analyse(rows,{...opts,profile:"allmeta"}).looks.map(l=>l.study),["A","B","C"]);
  assert.deepEqual(T.analyse(rows,{...opts,profile:"rtsa"}).looks.map(l=>l.study),["B","A","C"]);
});

test("MH variance remains finite with synthetic counts exceeding 32-bit products", () => {
  const rows = T.parseText("Large A,1000,100000,2000,100000\nLarge B,1500,100000,3000,100000");
  const p = T.metaPrepare(rows,{outcome:"RR",profile:"allmeta"});
  // Balanced arms: MH RR = total intervention events / total control events.
  assert.equal(p.mhPe,0.5);
  close(p.mhVar,0.0005896,1e-14); // independently evaluated in r-check.R
});
