import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import NM from '../../../../shared/nma-multiarm-v1.js';

const reference = JSON.parse(readFileSync(new URL('./h019-nma-conditioning.json', import.meta.url)));
const near = (got, want) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-6, `${got} versus ${want}`);
const refused = result => {
  assert.equal(result.ok, false, 'Unresolved ill-conditioned GLS must not return a fitted number');
  assert.match(result.error, /ill-conditioned.*precision/i);
  for (const key of ['d', 'cov', 'common', 'random', 'tau2', 'Q']) assert.equal(result[key], undefined, key);
};

for (const c of reference.cases) {
  if (c.a === 1e12) {
    test(`H019: ${c.k} ill-conditioned three-arm studies explicitly refuse, with exact oracle retained`, () => {
      // Independent reference records the answer that the old inversion failed to retain.
      near(c.commonSE[0], Math.sqrt((1e12 + 1) / c.k));
      if (c.k === 1) assert.equal(c.commonVariance[0], 1000000000001);
      for (const rows of [c.rows, [...c.rows].reverse(), c.rows.map(r => ({...r,t1:r.t2,t2:r.t1,est:-r.est}))]) {
        for (const ref of ['A','B','C']) for (const model of ['fe','re']) for (const method of ['DL','REML','ML']) {
          refused(NM.fit(rows,{ref,model,method}));
        }
        refused(NM.analyse(rows));
      }
    });
  } else {
    test(`H019 control: k=${c.k}, arm variance=${c.a}, keeps the independent closed-form results`, () => {
      for (const model of ['fe','re']) {
        const f = NM.fit(c.rows,{ref:'A',model,method:'DL'});
        assert.equal(f.ok,true,f.error);
        f.d.forEach((d,i) => near(d,c.mean[i]));
        f.cov.forEach((row,i) => near(Math.sqrt(row[i]),(model === 'fe' ? c.commonSE : c.randomSE)[i]));
        near(f.Q,c.Q); near(f.tau2,model === 'fe' ? 0 : c.tau2);
      }
    });
  }
}

test('H019: conditioning refusal is invariant to outcome units', () => {
  const c = reference.cases.find(c => c.k === 1 && c.a === 1e12);
  for (const scale of [1e-9,1,1e9]) refused(NM.fit(c.rows.map(r => ({...r,est:r.est*scale,se:r.se*scale}))));
});

test('H019 control: unequal diagonal variances alone do not trigger a conditioning refusal', () => {
  const f = NM.fit([{study:'ab',t1:'A',t2:'B',est:2,se:1e6}, {study:'ac',t1:'A',t2:'C',est:4,se:1}],{model:'fe'});
  assert.equal(f.ok,true,f.error);
  near(f.d[0],2); near(f.d[1],4); near(Math.sqrt(f.cov[0][0]),1e6); near(Math.sqrt(f.cov[1][1]),1);
});
