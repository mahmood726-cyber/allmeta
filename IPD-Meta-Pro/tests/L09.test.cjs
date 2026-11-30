'use strict';
const {test}=require('node:test'); const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
test('L09 mapped continuous outcomes cannot fall back or insert a sparse-arm study',()=>{
 const p=page(); const base=rows().map((d,i)=>({...d,event:i%7+0.25*d.treatment,outcome:100+i}));
 assert.ok(p.analyse(base,'continuous').results);
 for(const value of [null,undefined,'',NaN,Infinity]) {
  const d=base.map(x=>({...x}));d[4].event=value;const o=p.analyse(d,'continuous');
  assert.equal(o.results,null,'accepted missing mapped outcome '+String(value));
  assert.ok(o.notes.some(n=>/row 5\b/.test(n[0])&&/event/.test(n[0])));
 }
 const sparse=base.filter((d,i)=>d.study!=='A'||d.treatment===0||i===1);
 const o=p.analyse(sparse,'continuous');
 assert.ok(o.results, 'remaining two studies must fit');
 assert.deepEqual(Array.from(o.results.studies,s=>s.study),['B','C']);
 assert.equal(o.results.excludedStudies[0].study,'A');
 assert.match(o.results.excludedStudies[0].reason,/at least 2/);
 assert.match(p.document.getElementById('studyResultsBody').innerHTML,/Excluded.*at least 2/);
 assert.match(p.run('generateReport()'),/Excluded.*at least 2/);
 let csv=''; p.sandbox.Blob=class {constructor(parts){csv=parts.join('');}};
 p.run("exportResults('csv')");
 assert.match(csv,/Status,Reason/);
 assert.match(csv,/A,\d+,,,,,,,,Excluded,"continuous analysis requires at least 2/);

 const refused=p.analyse(sparse.filter(d=>d.study!=='C'),'continuous');
 assert.equal(refused.results,null);
 assert.ok(refused.notes.some(n=>/fewer than 2/i.test(n[0])));
 assert.ok(o.notes.some(n=>/A/.test(n[0])&&/at least 2/.test(n[0])));
});
