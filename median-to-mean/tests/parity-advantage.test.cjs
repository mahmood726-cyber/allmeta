"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const oracle=require('./fixtures/advantage-oracle.json');
const {page}=require('./page-harness.cjs');
test('ADVANTAGE: a nonfinite summary names row and field instead of returning NaN estimates',()=>{
 assert.equal(oracle.version,'1.0.0');
 assert.deepEqual(oracle.nonfinite,{error:false,finite:false});
 const api=require('../parity-b1.js').create(page().ctx);
 assert.throws(()=>api.boxCox({n:50,'q1.val':3,'med.val':NaN,'q3.val':6}),/row 1: med.val=NaN must be a finite number/);
});
