'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
test('L30 FE does not display a prediction interval',()=>{
 const p=page();p.analyse(rows());p.document.getElementById('reMethod').value='FE';p.run('runAnalysis()');
 assert.equal(p.run('APP.results.pi'),null);
});
test('L30 the two-study random-effects PI is checkable',()=>{
 const p=page();p.analyse(rows().filter(r=>r.study!=='C'));
 const sc=p.sandbox._webrInternals.getScenarios().find(s=>s.id==='cur_pi');
 assert.ok(sc.getRCode()); assert.ok(sc.getJSValues());
});

test('L30 live PI gate uses the scenario dataset, independent of loaded study count',()=>{
 const fs=require('node:fs'), path=require('node:path');
 const source=fs.readFileSync(process.env.IPD_TEST_PAGE || path.join(__dirname,'..','ipd-meta-pro.html'),'utf8');
 const gate=source.match(/if \(sc.id && \(sc.id === 'ref_pi' \|\| sc.id === 'cur_pi'\)\) \{([\s\S]*?)overallSkipCount\+\+;/)[1];
 const countCode=gate.slice(0,gate.indexOf('if (kStudies'));
 const countFunction=source.match(/function rCheckPiStudies\(sc\) \{[\s\S]*?\n  \}/)[0];
 const getCount=new Function('sc','APP','BENCHMARK_DATASETS','mode',countFunction+';'+countCode+';return kStudies;');
 for (const k of [0,1,2,3]) {
  const app={results:{studies:Array(k).fill({})}}, benchmarks={bcg:{studies:Array(13).fill({})}};
  assert.equal(getCount({id:'ref_pi'},app,benchmarks,'reference'),13);
  assert.equal(getCount({id:'cur_pi'},app,benchmarks,'current'),k);
 }
 assert.match(gate,/kStudies < 2/);
});
