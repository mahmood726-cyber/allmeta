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
