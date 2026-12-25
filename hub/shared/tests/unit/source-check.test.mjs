import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const C=createRequire(import.meta.url)('../../../../shared/source-check.js');
const cells=o=>Object.entries(o).map(([role,typed])=>({role,column:role,typed}));
const v=(o,text)=>Object.fromEntries(C.check(cells(o),text).map(x=>[x.role,x.verdict]));
const one=(o,text,role)=>C.check(cells(o),text).find(x=>x.role===role);

test('numbers are read however the paper prints them',()=>{
  assert.deepEqual(v({est:'0.78',lo:'0.60',hi:'1.01'},'The hazard ratio was 0\u00b778 (95% CI 0\u00b760\u20131\u00b701).'),{est:'together',lo:'together',hi:'together'});
  assert.deepEqual(v({est:'0.78',lo:'0.6',hi:'1.01'},'HR .78, 95% CI .60 to 1.01'),{est:'together',lo:'together',hi:'together'});
  assert.deepEqual(v({ev1:'12',n1:'12345'},'Twelve of 12,345 vaccinated children died.'),{ev1:'together',n1:'together'});
  assert.deepEqual(v({ev1:'24',n1:'12345'},'Deaths: twenty-four among 12\u2009345.'),{ev1:'together',n1:'together'});
  assert.deepEqual(v({r:'-0.32',n:'85'},'The correlation was r = \u22120.32 (n=85).'),{r:'together',n:'together'});
});
test('the dash of a range is not a minus sign, and a lost minus sign is reported',()=>{
  assert.equal(one({est:'-0.42',lo:'-0.80',hi:'-0.04'},'Mean difference -0.42 (95% CI -0.80 to -0.04).','est').verdict,'together');
  assert.equal(one({est:'-0.42',se:'0.2'},'A reduction of 0.42 points (SE 0.2).','est').verdict,'sign');
  assert.equal(C.tokens('0.60-1.01').list.some(t=>t.neg),false); assert.equal(C.tokens('0.60 \u2013 1.01').list.some(t=>t.neg),false); assert.equal(C.tokens('CI \u22120.6').list[0].neg,true);
});
test('a percentage, the 95 of a 95% CI and the digits of a name never pass for a count',()=>{
  assert.equal(one({ev1:'12',n1:'139'},'Relapse occurred in 12% of 139 patients.','ev1').verdict,'absent');
  assert.equal(one({ev1:'95',n1:'139'},'Of 139 patients (95% CI 0.2 to 0.4) some relapsed.','ev1').verdict,'absent');
  assert.equal(one({est:'95',se:'2'},'The mean was 3 (SE 2; 95% CI \u22121 to 7).','est').verdict,'absent');
  assert.equal(one({ev1:'14',n1:'139'},'In 139 patients CD14 was measured.','ev1').verdict,'absent');
});
test('events given only as a percentage count as support when the percentage pins the count down, not otherwise',()=>{
  const x=one({ev1:'11',n1:'139'},'Of 139 controls, 7.9% developed tuberculosis.','ev1'); assert.equal(x.verdict,'percent'); assert.equal(x.other,7.9);
  assert.equal(one({ev1:'14',n1:'139'},'Of 139 controls, 7.9% developed tuberculosis.','ev1').verdict,'absent');
  assert.notEqual(one({ev1:'1010',n1:'12867'},'Of 12,867 controls, 8% developed tuberculosis.','ev1').verdict,'percent'); // 8% fits over 100 counts
});
test('a mistyped number is named with the slip that explains it',()=>{
  const text='Tuberculosis developed in 41 of 123 vaccinated and 11 of 139 control children.';
  const a=one({ev1:'14',n1:'123',ev0:'11',n0:'139'},text,'ev1'); assert.equal(a.verdict,'near'); assert.equal(a.other,41); assert.equal(a.slip,'two digits exchanged');
  assert.equal(a.sentence.slice(...a.marks[0]),'41');
  assert.equal(C.slip(4.1,41),'decimal point one place out'); assert.equal(C.slip(123,1123),'one digit left out'); assert.equal(C.slip(1123,123),'one digit too many'); assert.equal(C.slip(12,13),'one digit different'); assert.equal(C.slip(12,34),null); assert.equal(C.slip(0.6,0.60),null);
});
test('a number found away from its partners is not passed as right',()=>{
  const t='The trial ran from 12 centres. Death occurred in 9 of 80 treated patients.';
  assert.deepEqual(v({ev1:'9',n1:'80'},t),{ev1:'together',n1:'together'}); assert.equal(one({ev1:'12',n1:'80'},t,'ev1').verdict,'alone'); assert.equal(C.ok('alone'),false);
  // one printed number cannot stand for two typed ones
  assert.notEqual(one({ev1:'80',n1:'80'},t,'ev1').verdict,'together');
});
test('rounded, unreadable and empty input',()=>{
  assert.equal(one({m1:'12.14',sd1:'4.2',n1:'40'},'Mean 12.1 (SD 4.2), n=40.','m1').verdict,'rounded');
  assert.equal(one({ev1:'x',n1:'40'},'Mean 12.1','ev1').verdict,'unreadable'); assert.equal(one({ev1:'3',n1:'40'},'','ev1').verdict,'absent');
  assert.equal(one({ev1:'',n1:'40'},'0 of 40','ev1').verdict,'unreadable');
});
