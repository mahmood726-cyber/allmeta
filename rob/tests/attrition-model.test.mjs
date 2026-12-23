import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const R=createRequire(import.meta.url)('../../shared/rob-core.js');
const at=t=>R.predict(t,'incomplete outcome data (attrition bias)');
test('attrition model separates clear cases and shows a sentence from the text',()=>{
  for(const [t,low] of [
    ['All 120 randomised participants completed the study and were included in the intention-to-treat analysis.',true],
    ['There were no losses to follow-up and no withdrawals.',true],
    ['Attrition was high: 45% of the intervention group and 12% of the control group dropped out and were excluded from the analysis.',false],
    ['Half of the participants were lost to follow-up and only completers were analysed.',false]]){
    const r=at(t);assert.equal(r.judgment==='low',low,t);assert.equal(r.sentence,t);}
});
test('text with nothing about attrition is never rated low',()=>{
  for(const t of ['','Patients were seen weekly at the clinic for blood pressure checks.']) assert.equal(at(t).judgment,'unclear');
});
test('very short text falls back to the cue rules',()=>{assert.equal(at('ITT analysis.').cue,'ITT');});
test('RoB 2 and ROBINS-I suggestions use the same attrition result; other domains keep the cue rules',()=>{
  const t='Allocation was by computer-generated sequence. Half of the participants were lost to follow-up and only completers were analysed. This was an open-label trial.';
  assert.deepEqual(R.suggestRoB2(t).raw.attrition,R.assess(t,"attrition"));
  assert.equal(R.suggestRobinsI(t).support.D5,at(t).sentence);
  for(const k of ['sequence','allocation','performance','detection','reporting']) assert.deepEqual(R.assess(t,k),R.scoreDomain(t,R.DOMAINS[k]));
});
