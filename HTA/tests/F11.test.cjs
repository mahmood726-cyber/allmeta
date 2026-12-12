const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('PSA rejects empty or fractional iteration counts',async()=>{
 const {PSAEngine}=harness();
 for(const iterations of [0,1.5,-1]) await assert.rejects(new PSAEngine({iterations}).run(project()),/at least one/);  // 1 is allowed: tests/engine/psa.test.js 'single iteration does not crash'
});
test('EVPI refuses empty, unpaired and nonfinite draws',()=>{
 const {EVPICalculator}=harness(); const e=new EVPICalculator();
 for(const [c,q] of [[[],[]],[[1,2],[1]],[[NaN],[1]]])
  assert.throws(()=>e.calculate({scatter:{incremental_costs:c,incremental_qalys:q}},10,1,1),/paired finite/);
});

const {spawnSync}=require('node:child_process');
test('direct CEAC and EVPI grid calls reject nonpositive steps without hanging',()=>{
 for(const expression of ["new PSAEngine().computeCEAC([1],[1],{}, {wtpMin:0,wtpMax:1,wtpStep:0,thresholds:[]})", "new EVPICalculator().calculateCurve({scatter:{incremental_costs:[1],incremental_qalys:[1]}},0,1,0)"]) {
  const code=`const {harness}=require('./HTA/tests/lane-harness.cjs'); const {PSAEngine,EVPICalculator}=harness(); require('node:assert/strict').throws(()=>${expression},/Invalid.*range|Invalid.*step/);`;
  const r=spawnSync(process.execPath,['-e',code],{encoding:'utf8',timeout:2000});
  assert.equal(r.status,0,r.error?.message || r.stderr);
 }
});
