const {test}=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./fixtures/p33-split.json');
test('split histograms and densities match plot.gosh.rma: |app-R|/max(1,|R|) <= 1e-6',()=>{
 const api=require('../parity-p33.js');let max=0;
 assert.equal(fixture.version,'5.2.1');
 const check=(a,b)=>{const d=Math.abs(a-b)/Math.max(1,Math.abs(b));max=Math.max(max,d);assert.ok(d<=1e-6,`${a} vs ${b}: ${d}`);};
 for(const c of fixture.cases){
  const rows=c.rows.map(r=>({members:[r.members].flat(),[c.axis]:r.value}));
  const result=api.split(rows,c.k,c.out,c.axis);
  assert.equal(result.selected,c.selected);assert.deepEqual(result.breaks,c.breaks);
  for(let j=0;j<2;j++){
   const a=result.groups[j],b=c.groups[j];assert.equal(a.included,b.included);assert.equal(a.n,b.n);assert.deepEqual(a.hist.counts,b.counts);
   a.hist.density.forEach((v,i)=>check(v,b.density[i]));
   for(const key of ['x','y'])a.kde[key].forEach((v,i)=>check(v,b[key][i]));check(a.kde.bw,b.bw);
  }
 }
 console.log('max relative difference',max);
});
test('R-refused study selections are refused; advantage names the bad control and value',()=>{
 const api=require('../parity-p33.js'),c=fixture.cases[0];
 for(const bad of fixture.invalid){assert.ok(bad.error);assert.throws(()=>api.split([],c.k,bad.out,'estimate'),new RegExp('Highlight study.*'+bad.out));}
});
