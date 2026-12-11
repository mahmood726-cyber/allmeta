const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b4.js'),ref=require('./fixtures/parity-b4-reference.json');
// Closed form: |app - R| / max(1, |R|) <= 1e-6.
test('F088 netmeta oracle',()=>{let max=0;function check(a,b,label){if(b===null){assert.equal(a,null,label);return;}assert.equal(typeof a,'number');const d=Math.abs(a-b)/Math.max(1,Math.abs(b));max=Math.max(max,d);assert.ok(d<=1e-6,label+': '+d);}for(const c of ref.cases){const a=api.wald(c.rows);for(const m of ['common','random'])for(let i=0;i<c.labels.length;i++)for(let j=0;j<c.labels.length;j++)if(i!==j)check(a[m][i][j],c[m].pval[i][j],c.id+' '+m);}console.log('F088 max relative difference',max);});
