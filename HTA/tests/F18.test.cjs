const {test}=require('node:test');const assert=require('node:assert/strict');const {harness,project}=require('./lane-harness.cjs');
test('a changing zero first-half mean cannot be stable',()=>{
 const {PSAEngine}=harness();const e=new PSAEngine();const r=e.checkConvergence(Array(100).fill(0).concat(Array(100).fill(-100)),Array(200).fill(1),[],1);
 assert.equal(r.converged,false);assert.equal(r.metrics.cost_relative_change,Infinity);
});
const {displayHarness} = require('./held-display-harness.cjs');
test('convergence panel renders engine SEs, including zero, and its recommendation',()=>{
 const {app,nodes,PSAEngine}=displayHarness();app.project=project();
 const engine=new PSAEngine();
 for (const costs of [Array(200).fill(0),Array(100).fill(0).concat(Array(100).fill(-100))]) {
  const conv=engine.checkConvergence(costs,Array(200).fill(1),[],1);
  app.psaResults={convergence:conv};app.displayConvergenceDiagnostics();
  assert.equal(nodes['conv-cost-se'].textContent,`${app.currencyCode()} ${conv.monte_carlo_se.costs.toFixed(2)}`);
  assert.equal(nodes['conv-qaly-se'].textContent,conv.monte_carlo_se.qalys.toFixed(6));
  if(!conv.converged) assert.equal(nodes['conv-warning'].textContent,conv.recommendation);
 }
 app.psaResults={convergence:engine.checkConvergence([0],[1],[],1)};
 app.displayConvergenceDiagnostics();
 assert.equal(nodes['conv-cost-se'].textContent,'-');
 assert.equal(nodes['conv-warning'].textContent,app.psaResults.convergence.recommendation);
});
test('a changing zero QALY mean cannot be stable; unchanged zero means can',()=>{
 const engine=new (harness().PSAEngine)();
 assert.equal(engine.checkConvergence(Array(200).fill(-1),Array(100).fill(0).concat(Array(100).fill(1)),[],1).metrics.qaly_relative_change,Infinity);
 assert.equal(engine.checkConvergence(Array(200).fill(0),Array(200).fill(0),[],1).converged,true);
});
