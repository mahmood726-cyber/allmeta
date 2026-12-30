// H009: synthetic dominant-weight inputs, independently derived in the sibling R script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const cross = require('../../../../shared/cross-design.js');
const network = require('../../../../shared/multi-outcome-nma.js');
const ref = JSON.parse(readFileSync(new URL('./h009-dominant-weight-reference.json', import.meta.url), 'utf8'));
const near = (got, want, label) => assert.ok(Number.isFinite(got) && Math.abs(got-want) <= 1e-6, `${label}: ${got} vs ${want}`);

test('H009 cross-design: positive generalized-Q tau2 survives a dominant weight', () => {
  for (const c of ref.cross) for (const reverse of [false, true]) {
    const rows = c.y.map((yi,i) => ({ yi, vi:c.v[i], design:i ? 'obs' : 'rct' }));
    if (reverse) rows.reverse();
    const r = cross.fit_powerPrior(rows, c.a[1]);
    for (const [key, expected] of [['tau2',c.tau2],['mu',c.mu],['sePost',c.se],['ci_lo',c.lo],['ci_hi',c.hi]]) near(r[key],expected,key);
  }
});

test('H009 multi-outcome NMA: exact two-study tau2, both effects, SEs and CIs', () => {
  const c = ref.network;
  for (const reverse of [false, true]) {
    const studies = c.y.map((yi,i) => ({ id:'s'+i, contrasts:[{ trtA:'A', trtB:'B',
      outcomes:[{yi,sei:Math.sqrt(c.v[i])},{yi:-yi,sei:Math.sqrt(c.v[i])}] }] }));
    if (reverse) studies.reverse();
    const r = network.fit(studies,['A','B'],{K:2});
    assert.equal(r.ok,true);
    for (let k=0;k<2;k++) {
      near(r.taus[k]**2,c.tau2,'tau2');
      near(r.effects[k].B.estimate,k ? -c.mu : c.mu,'effect');
      near(r.effects[k].B.se,c.se,'SE');
      near(r.effects[k].B.ci_lo,k ? -c.hi : c.lo,'CI low');
      near(r.effects[k].B.ci_hi,k ? -c.lo : c.hi,'CI high');
      assert.equal(r.tauEstimable[k],true);
    }
    assert.equal(r.Sigma_RE_outcomes[0][1],0);
  }
});

test('H009 network denominator is stable with multiple basic effects and a changed reference', () => {
  const c=ref.star;
  for (const indices of [[[0,1],[0,1],[0,2],[0,2]], [[1,0],[1,0],[1,2],[1,2]]]) {
    const rows=c.y.map((yi,i) => ({ yi,vi:c.v[i],iA:indices[i][0],iB:indices[i][1] }));
    for (const input of [rows,rows.slice().reverse()]) {
      const why=[];
      const tau=network._tau2_DL_perOutcome([input],2,[],why)[0];
      near(tau*tau,c.tau2,'star tau2'); assert.equal(why[0],null);
    }
  }
});

test('a numerically undefined weighted moment is refused, never substituted with tau2 = 0', () => {
  const rows=[{yi:0,vi:1e-310,design:'rct'},{yi:10,vi:1,design:'obs'}];
  const r=cross.fit_powerPrior(rows,.5);
  for(const key of ['mu','sePost','ci_lo','ci_hi','tau2']) assert.equal(r[key],null,key);
  assert.match(r.warning,/heterogeneity could not be calculated/);
  const nr=rows.map(r=>({yi:r.yi,vi:r.vi,iA:0,iB:1}));
  assert.throws(()=>network._tau2_DL_perOutcome([nr],1),/heterogeneity could not be calculated/);
});
