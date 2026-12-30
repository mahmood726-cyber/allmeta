import test from 'node:test';
import assert from 'node:assert/strict';
import {grade,require,loaded} from './fxh01-boundary-engines.mjs';
const G=grade();
loaded('analyse-my-data','../shared/analyse-my-data.js');
const A=require('../../../../shared/analyse-my-data.js');
const risk=assumed=>G.correspondingRiskDetail({assumed,effectType:'RR',effect:'0.8',ciLo:'0.6',ciHi:'1.2'});

test('GRADE refuses negative risk counts after a text prefix',()=>{
  for(const assumed of ['risk -1 per 1000','risk -.1 per 1000','risk −1 per 1000']){
    const r=risk(assumed);
    assert.equal(r.text,null,`${assumed}: ${r.text}`);
    assert.match(r.why,/negative/i);
  }
});
test('GRADE refuses a negative per-population denominator',()=>{
  const r=risk('0.1 per -1000');
  assert.equal(r.text,null,JSON.stringify(r));
  assert.match(r.why,/denominator|positive|negative/i);
});
test('analyse-my-data does not invent duplicate ids from Object prototype names',()=>{
  for(const name of ['constructor','__proto__']){
    const t=A.parseTable(`study,yi,sei\n${name},0.1,0.2\nB,0.2,0.3`),d=A.detect(t);
    const warnings=A.validate(t,d).filter(x=>x.code==='DUP_LABEL');
    assert.deepEqual(warnings,[],JSON.stringify(warnings));
  }
});
test('GRADE scientific-notation risk agrees with the same ordinary decimal',
  {skip: 'decision needed: fix changes numbers'},()=>{
  assert.equal(risk('1e-1%').text,risk('0.1%').text);
});

// Controls: the repairs only change validation messages/refusals, never valid-input math.
test('GRADE ordinary valid risk output is unchanged',()=>{
  assert.equal(risk('100 per 1000').text,'80 per 1,000 (60 to 120)');
  assert.equal(risk('risk 100 per 1000').text,'80 per 1,000 (60 to 120)');
  assert.equal(risk('5 per 100000').text,'4 per 100,000 (3 to 6)');
});
test('literal prototype-name ids still warn when actually repeated; effects are unchanged',()=>{
  for(const name of ['constructor','__proto__']) {
    const text=`study,yi,sei\n${name},0.1,0.2\n${name},0.2,0.3`;
    const t=A.parseTable(text),d=A.detect(t),fx=A.toEffects(t,d,{});
    const w=A.validate(t,d).find(x=>x.code==='DUP_LABEL');
    assert.deepEqual(w.rows,[2]);
    const t0=A.parseTable('study,yi,sei\nA,0.1,0.2\nB,0.2,0.3');
    assert.deepEqual(A.analyse(fx),A.analyse(A.toEffects(t0,A.detect(t0),{})));
  }
});
