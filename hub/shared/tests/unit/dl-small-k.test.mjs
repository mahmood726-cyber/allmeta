import test from 'node:test';
import assert from 'node:assert/strict';
import { probes, inputs } from './dl-small-k-engines.mjs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require=createRequire(import.meta.url);

for (const engine of probes(process.env.DL_SOURCE_ROOT)) {
  for (const input of inputs) test(`${engine.file} ${engine.name}: ${input.name}`, () => {
    if(input.y.length===1&&engine.singleRefusal) {
      assert.throws(()=>engine.run(input),engine.singleRefusal); return;
    }
    if(input.name==='k=2 dominant weight'&&engine.dominantRefusal){assert.throws(()=>engine.run(input),engine.dominantRefusal);return;}
    const tau2 = engine.run(input);
    if(input.y.length===1&&engine.singleOmitted) { assert.equal(tau2,undefined); return; }
    if(input.y.length===1&&engine.singleNaN) { assert.ok(Number.isNaN(tau2)); return; }
    if(input.y.length===1&&engine.singleNull) { assert.equal(tau2,null); return; }
    assert.ok(Number.isFinite(tau2), `tau2=${tau2}`);
    if (input.y.length === 1 && !engine.singleFiniteOnly) assert.equal(tau2, 0);
    else if (engine.exact) assert.ok(Math.abs(tau2 - (input.v[0] === 1 ? 49 : 49.5)) < 1e-6, `tau2=${tau2}`);
  });
}

test('HTA: singleton subgroup scales sum to zero, without poisoning a non-singleton subgroup',()=>{
  const {MetaAnalysisMethods}=require('../../../../HTA/src/engine/metaMethods.js');
  const engine=new MetaAnalysisMethods({method:'DL',autoHKSJ:false});
  const oneEach=engine.subgroupAnalysis([{effect:0,se:1,group:'a'},{effect:10,se:1,group:'b'}],'group');
  const mixed=engine.subgroupAnalysis([{effect:.25,se:1,group:'a'},{effect:0,se:1,group:'b'},{effect:10,se:1,group:'b'}],'group');
  assert.equal(oneEach.betweenGroupHeterogeneity.pooledTauSquaredWithin,0);
  assert.equal(mixed.betweenGroupHeterogeneity.pooledTauSquaredWithin,49);
});

test('HTA DL and EB callers return zero when the supplied scale is not positive',()=>{
  const {MetaAnalysisMethods}=require('../../../../HTA/src/engine/metaMethods.js');
  for(const name of ['estimateTauDL','estimateTauEB'])for(const weights of [[0,0],[-1,-1]])
    assert.equal(MetaAnalysisMethods.prototype[name](100,1,weights.reduce((a,b)=>a+b,0),2,weights),0);
});

// Exercise the complete Living Meta family, including the large-engine dispatch
// which intentionally delegates k <= 100 to the ordinary engine.
const living = loadPage('living-meta/living-meta-complete.html', {
  shared: ['shared/ma-core.js', 'shared/upper-tail.js'],
}).ctx.LMA;
for(const method of ['metaAnalysis','metaAnalysisLarge'])for(const input of inputs)
  test(`Living Meta ${method}: ${input.name}`,()=>{
    const tau2=living[method](input.y,input.v,{method:'DL'}).tau2;
    assert.ok(Number.isFinite(tau2));
    const expected=input.y.length===1?0:input.v[0]===1?49:49.5;
    assert.ok(Math.abs(tau2-expected)<1e-6,`tau2=${tau2}`);
  });
