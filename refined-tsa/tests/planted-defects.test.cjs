// The draft's six mutations, checked on synthetic inputs and data-free R probes.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname,"../refined-tsa.js"),"utf8");
const probes = require("./fixtures/oracle.json").probes;
const cases = require("./cases.cjs");
const references = require("./fixtures/repair-r.json").cases;
function load(src) { const mod = {exports:{}}; new Function("module","globalThis",src)(mod,{}); return mod.exports; }
const near = (a,b,tol=1e-6) => assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
function boundary(id) {
  return T => {
    const p = probes.find(p=>p.id===id), s=p.spec;
    const d = T.design({timing:s.timing,alpha:s.alpha,beta:s.beta,side:s.side,futility:s.futility,convention:"per-side",esAlpha:s.es_alpha,esBeta:s.es_beta});
    near(d.root,p.exact.root);
    d.upper.forEach((b,i)=>near(b,p.exact.upper[i]));
  };
}
const plants = [
  ["PI normal quantile", "var tq = qt(1 - (1 - conf) / 2, df), half", "var tq = qnorm(1 - (1 - conf) / 2), half",
    T=>{const c=cases[0],s=T.synthesize(T.metaPrepare(c.rows,c.opts),{profile:"allmeta",re:"REML"});near(s.pi.lo,references.example.looks.at(-1).pi[0]);}],
  ["RIS missing arm", "var raw = 2 * zs * zs * 2 * varMc", "var raw = zs * zs * 2 * varMc",
    T=>assert.equal(T.risFixed({outcome:"RR",mc:.8,pC:.2}).NF,3878)],
  ["per-side replaced by total", 'return convention === "per-side" ? spendCum(fam, alpha / 2, t, param) : spendCum(fam, alpha, t, param) / 2;',
    'return spendCum(fam, alpha, t, param) / 2;', boundary("B04")],
  ["D2 replaced by I2", "ris.NR_D2_full = Math.ceil(rf.NF / (1 - ris.D2));", "ris.NR_D2_full = Math.ceil(rf.NF / (1 - syn.I2));",
    T=>assert.equal(T.analyse(cases[1].rows,cases[1].opts).RIS,references["positive-maxima"].RIS)],
  ["one-sided futility drift", "var delta = Math.abs(qnorm(alpha / side) + qnorm(beta));", "var delta = Math.abs(qnorm(alpha) + qnorm(beta));", boundary("B16")],
  ["binding ignores futility", "var bNew = efficacyBounds(t, inc, side, lb);", "var bNew = efficacyBounds(t, inc, side, null);", boundary("B20")],
];
for (const [name,from,to,check] of plants) test(`planted defect detected: ${name}`,()=>{
  assert.ok(source.includes(from),"mutation site exists");
  check(load(source));
  assert.throws(()=>check(load(source.split(from).join(to))));
});
