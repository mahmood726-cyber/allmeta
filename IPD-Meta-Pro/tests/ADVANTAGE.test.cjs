'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
const {execFileSync}=require('node:child_process');const path=require('node:path');
test('ADVANTAGE main survival fit refuses and names every missing event row before fitting',()=>{
 const p=page(),d=rows();d[4].event=null;d[7].event=null;
 const before=JSON.stringify(d),o=p.analyse(d,'survival');
 assert.equal(o.results,null);
 const message=o.notes.map(n=>n[0]).join(';');assert.match(message,/row 5 \(A\), event/);assert.match(message,/row 8 \(A\), event/);
 assert.equal(JSON.stringify(d),before);
});
test('R survival default comparison (explicit local R executable required)',{skip:!process.env.RSCRIPT},()=>{
 const text=execFileSync(process.env.RSCRIPT,['--vanilla',path.join(__dirname,'advantage-row-refusal.R')],{encoding:'utf8',timeout:60000});
 assert.match(text,/default coxph returned a fit; input rows 72 fitted rows 70 warnings 0/);console.log(text);
});
