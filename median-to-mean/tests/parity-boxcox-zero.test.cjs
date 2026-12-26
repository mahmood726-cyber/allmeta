"use strict";
// A minimum (or Q1) of 0 is ordinary data: length of stay, counts, pain scores. R's optimize() replaces the
// undefined criterion at lambda <= 0 by the largest double, so it stays in lambda > 0.
// References: estmeansd 1.0.1, R 4.6.0, bc.mean.sd(..., avoid.mc = TRUE) -> est.mean, est.sd, shape.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const api=require('../parity-b1.js').create(page().ctx);
const cases=[
 [{'min.val':0,'q1.val':4,'med.val':6,'q3.val':11,'max.val':40,n:50},8.61901215,7.95883946,0.310882],
 [{'min.val':0,'med.val':5,'max.val':30,n:50},6.71750518,6.04658963,0.386858],
 [{'min.val':0,'q1.val':0,'med.val':2,'q3.val':5,'max.val':14,n:20},2.11285450,2.11584391,0.399162],
 [{'q1.val':0,'med.val':1,'q3.val':3,n:50},1.15140077,0.87602993,0.630936],
 [{'min.val':0,'q1.val':2,'med.val':5,'q3.val':9,'max.val':30,n:200},6.19943087,5.24399437,0.393643],
];
for(const [input,mean,sd,shape] of cases) test('Box-Cox with a zero quantile: '+JSON.stringify(input),()=>{
 const r=api.boxCox(input);
 for(const [key,want] of [['est.mean',mean],['est.sd',sd],['shape',shape]])
  assert.ok(Math.abs(r[key]-want)<=1e-4*want,`${key}: ${r[key]} vs R ${want}`);
});
// estmeansd stops with an error when the median is 0 too; the page must not invent an estimate.
for(const input of [{'min.val':0,'med.val':0,'max.val':5,n:20},{'q1.val':0,'med.val':0,'q3.val':5,n:20}])
 test('Box-Cox refuses a zero median, as R does: '+JSON.stringify(input),()=>assert.throws(()=>api.boxCox(input),/row 1/));
