import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js');
const M=require('../../../../shared/analyse-moderators.js');
const ref=JSON.parse(readFileSync(new URL('./analyse-moderators-r-validation.json',import.meta.url)));
const close=(a,b,name)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-6,`${name}: ${a} vs ${b}`);
const fx=c=>({scale:'identity',studies:c.yi.map((yi,i)=>({yi,vi:c.vi[i],label:`Study ${i+1}`,row:i+1}))});
// Equal vi: residual REML is max(0, OLS SSE/(k-2) - vi).
// Removing the exact linear trend leaves [.2,-.3,.4,-.4,.1];
// its centered SSE is .46 and slope is -.03, hence SSE=.46-10*.03^2=.451.
for (const [name, scale, shift] of [['original',1,0],['shifted',1,1e7],['small',1e-4,0],['large',1e4,0],['negative',-2,1e7]]) {
  test(`REML resolves positive residual variance under a large trend: ${name}`,()=>{
    const c={x:[1,2,3,4,5],yi:[1000000.2,1999999.7,3000000.4,3999999.6,5000000.1].map(y=>scale*y+shift),vi:Array(5).fill(.01*scale*scale)};
    const r=M.metaReg(fx(c),s=>c.x[s.row-1]);
    assert.equal(r.ok,true,r.error);
    close(r.tau2/(scale*scale),.451/3-.01,'closed-form residual tau2 (original units)');
  });
}
test('large-trend residual tau2 agrees with native metafor on affine-equivalent outcomes',()=>{
  const c=ref.largeTrend;
  close(M.metaReg(fx(c),s=>c.x[s.row-1]).tau2,c.tau2,'native metafor residual tau2');
  close(c.tau2,.451/3-.01,'metafor versus closed form');
});
for(const c of ref.cases) {
  test(`${c.id}: one-moderator REML/KH agrees with fresh metafor`,()=>{
    const r=M.metaReg(fx(c),s=>c.x[s.row-1]); assert.equal(r.ok,c.reg.ok,r.error);
    if(!r.ok) {assert.match(r.error,new RegExp(c.reg.reason,'i'));return;}
    for(const key of ['k','slope','se','t','p','ciLo','ciHi','intercept','seIntercept','tau2','tau2None','R2','QE','QEp','QM','df']) close(r[key],c.reg[key],key);
    assert.match(r.note,/observational/i); if(r.k<10) assert.match(r.note,/low power/i);
  });
  test(`${c.id}: separate subgroup fits and normal-theory Q-between agree with metafor`,()=>{
    const r=M.subgroups(fx(c),s=>c.group[s.row-1]); assert.equal(r.ok,c.sub.ok,r.error);
    if(!r.ok) {assert.ok(r.error);return;}
    for(const key of ['Qb','df','p']) close(r[key],c.sub[key],key);
    for(const g of c.sub.groups) {const got=r.groups.find(q=>q.name===g.name);for(const key of ['k','mu','ciLo','ciHi','tau2','I2','seZ']) close(got[key],g[key],g.name+':'+key);}
    assert.match(r.note,/observational/i);
  });
}
test('columns preserve explicit mappings and offer missing/constant candidates for honest refusals',()=>{
  const t=A.parseTable('study,g,yi,sei,year,constant,sparse\nA,low,.1,.1,2001,5,2\nB,high,.3,.2,2002,5,NA\nC,low,.2,.1,2003,5,\nD,high,.4,.3,2004,5,4');
  const d=A.detect(t); assert.equal(d.mapping.est,2);
  const cols=M.extraColumns(t,d); assert.deepEqual(cols.map(c=>c.name),['g','year','constant','sparse']);
  assert.equal(cols.find(c=>c.name==='sparse').kind,'numeric');
  const manual=A.parseTable('# columns: kind="effect" label="study" est="g" se="sei" scale="difference"\n'+t.headers.join(',')+'\n'+t.rows.map(r=>r.join(',')).join('\n'));
  assert.ok(!M.extraColumns(manual,A.detect(manual)).some(c=>c.name==='g'));
});
test('missing numeric markers never become zero; subgroup keys are safe',()=>{
  const c=ref.cases[0], f=fx(c);
  for(const marker of [null,undefined,'','NA','N/A','.','-']) assert.equal(M.metaReg(f,()=>marker).ok,false);
  const g=M.subgroups(f,s=>s.row<7?'__proto__':'constructor'); assert.equal(g.ok,true);assert.equal(g.groups.length,2);
});
test('BCG example cells including latitude match the R source; existing pooled result is unchanged',()=>{
  const EX=require('../../../../analyse-my-data/examples.js');
  const t=A.parseTable(EX['binary-bcg-latitude'].text),d=A.detect(t);
  assert.deepEqual(t.rows.map(r=>r.slice(1).map(Number)),ref.bcgRows);
  const old=A.parseTable(EX['binary-bcg'].text);
  assert.deepEqual(A.analyse(A.toEffects(t,d,{measure:'RR'})),A.analyse(A.toEffects(old,A.detect(old),{measure:'RR'})));
});
test('R download appends moderator fits in a local scope and adds nothing to the R check',()=>{
  const c=ref.cases[0],t=A.parseTable('study,yi,sei,latitude\n'+c.yi.map((y,i)=>`S${i},${y},${Math.sqrt(c.vi[i])},${c.x[i]}`).join('\n'));
  const d=A.detect(t),f=A.toEffects(t,d),a=A.analyse(f),script=A.rScript(t,d,f,a),check=A.rCheckScript(t,d,f,a);
  assert.match(script,/local\(\{/);assert.match(script,/mods\s*=\s*~x/);assert.match(script,/observational/i);
  assert.match(check,/chk\('pooled \(analysis scale\)', as.numeric\(res\$b\)/);
  // Only the main analysis is checked, whichever of its numbers the check script lists; never a moderator number.
  const names=[...check.matchAll(/chk\('([^']*)'/g)].map(m=>m[1]),needed=['pooled (analysis scale)','CI lower','CI upper','tau2','I2 (%)'];
  assert.deepEqual(needed.filter(n=>!names.includes(n)),[]);
  assert.deepEqual(names.filter(n=>![...needed,'SE','PI lower','PI upper'].includes(n)),[]);
});

test('a group column is not lost to an unused treatment-role guess in pairwise data',()=>{
  const t=A.parseTable('study,yi,sei,group\nA,.1,.1,a\nB,.2,.1,b\nC,.3,.1,a\nD,.4,.1,b');
  assert.deepEqual(M.extraColumns(t,A.detect(t)).map(c=>c.name),['group']);
});

test('effect/SE tables never offer mapped confidence limits as moderators',()=>{
  const t=A.parseTable('study,yi,sei,lower,upper\nA,.1,.1,-.096,.296\nB,.3,.2,-.092,.692\nC,.2,.1,.004,.396\nD,.4,.3,-.188,.988');
  const d=A.detect(t);
  assert.equal(d.type,'effect-se');
  assert.equal(d.mapping.lo,3); assert.equal(d.mapping.hi,4);
  assert.deepEqual(M.extraColumns(t,d),[]);
  assert.equal(M.rScript(t,d,A.toEffects(t,d)),'');
});

test('mapped outcome, uncertainty and count roles are excluded regardless of input type',()=>{
  const roles=['est','se','vi','lo','hi','n','events','total','ev1','n1','ev0','n0','m1','sd1','m0','sd0','r','mean','sd','tp','fp','fn','tn'];
  const t={headers:['study',...roles,'year','group'],rows:['A','B','C','D'].map((s,i)=>[s,...roles.map(()=>String(i+1)),String(2000+i),i%2?'a':'b'])};
  const mapping={label:0,year:roles.length+1,treat:roles.length+2};
  roles.forEach((r,i)=>mapping[r]=i+1);
  for(const type of ['effect-se','effect-ci','binary','continuous','correlation','proportion'])
    assert.deepEqual(M.extraColumns(t,{type,mapping}).map(c=>c.name),['year','group'],type);
});
