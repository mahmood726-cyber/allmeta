'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=path.join(__dirname,'../parity-b4.js');
const ctx={module:{exports:{}},require:require('node:module').createRequire(file)};
if(fs.existsSync(file))vm.runInNewContext(fs.readFileSync(process.env.P30_B4_MUTANT||file,'utf8'),ctx);
const P=ctx.module.exports,R=require('./fixtures/parity-b4-oracle.json');
function near(a,b,tol){if(b===null){assert.equal(a,null);return 0;}const d=Math.abs(a-b)/Math.max(1,Math.abs(b));assert.ok(Number.isFinite(a)&&d<=tol,`${a} vs ${b}, difference ${d}`);return d;}
test('rank-correlation: R ranktest exact, tied, asymptotic, missing and fractional cases',()=>{
 // Closed form metric: |app-R| / max(1, |R|) <= 1e-6.
 let max=0;
 for(const c of R.rankcases){const v=P.ranktest(c.rows);max=Math.max(max,near(v.tau,c.tau,1e-6),near(v.p,c.p,1e-6),near(P.ranktest(c.rows,false).p,c.asymP,1e-6));}
 console.log('rank-correlation max relative difference:',max);
});
test('page requirement: one marked script-only block; no other module references',()=>{
 const html=fs.readFileSync(process.env.P30_B4_HTML_MUTANT||path.join(__dirname,'../index.html'),'utf8').replace(/\r\n/g,'\n');
 const blocks=html.match(/<!-- P30-PARITY-BEGIN -->\n[\s\S]*?<!-- P30-PARITY-END -->/g)||[];
 assert.equal(blocks.length,1);assert.ok(blocks[0].split('\n').slice(1,-1).every(s=>/^<script src="[^"]+"><\/script>$/.test(s)));
 assert.equal(blocks[0].split('src="parity-b4.js"').length,2);
 const baseline=html.replace(blocks[0],'');assert.doesNotMatch(baseline,/parity-b4|AlmRareParityB4/);
});
test('rank-correlation ADVANTAGE: invalid count names row, field and value',()=>{
 for(const message of Object.values(R.advantage))assert.doesNotMatch(message,/Row 2.*-1/);
 const rows=structuredClone(R.rankcases[0].rows);rows[1].events_T=-1;
 assert.throws(()=>P.ranktest(rows),/Row 2, events_T: invalid value -1/);
});
test('rank-correlation explicit omissions and refusals',()=>{
 assert.equal(P.ranktest(R.rankcases.find(c=>c.kind==='missing').rows).omitted[0].row,2);
 assert.equal(P.ranktest(R.rankcases.find(c=>c.kind==='ties').rows).method,'asymptotic (ties)');
 assert.equal(P.ranktest(R.rankcases[0].rows).method,'exact');
 assert.throws(()=>P.ranktest(R.rankcases[0].rows.slice(0,1)),/at least 2/);
});
test('diagnostics: observed engine metadata with R boundary fit reference',()=>{
 // Iterative metric: |app-R| / max(1, |R|) <= 1e-4. Iteration counts are optimizer-specific, not compared across solvers.
 const G=require('../../shared/rare-events-glmm.js'),r=R.diagnostic,f=G.fitModel('UM.FS',r.rows),d=P.diagnostics(f);
 const max=Math.max(near(d.theta,r.theta,1e-4),near(d.se,r.se,1e-4),near(d.tau2,r.tau2,1e-4));
 assert.equal(d.k,r.k);assert.equal(d.boundary,true);assert.equal(d.iterations,f.iterations);assert.equal(d.seMethod,f.se_method);
 assert.match(d.status,/engine reports success/);assert.equal(d.gradientCertified,false);
 assert.match(P.diagnostics({ok:false,error:'failed'}).status,/failed/);
 assert.equal(P.diagnostics({ok:true}).gradientCertified,false);
 console.log('diagnostics max relative difference:',max);
});
