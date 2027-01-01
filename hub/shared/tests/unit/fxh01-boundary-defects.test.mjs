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
test('GRADE scientific-notation risk agrees with the same ordinary decimal',()=>{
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

test('GRADE reads the number before "per" or "%", not other digits in the field',()=>{
  const ok={'72 per 1,000 (7.2%)':'58 per 1,000 (43 to 86)','72/1000 (7.2%)':'58 per 1,000 (43 to 86)','COVID-19: 100 per 1000':'80 per 1,000 (60 to 120)',
    'COVID-19: 100 events per 1000':'80 per 1,000 (60 to 120)','12-month risk 10%':'80 per 1,000 (60 to 120)','100 per 1000 (95% CI 80 to 120)':'80 per 1,000 (60 to 120)',
    '.5%':'4 per 1,000 (3 to 6)','10.%':'80 per 1,000 (60 to 120)'};
  for(const [assumed,text] of Object.entries(ok))assert.equal(risk(assumed).text,text,assumed);
});
test('GRADE: a dash or hyphen in a label is not a minus sign; a range is refused',()=>{
  for(const assumed of ['Low risk - 100 per 1000','Low-risk 100 per 1000','Low risk \u2013 100 per 1000','10 % per-year'])assert.equal(risk(assumed).text,'80 per 1,000 (60 to 120)',assumed);
  for(const assumed of ['-5%','(-5%)','risk = - 5%','risk \u22125%'])assert.match(risk(assumed).why,/negative/i,assumed);
  for(const assumed of ['5-10%','60 to 80 per 1000'])assert.match(risk(assumed).why,/range/i,assumed);
});
