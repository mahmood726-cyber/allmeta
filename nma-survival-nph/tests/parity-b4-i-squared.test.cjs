const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b4.js'),ref=require('./fixtures/parity-b4-reference.json');
// Closed form: |app - R| / max(1, |R|) <= 1e-6.
test('F087 netmeta oracle',()=>{let max=0;function check(a,b,label){if(b===null){assert.equal(a,null,label);return;}assert.equal(typeof a,'number');const d=Math.abs(a-b)/Math.max(1,Math.abs(b));max=Math.max(max,d);assert.ok(d<=1e-6,label+': '+d);}for(const c of ref.cases){const a=api.iSquared(c.rows);for(const key of ["I2", "lowerI2", "upperI2"]){check(a[key],c[key],c.id+' '+key);}}console.log('F087 max relative difference',max);});
