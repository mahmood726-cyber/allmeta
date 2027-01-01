import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const N = require('../../../../shared/nma-multiarm-v1.js');
const reference = JSON.parse(readFileSync(new URL('./h003-nma-dl-reference.json', import.meta.url), 'utf8'));
const array = v => Array.isArray(v) ? v : [v];
const near = (got, want, label, tol=1e-6) => assert.ok(Number.isFinite(got) && Math.abs(got-want) <= tol, `${label}: ${got} vs R ${want}`);

test('H003 oracle was generated with R 4.6.0', () => assert.match(reference.provenance.R, /^R version 4\.6\.0 /));
for (const c of reference.cases) {
  test(`H003 DL vs independent R: ${c.id}`, () => {
    const r = N.fit(c.rows, {ref:'A',model:'re',method:'DL'});
    assert.equal(r.ok,true,r.error);
    near(r.tau2,c.expected.tau2,'tau2'); near(r.Q,c.expected.Q,'Q');
    assert.equal(r.df,c.expected.df);
    r.d.forEach((d,i) => { near(d,array(c.expected.d)[i],`d[${i}]`); near(Math.sqrt(r.cov[i][i]),array(c.expected.se)[i],`SE[${i}]`); });
    const built = N.buildStudies(c.rows), asm = N.assemble(built.studies,r.treatments,'A');
    const g = N.gls(asm.X,asm.y,asm.V);
    near(N.generalisedDL(asm.X,asm.y,asm.V,g,asm.blocks).C,c.expected.C,'DL denominator');
  });
  test(`H003 fixed-effect control: ${c.id}`, () => {
    const r=N.fit(c.rows,{ref:'A',model:'fe'});
    assert.equal(r.ok,true,r.error); assert.equal(r.tau2,0);
    r.d.forEach((d,i) => {near(d,array(c.fe.d)[i],`FE d[${i}]`);near(Math.sqrt(r.cov[i][i]),array(c.fe.se)[i],`FE SE[${i}]`);});
  });
}
test('H003 REML remains the two-study closed-form estimate (iterative 1e-4)', () => {
  const c=reference.cases[0], r=N.fit(c.rows,{ref:'A',model:'re',method:'REML'});
  assert.equal(r.ok,true,r.error);
  near(r.tau2,c.expected.tau2,'REML tau2',1e-4);
  near(r.d[0],array(c.expected.d)[0],'REML effect',1e-4);
  near(Math.sqrt(r.cov[0][0]),array(c.expected.se)[0],'REML SE',1e-4);
});
test('H003 ML still agrees with independent R profiling (iterative 1e-4)', () => {
  const c=reference.cases[0], r=N.fit(c.rows,{ref:'A',model:'re',method:'ML'}), e=reference.dominantML;
  assert.equal(r.ok,true,r.error);
  near(r.tau2,e.tau2,'ML tau2',1e-4);near(r.d[0],e.d,'ML effect',1e-4);
  near(Math.sqrt(r.cov[0][0]),e.se,'ML SE',1e-4);
});

// Two very precise studies beside ordinary ones. For two treatments the DL estimate has a closed form without subtraction:
// C = 2 sum(i<j) w_i w_j / sum(w), Q = sum(i<j) w_i w_j (y_i - y_j)^2 / sum(w).
for (const e of [1e-6, 1e-12, 1e-14, 1e-20]) for (const [y, v] of [[[0, .5, 10], [e, 2 * e, 1]], [[0, 10, .5, 4], [e, 1, 3 * e, 2]]]) {
  test(`H003 two precise studies (variance ${e}) among ${y.length}: DL equals the closed form`, () => {
    const w = v.map(x => 1 / x), sw = w.reduce((a, b) => a + b, 0);
    let C = 0, Q = 0;
    for (let i = 0; i < y.length; i++) for (let j = 0; j < i; j++) { C += 2 * w[i] * (w[j] / sw); Q += w[i] * (w[j] / sw) * (y[i] - y[j]) ** 2; }
    const r = N.fit(y.map((est, i) => ({ study: 's' + i, t1: 'A', t2: 'B', est, se: Math.sqrt(v[i]) })), { ref: 'A', model: 're', method: 'DL' });
    assert.equal(r.ok, true, r.error);
    near(r.tau2, Math.max(0, (Q - (y.length - 1)) / C), 'tau2');
  });
}
