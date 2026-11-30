'use strict';
const assert = require('node:assert/strict');
const {page} = require('./lane-harness.cjs');
const p = page();
const nodes = {};
const get = p.document.getElementById;
p.document.getElementById = id => nodes[id] || get(id);
for (const [id,value] of Object.entries({ipdOutcomeVar:'y',ipdTreatmentVar:'arm',ipdClusterVar:'study',ipdMethod:'one-stage'})) nodes[id]={value};
nodes.clusteredIPDResults={innerHTML:''};
nodes.clusteredIPDDiagnostics={style:{display:'block'}};
p.run(`var calls = 0;
runOneStageIPD = runTwoStageIPD = runGEE = calculateSandwichSE = () => { calls++; return {}; };
calculateICC = () => ({}); formatClusteredIPDResults = () => 'continuous fit';
drawICCPlot = drawClusterSizePlot = () => {};
ipdFormAnalysisConfig = () => APP.config;`);
let failures = 0;
for (const method of ['one-stage','two-stage-DL','two-stage-REML','gee','sandwich']) {
 for (const [label,values,type,eventVar,timeVar,refuse] of [
 ['binary',[0,1,0,1],'binary','y','t',true],
 ['binary missing',[null,'',0,1],'binary','y','t',true],
 ['survival time',[2,3,4,5],'survival','e','y',true],
 ['continuous',[2,3,4,5],'continuous','y','t',false],
 ['survival covariate',[2,3,4,5],'survival','e','t',false]
 ]) {
  p.sandbox.input = values.map(y=>({y,arm:0,study:'a'}));
  p.sandbox.cfg = {outcomeType:type,eventVar,timeVar};
  p.run('APP.currentData = input; APP.config = cfg; calls = 0');
  nodes.ipdMethod.value=method; nodes.clusteredIPDDiagnostics.style.display='block';
  try {
   p.run('runClusteredIPDAnalysis()');
   assert.equal(p.run('calls'), refuse ? 0 : 1);
   assert.equal(/Gaussian.*not analysed here/.test(nodes.clusteredIPDResults.innerHTML),refuse);
   if(refuse) assert.equal(nodes.clusteredIPDDiagnostics.style.display,'none');
   console.log('PASS',method,label,nodes.clusteredIPDResults.innerHTML);
  } catch(e) { failures++; console.log('FAIL',method,label,e.message); }
 }
}
assert.equal(failures,0);
