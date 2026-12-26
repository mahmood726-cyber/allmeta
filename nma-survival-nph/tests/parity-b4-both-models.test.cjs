const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b4.js'),ref=require('./fixtures/parity-b4-reference.json');
test('oracle covers positive heterogeneity in two-arm and multi-arm networks',()=>{
 for(const id of ['triangle-heterogeneous','multiarm-heterogeneous']){
  const c=ref.cases.find(c=>c.id===id);assert.ok(c,id);
  assert.ok(c.Q>c.df);assert.notEqual(c.common.seTE[0][1],c.random.seTE[0][1]);
 }
});
// Closed form: |app - R| / max(1, |R|) <= 1e-6.
test('F092 netmeta oracle',()=>{let max=0;function check(a,b,label){if(b===null){assert.equal(a,null,label);return;}assert.equal(typeof a,'number');const d=Math.abs(a-b)/Math.max(1,Math.abs(b));max=Math.max(max,d);assert.ok(d<=1e-6,label+': '+d);}for(const c of ref.cases){const a=api.both(c.rows);assert.deepEqual(a.labels,c.labels);for(const m of ['common','random'])for(const k of ['TE','seTE','lower','upper'])for(let i=0;i<c.labels.length;i++)for(let j=0;j<c.labels.length;j++)if(i!==j)check(a[m][k][i][j],c[m][k][i][j],c.id+' '+m+' '+k);}console.log('F092 max relative difference',max);});
