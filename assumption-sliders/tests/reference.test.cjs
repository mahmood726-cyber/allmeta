const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../engine.js');
const fixture=require('../../validation/assumption-sliders/fixtures.json');
const reference={...require('../../validation/assumption-sliders/r-grid.json').results,...require('../../validation/assumption-sliders/node-grid.json').results};
const models={effects:S.model(S.parse(fixture.effects)),binary:S.model(S.parse(fixture.binary)),rho:S.model(S.parse(fixture.cluster))};
models.binary.prepareFragility();
const hk=S.parse(fixture.effects);hk.studies=hk.studies.map(s=>({...s,yi:s.yi+fixture.hkEffectOffset}));models.hk=S.model(hk);
for(const id of ['method','hk','prior','rho','selection','rob','imorE','imorC','correction','leave','influence','events'])test(id+' saved independent/fine-grid tipping oracle: six significant digits',async()=>{
 const m=['imorE','imorC','correction','events'].includes(id)?models.binary:models[id]||models.effects;
 const d=m.controls.find(d=>d.id===id),q=fixture.thresholds[id]??fixture.threshold;
 const actual=await S.findTips(x=>m.evaluate(id,x),d,q),expected=reference[id];
 assert.equal(expected.threshold,q);assert.equal(actual.status,'complete');
 const keys=a=>a.map(p=>p.kind+':'+p.value.toPrecision(6)).sort();
 assert.deepEqual(keys(actual.points),keys(expected.points));
});
