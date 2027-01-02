import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const A = require('../../../../shared/ia2-heterogeneity-lnor.js');
const base = new URL('../../../../validation/ia2-heterogeneity-lnor/', import.meta.url);
function csv(name) {
  const [header, ...rows] = readFileSync(new URL(name, base), 'utf8').trim().split(/\r?\n/);
  const keys = header.split(',');
  return rows.map(row => Object.fromEntries(row.split(',').map((x,i) =>
    [keys[i], ['study','case','method'].includes(keys[i]) ? x : Number(x)])));
}
const table = csv('table1.csv');
const refs = csv('reference.csv');
const inputs = csv('reference-inputs.csv');
const studies = csv('study-reference.csv');
const close = (a,b,label,tol=1e-10) => assert.ok(Number.isFinite(a) && Math.abs(a-b) <= tol,
  `${label}: ${a} versus ${b}, tolerance ${tol}`);
const round = (x,d=2) => Number(x.toFixed(d));
const binary = A.fromCounts(table);
// Wald summaries ONLY for comparing Figure 5; the library exports no intervals.
function forest(y,v,tau=0) {
  const w = v.map(x => 1/(x+tau));
  const mu = y.reduce((s,x,i) => s+w[i]*x,0)/w.reduce((a,b)=>a+b,0);
  const se = Math.sqrt(1/w.reduce((a,b)=>a+b,0));
  return [mu,mu-1.959963984540054*se,mu+1.959963984540054*se];
}

test('Table 1 fixture matches all five published rows, including study labels', () => {
  assert.deepEqual(table.map(s => [s.study,s.nT,s.meanT,s.sdT,s.eventsT,s.nC,s.meanC,s.sdC,s.eventsC]), [
    ['Almeida(2005)',7,9.14,4.02,4,9,8.14,4.54,6],
    ['Atkinson(2014)',113,23.7,11.27,71,103,24.3,11.27,64],
    ['Emslie(1997)',48,20.1,13.19,27,48,10.5,14.84,16],
    ['Emslie(2014)',112,22.6,13.44,68,117,21.6,13.74,70],
    ['Weihs(2018)',110,24.8,12.27,86,112,23.1,12.49,70]
  ]);
});

test('paper printed binary PM tau2=0.088 and IA2=0.026 (section 4.3)', () => {
  const result = A.estimate(binary.yi,binary.vi);
  assert.equal(round(result.tau2,3),0.088);
  assert.equal(round(result.ia2,3),0.026);
  assert.equal(result.k,5);
  assert.equal(result.method,'PM');
});

test('paper printed plug-in examples and simulation population values', () => {
  for (const [tau,value] of [[0.088,0.026],[0.138,0.040],[0.3,0.084],[3,0.477]]) {
    assert.equal(round(A.fromTau2(tau),3),value);
  }
  // These check arithmetic on printed SMD tau2, not an assumed SMD estimator.
  for (const tau of [0.042,0.0421]) {
    assert.equal(round(A.fromTau2(tau*Math.PI**2/3),3),0.040);
  }
});

test('Figure 5: all 18 binary lnOR numbers match at printed precision', () => {
  const expected = [[-.41,-2.45,1.63],[.03,-.52,.58],[.94,.12,1.77],
    [.04,-.49,.57],[.77,.17,1.36],[.35,-.06,.77]];
  const actual = binary.yi.map((y,i) => forest([y],[binary.vi[i]]));
  actual.push(forest(binary.yi,binary.vi,A.estimate(binary.yi,binary.vi).tau2));
  assert.deepEqual(actual.map(row=>row.map(x=>round(x))),expected);
});

test('binary effect sizes and variances agree with independent R from the counts', () => {
  for (let i=0;i<studies.length;i++) {
    close(binary.yi[i],studies[i].yi,`study ${i} yi`);
    close(binary.vi[i],studies[i].vi,`study ${i} vi`);
  }
});

test('independent R fixture has 16 cases: 8 datasets times PM/DL', () => {
  assert.equal(refs.length,16);
  assert.equal(new Set(refs.map(r=>r.case)).size,8);
  assert.equal(new Set(refs.map(r=>`${r.case}:${r.method}`)).size,16);
});
for (const ref of refs) {
  test(`independent R: ${ref.case} / ${ref.method}`, () => {
    const set = inputs.filter(s=>s.case===ref.case);
    const r = A.estimate(set.map(s=>s.yi),set.map(s=>s.vi),{method:ref.method});
    assert.equal(r.k,ref.k);
    for (const key of ['tau2','ia2','Q','mu']) close(r[key],ref[key],key,1e-10);
    if (ref.case==='tiny_scale') close(r.tau2,ref.tau2,'tiny-scale tau2',1e-18);
  });
}

test('SMD-to-lnOR scales estimates and variances, with disclosed paper discrepancies', () => {
  const smd = studies.map(s=>s.g), v = studies.map(s=>s.vg);
  const c = A.fromSmd(smd,v), r = A.estimate(c.yi,c.vi);
  const converted = inputs.filter(s=>s.case==='table1_converted_sensitivity');
  c.yi.forEach((y,i)=>close(y,converted[i].yi,'converted effect'));
  c.vi.forEach((x,i)=>close(x,converted[i].vi,'converted variance'));
  const smdTau = r.tau2/(Math.PI**2/3);
  assert.equal(round(smdTau,3),.042);
  assert.equal(round(smdTau,4),.0421);
  assert.equal(round(r.ia2,3),.040);
  close(r.ia2,smdTau/(smdTau+1),'scale invariance');
  // NOT a match: paper prints .138; this disclosed convention rounds to .139.
  assert.equal(round(r.tau2,3),.139);
  assert.notEqual(round(r.tau2,3),.138);
  console.log(`Paper discrepancy: converted tau2 printed 0.138; recomputed ${r.tau2}`);
});

test('Figure 5 SMD/conversion sensitivity: report every printed number and mismatch', () => {
  const smd = studies.map(s=>s.g), v = studies.map(s=>s.vg);
  const c = A.fromSmd(smd,v), r = A.estimate(c.yi,c.vi);
  const sActual = smd.map((y,i)=>forest([y],[v[i]]));
  sActual.push(forest(smd,v,r.tau2/(Math.PI**2/3)));
  const cActual = c.yi.map((y,i)=>forest([y],[c.vi[i]]));
  cActual.push(forest(c.yi,c.vi,r.tau2));
  const sPrinted = [[.22,-.77,1.21],[-.05,-.32,.21],[.68,.27,1.09],
    [.07,-.19,.33],[.14,-.13,.40],[.17,-.07,.42]];
  const cPrinted = [[.40,-1.40,2.19],[-.10,-.58,.39],[1.23,.18,1.98],
    [.13,-.34,.60],[.25,-.23,.73],[.31,-.13,.76]];
  const mismatches = [];
  for (const [label,actual,printed] of [['SMD',sActual,sPrinted],['clnOR',cActual,cPrinted]]) {
    for (let i=0;i<6;i++) for (let j=0;j<3;j++) {
      const value=round(actual[i][j]);
      if(value!==printed[i][j]) mismatches.push(`${label} row ${i+1} column ${j+1}: ${printed[i][j]} -> ${value}`);
    }
  }
  console.log('Figure 5 sensitivity discrepancies:',mismatches);
  assert.deepEqual(mismatches,['clnOR row 3 column 2: 0.18 -> 0.48']);
});

test('population transform boundaries, monotonicity, and fraction units', () => {
  assert.equal(A.fromTau2(0),0);
  assert.equal(A.fromTau2(A.POPULATION_VARIANCE),.5);
  assert.equal(A.POPULATION_VARIANCE,Math.PI**2/3);
  let last=-1;
  for(const t of [0,1e-8,.1,1,10,100,Number.MAX_VALUE]) {
    const x=A.fromTau2(t); assert.ok(x>last && x<=1); last=x;
  }
});

test('location, sign, order invariance and no input mutation', () => {
  for(const method of ['PM','DL']) {
    const y=Object.freeze([-.7,.1,1.8,.4]),v=Object.freeze([.01,.2,.6,.08]);
    const r=A.estimate(y,v,{method});
    close(A.estimate(y.map(x=>x+37),v,{method}).ia2,r.ia2,'location');
    close(A.estimate(y.map(x=>-x),v,{method}).ia2,r.ia2,'sign');
    close(A.estimate([...y].reverse(),[...v].reverse(),{method}).ia2,r.ia2,'order');
  }
});

test('population invariance does not imply finite-sample estimator invariance', () => {
  const y=[-1,1];
  close(A.estimate(y,[.2,.2]).tau2,1.8,'two-study solution');
  close(A.estimate(y,[.1,.1]).tau2,1.9,'more precision changes estimator');
  assert.notEqual(A.estimate(y,[.2,.2]).ia2,A.estimate(y,[.1,.1]).ia2);
});

test('Q=0 and Q below degrees of freedom give zero without 0/0', () => {
  for(const method of ['PM','DL']) {
    for(const y of [[1,1,1],[0,.1,-.1]]) {
      const r=A.estimate(y,[1,2,3],{method});
      assert.equal(r.tau2,0); assert.equal(r.ia2,0);
    }
  }
});

test('malformed arrays, k<2, sparse/nonfinite inputs and invalid variances are refused', () => {
  for(const [y,v] of [[[],[]],[[1],[1]]]) assert.throws(()=>A.estimate(y,v),/at least 2/);
  for(const [y,v] of [[null,[1,1]],[[1,2],[1]],['12',[1,1]]]) {
    assert.throws(()=>A.estimate(y,v),/arrays of equal length/);
  }
  for(const bad of [NaN,Infinity,-Infinity,'1',null,undefined]) {
    assert.throws(()=>A.estimate([bad,1],[1,1]),/finite number/);
    assert.throws(()=>A.estimate([0,1],[1,bad]),/finite number/);
    assert.throws(()=>A.fromTau2(bad),/finite number/);
  }
  assert.throws(()=>A.estimate(new Array(2),[1,1]),/finite number/);
  for(const bad of [0,-1]) assert.throws(()=>A.estimate([0,1],[1,bad]),/positive/);
  assert.throws(()=>A.fromTau2(-1),/nonnegative/);
});

test('unsupported options, scale labels and overflowing arithmetic fail closed', () => {
  for(const options of [null,[],false,{scale:'RR'},{method:'REML'},{method:''}]) {
    assert.throws(()=>A.estimate([0,1],[1,1],options),/method/);
  }
  for(const [y,v] of [[[0,1],[Number.MIN_VALUE,1]],[[-1e308,1e308],[1,1]],[[0,1e200],[1,1]]]) {
    assert.throws(()=>A.estimate(y,v),/numerical range/);
  }
  assert.throws(()=>A.fromSmd([1],[Number.MAX_VALUE]),/numerical range/);
});

test('arm counts reject zeros, nonintegers, unsafe integers, missing and impossible counts', () => {
  const s={eventsT:4,nT:7,eventsC:6,nC:9};
  for(const rows of [[],null,[null],new Array(1)]) assert.throws(()=>A.fromCounts(rows),/array|arm counts/);
  for(const value of [-1,1.5,NaN,Infinity,'4',undefined,Number.MAX_SAFE_INTEGER+1]) {
    assert.throws(()=>A.fromCounts([{...s,eventsT:value}]),/safe integer/);
  }
  for(const change of [{eventsT:8},{nT:0}]) assert.throws(()=>A.fromCounts([{...s,...change}]),/totals/);
  for(const change of [{eventsT:0},{eventsT:7},{eventsC:0},{eventsC:9}]) {
    assert.throws(()=>A.fromCounts([{...s,...change}]),/zero cells/);
  }
  const frozen=Object.freeze(s); A.fromCounts(Object.freeze([frozen]));
});

test('browser export works without DOM/network and missing dependency is explicit', () => {
  const source=readFileSync(new URL('../../../../shared/ia2-heterogeneity-lnor.js',import.meta.url),'utf8');
  const box={}; vm.runInNewContext(source,box);
  close(box.AlmIA2LnOR.fromTau2(.088),A.fromTau2(.088),'browser transform');
  assert.throws(()=>box.AlmIA2LnOR.estimate([0,1],[1,1]),/ma-core.js is required/);
  const ready={AlmMaCore:require('../../../../shared/ma-core.js')};
  vm.runInNewContext(source,ready);
  close(ready.AlmIA2LnOR.estimate(binary.yi,binary.vi).ia2,A.estimate(binary.yi,binary.vi).ia2,'browser estimate');
});
