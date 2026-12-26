'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('./fixtures/parity-b3-oracle.json');
const vm=require('node:vm'),sourcePath=path.join(__dirname,'../parity-b3.js');
const ctx={module:{exports:{}},require:require('node:module').createRequire(sourcePath)};
vm.runInNewContext(fs.readFileSync(process.env.P30_B3_MUTANT||sourcePath,'utf8'),ctx);
const P=ctx.module.exports;
// Closed form: |app-R| / max(1, |R|) <= 1e-6. Fits supplied by R isolate plot arithmetic.
let maxDifference=0;
function near(a,b){const d=Math.abs(a-b)/Math.max(1,Math.abs(b));maxDifference=Math.max(maxDifference,d);assert.ok(Number.isFinite(a)&&d<=1e-6,`${a} vs ${b}`);}
for(const kind of ['forest','funnel','labbe','radial'])test(`${kind}: R plotted values and SVG coordinates (closed form <= 1e-6)`,()=>{
 maxDifference=0;
 for(const c of R.cases){
  const variants=kind==='funnel'?[{}, {axis:'vi'}]:kind==='radial'?[{}, {center:true}]:[{}];
  for(const opts of variants){
   const p=P[kind](c.rows,c.fit,opts);
   const ref=opts.axis?c.funnelVariance:opts.center?c.radialCentered:c[kind];
   if(kind==='forest'){
    const usable=ref.filter(r=>r.x!==null);assert.equal(p.points.length,usable.length);
    p.points.forEach((v,i)=>{near(v.x,usable[i].x);near(v.lo,usable[i].lo);near(v.hi,usable[i].hi);});
    near(p.pooled.lo,c.pooled[0]);near(p.pooled.hi,c.pooled[1]);
   }else{assert.equal(p.points.length,ref.x.length);p.points.forEach((v,i)=>{near(v.x,ref.x[i]);near(v.y,ref.y[i]);});}
   const svg=P.svg(p);assert.match(svg,/<svg/);assert.doesNotMatch(svg,/NaN|Infinity/);
   for(const v of p.points){
    assert.ok(svg.includes(`data-x="${v.x}" data-y="${v.y}"`));
    assert.ok(svg.includes(`cx="${P.position(p,v).x}" cy="${P.position(p,v).y}"`));
   }
  }
 }
 console.log(`${kind} max relative difference: ${maxDifference}`);
});
test('ADVANTAGE: plot input refusals identify row, field and value omitted by R defaults',()=>{
 for(const message of Object.values(R.advantage))assert.doesNotMatch(message,/Row 2.*-1/);
 const rows=structuredClone(R.cases[0].rows);rows[1].events_T=-1;
 assert.throws(()=>P.forest(rows,R.cases[0].fit),/Row 2, events_T: invalid value -1/);
});
test('safe labels, explicit exclusions, no fabricated GLMM weights, validation',()=>{
 const c=structuredClone(R.cases[3]);c.rows[2].label='<img onerror="bad">&';
 const p=P.forest(c.rows,c.fit);assert.equal(p.omitted.length,2);
 assert.match(P.svg(p),/&lt;img onerror=&quot;bad&quot;&gt;&amp;/);
 assert.doesNotMatch(P.svg(p),/<img/);assert.match(p.note,/no GLMM weights/i);
 assert.throws(()=>P.funnel(c.rows,c.fit,{axis:'bogus'}),/axis.*bogus/);
 assert.throws(()=>P.forest(c.rows,{...c.fit,theta:NaN}),/theta.*NaN/);
});
test('page requirement: one script-only marked block, no references elsewhere',()=>{
 const html=fs.readFileSync(process.env.P30_B3_HTML_MUTANT||path.join(__dirname,'../index.html'),'utf8').replace(/\r\n/g,'\n');
 const blocks=html.match(/<!-- P30-PARITY-BEGIN -->\n[\s\S]*?<!-- P30-PARITY-END -->/g)||[];
 assert.equal(blocks.length,1);assert.ok(blocks[0].split('\n').slice(1,-1).every(s=>/^<script src="[^"]+"><\/script>$/.test(s)));
 assert.equal(blocks[0].split('src="parity-b3.js"').length,2);
 assert.doesNotMatch(html.replace(blocks[0],''),/parity-b3|AlmRareParityB3/);
});
test('matching fit rows reject changed counts, labels and subset',()=>{
 const rows=R.cases[0].rows;assert.equal(P.matchRows(rows,structuredClone(rows)),true);
 for(const key of ['label','events_T','n_T','events_C','n_C']){const changed=structuredClone(rows);changed[0][key]+='1';assert.equal(P.matchRows(rows,changed),false);}
 assert.equal(P.matchRows(rows,rows.slice(1)),false);
});
