import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const B=createRequire(import.meta.url)('../../../../shared/benefit-risk-v1.js');
const z975=1.959963984540054;
const treatments=['A','B'].map(id=>({id,perf:{x:{mean:0,se:1}}}));
const input=extra=>({criteria:[{id:'x',type:'benefit',weight:1}],treatments,iterations:1,seed:0,...extra});

test('PD3 benefit-risk: automatic scales use the entire normal 95% interval', () => {
  const r=B.analyze(input());
  assert.equal(r.ok,true);
  assert.ok(Math.abs(r.ranges[0].worst+z975)<1e-6);
  assert.ok(Math.abs(r.ranges[0].best-z975)<1e-6);
  assert.deepEqual(r.deterministic.map(x=>x.value),[0.5,0.5]);
});

test('PD3 benefit-risk: automatic ranges allow tail draws; explicitly entered endpoints clamp them', () => {
  // Deterministic synthetic single-draw replays. No Monte Carlo accuracy claim is made.
  let escaped=false;
  for(let seed=0;seed<64;seed++) {
    const automatic=B.analyze(input({seed}));
    const entered=B.analyze(input({seed,criteria:[{id:'x',type:'benefit',weight:1,worst:-z975,best:z975}]}));
    assert.equal(automatic.ok,true);assert.equal(entered.ok,true);
    escaped ||= automatic.smaa.some(x=>x.meanValue<0 || x.meanValue>1);
    for(const x of entered.smaa) assert.ok(x.meanValue>=0 && x.meanValue<=1);
    for(const x of automatic.smaa) assert.equal(x.valueSE,0,'one draw has zero population SD');
  }
  assert.equal(escaped,true,'the fixed seed battery includes a normal draw outside its 95% interval');
});
