import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js'), EX=require('../../../../analyse-my-data/examples.js'); globalThis.AlmMaCore=require('../../../../shared/ma-core.js');
const M=require('../../../../shared/analyse-moderators.js');
const fxOf=()=>{const t=A.parseTable(EX['binary-bcg-latitude'].text),d=A.detect(t);return {t,d,fx:A.toEffects(t,d,{measure:'RR'})};};
const close=(a,b,tol,what)=>assert.ok(Math.abs(a-b)<=tol,what+': '+a+' vs '+b);
// Reference: R 4.x metafor 4.8-0 (WebR) on dat.bcg, RR, REML threshold 1e-10, test="knha"
test('the latitude example is still recognised as binary data and its extra columns are found',()=>{
  const {t,d}=fxOf(); assert.equal(d.type,'binary'); const c=M.extraColumns(t,d); assert.deepEqual(c.map(x=>[x.name,x.kind]),[['latitude','numeric']]);
});
test('meta-regression on latitude equals metafor rma(mods=~ablat, test="knha")',()=>{
  const {t,fx}=fxOf(), r=M.metaReg(fx,s=>M._num(t.rows[s.row-1][5]));
  close(r.slope,-0.0291017250,1e-8,'slope'); close(r.se,0.0082014174,1e-8,'se'); close(r.ciLo,-0.0471529230,1e-7,'lo'); close(r.ciHi,-0.0110505270,1e-7,'hi');
  close(r.t,-3.5483774998,1e-6,'t'); close(r.p,0.0045650515,1e-8,'p'); close(r.tau2,0.0763479640,1e-8,'tau2'); close(r.R2,75.6266217959,1e-5,'R2');
  close(r.QE,30.7330900107,1e-7,'QE'); close(r.QEp,0.0012142910,1e-9,'QEp'); close(r.intercept,0.2514682100,1e-8,'int'); close(r.seIntercept,0.2839252838,1e-8,'seint');
});
test('subgroup analysis (latitude <30 vs >=30) equals separate metafor fits and the FE test of their estimates',()=>{
  const {t,fx}=fxOf(), g=M.subgroups(fx,s=>M._num(t.rows[s.row-1][5])<30?'low':'high'), by=Object.fromEntries(g.groups.map(x=>[x.name,x]));
  close(by.high.mu,-0.9335267149,1e-8,'high mu'); close(by.high.ciLo,-1.4915734812,1e-7,'hi lo'); close(by.high.ciHi,-0.3754799486,1e-7,'hi hi'); close(by.high.tau2,0.2879023848,1e-8,'hi tau2');
  close(by.low.mu,-0.3742774601,1e-8,'low mu'); close(by.low.ciLo,-0.9966348935,1e-7,'lo lo'); close(by.low.ciHi,0.2480799733,1e-7,'lo hi'); close(by.low.tau2,0.1269300829,1e-8,'lo tau2');
  close(g.Qb,3.5244703769,1e-7,'Qb'); close(g.p,0.0604691417,1e-8,'p'); assert.equal(g.df,1);
});
test('refusals: constant moderator, fewer than 4 values, groups of one study, one usable group',()=>{
  const {fx}=fxOf(); assert.match(M.metaReg(fx,()=>5).error,/same value/); assert.match(M.metaReg(fx,s=>s.row<4?1:NaN).error,/at least 4/);
  const one=M.subgroups(fx,s=>s.row===1?'a':'b'); assert.equal(one.ok,false); assert.match(one.error,/at least two groups/);
  const three=M.subgroups(fx,s=>s.row<=6?'a':s.row<=12?'b':'c'); assert.equal(three.ok,true); assert.deepEqual(three.single,['c']); assert.equal(three.groups.length,2);
});
test('column classification: ids and constants are not offered; years and categories are',()=>{
  const t=A.parseTable('study,yi,sei,year,design,note,const\nA,0.1,0.1,2001,RCT,x1,1\nB,0.2,0.1,2003,RCT,x2,1\nC,0.3,0.1,2005,cohort,x3,1\nD,0.4,0.1,2007,cohort,x4,1\nE,0.1,0.1,2009,RCT,x5,1'); const d=A.detect(t);
  const c=M.extraColumns(t,d).map(x=>x.name+':'+x.kind); assert.ok(c.includes('year:numeric')); assert.ok(c.includes('design:group')); assert.ok(!c.some(x=>/^const|^note/.test(x)),c.join());
});
test('chi-square and t tail functions are right at known values',()=>{
  close(M._chisqUpper(3.841458820694124,1),0.05,1e-10,'chi2'); close(M._chisqUpper(5.991464547107979,2),0.05,1e-10,'chi2 df2'); close(M._tTwoSided(2.200985160082949,11),0.05,1e-9,'t');
});
