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
test('a minus sign left out of the typed number is reported too',()=>{
  const t='The mean difference was \u22120.42 (95% CI \u22120.70 to \u22120.10).';
  assert.deepEqual(v({est:'0.42',lo:'-0.70',hi:'-0.10'},t),{est:'sign',lo:'together',hi:'together'}); assert.equal(C.ok('sign'),false);
  assert.equal(one({est:'0.42',lo:'0.10',hi:'0.70'},t,'hi').verdict,'sign');
  assert.equal(one({est:'0.42',se:'0.2'},'A change of 0.42 (SE 0.2); the other arm had \u22120.42.','est').verdict,'together');
  assert.deepEqual(v({est:'0.78',lo:'0.60',hi:'1.01'},'HR 0.78 (95% CI 0.60-1.01)'),{est:'together',lo:'together',hi:'together'});
});
test('a table row copied with single spaces is read as cells, and a space as thousands separator still works',()=>{
  const all={ev1:'together',n1:'together',ev0:'together',n0:'together'};
  assert.deepEqual(v({ev1:'12',n1:'150',ev0:'25',n0:'148'},'Deaths 12 150 25 148'),all);
  assert.deepEqual(v({ev1:'12',n1:'150',ev0:'125',n0:'148'},'Deaths 12 150 125 148'),all);
  assert.deepEqual(v({ev1:'12',n1:'12345',ev0:'25',n0:'12300'},'12 of 12 345 patients versus 25 of 12 300 patients'),all);
  assert.deepEqual(v({m1:'12',sd1:'150.5',n1:'40'},'Dose 12 150.5 40'),{m1:'together',sd1:'together',n1:'together'});
  assert.equal(one({ev1:'21',n1:'150',ev0:'25',n0:'148'},'Deaths 12 150 25 148','ev1').verdict,'near');
  assert.notEqual(one({ev1:'345',n1:'12345'},'Deaths among 12 345 patients.','ev1').verdict,'together'); // one printed number, read twice
});
test('every dash used as a minus is a minus: a lost or added sign is never passed',()=>{
  const T={est:'0.42',lo:'0.04',hi:'0.80'}, N={est:'-0.42',lo:'-0.80',hi:'-0.04'};
  for(const t of ['MD \u2212 0.42 (\u2212 0.80 to \u2212 0.04)','MD: \u20110.42 (\u20110.80 to \u20110.04)','MD: \u20100.42 (\u20100.80 to \u20100.04)','MD \uff0d0.42 (\ufe630.80 to \u20130.04)','MD-0.42 (-0.80--0.04)','MD \u20130.42 (\u20130.80\u2013\u20130.04)']){
    assert.deepEqual(v(T,t),{est:'sign',lo:'sign',hi:'sign'},t); assert.deepEqual(v(N,t),{est:'together',lo:'together',hi:'together'},t);
  }
  for(const t of ['0.65 (0.45-0.92)','0.65 (0.45 - 0.92)','0.65 [0.45\u20140.92]','0.65 (0.45 \u2212 0.92)']) assert.deepEqual(v({est:'0.65',lo:'0.45',hi:'0.92'},t),{est:'together',lo:'together',hi:'together'},t);
  assert.equal(one({est:'-0.42',se:'0.2'},'0.10-0.42 (SE 0.2)','est').verdict,'sign');
});
test('a decimal comma is a decimal point, and its halves are not counts',()=>{
  const all={est:'together',lo:'together',hi:'together'};
  assert.deepEqual(v({est:'0.78',lo:'0.60',hi:'1.01'},'HR 0,78 (IC 95% 0,60-1,01)'),all); assert.deepEqual(v({est:'1.66',lo:'1.234',hi:'2.90'},'RR 1,66 (1,234 \u00e0 2,90), p<0,05'),all);
  assert.deepEqual(v({m1:'12.5',sd1:'3.4',n1:'40'},'Moyenne 12,5 (ET 3,4), n = 40'),{m1:'together',sd1:'together',n1:'together'});
  assert.notEqual(one({ev1:'78',n1:'139'},'HR 0,78 in 139 patients','ev1').verdict,'together'); assert.notEqual(one({ev1:'12',n1:'40'},'Mean 12,5 (SD 3,4), n = 40','ev1').verdict,'together');
  assert.deepEqual(v({ev1:'1234',n1:'12345'},'1,234 of 12,345; RR 0.8'),{ev1:'together',n1:'together'}); assert.deepEqual(v({ev1:'1234',n1:'12345'},'1\u2019234 of 12\u2019345'),{ev1:'together',n1:'together'});
  assert.notEqual(one({ev1:'5',n1:'345'},'5 deaths among 12 345.','n1').verdict,'together'); // half of a spaced thousand
});
test('part of a power, a range of percentages, a number word, a P value, a time, a dose or a name is not a count',()=>{
  for(const [x,t] of [['5','5\u00b2 of 139'],['3','3\u00d710\u2075 cells, 139 patients'],['5','3 x 10^5 cells, 139 patients'],['10','3\u00d710-5, 139 patients'],['12','12\u201315% of 139'],['12','12 to 15% of 139'],['12','12\uff05 of 139'],['1','one hundred of 139'],['2','2 million; 139'],['5','one hundred and five of 139'],
    ['19','COVID-19 in 139 patients'],['6','IL-6 in 139 patients'],['12','a 12-week trial of 139 patients'],['5','5 mg in 139 patients'],['4','the 4th of 139'],['95','139 patients, CI 95 0.2 to 0.4']]) assert.equal(C.ok(one({ev1:x,n1:'139'},t,'ev1').verdict),false,t);
  assert.equal(C.ok(one({est:'0.05',se:'0.2'},'P<0.05 (SE 0.2)','est').verdict),false); assert.equal(C.ok(one({est:'1.5',se:'0.3'},'1.5\u00d710\u22123 (SE 0.3)','est').verdict),false); assert.equal(C.ok(one({r:'0.32',n:'85'},'r\u00b2 = 0.32, n = 85','r').verdict),false);
  assert.equal(one({est:'0.0025',se:'0.001'},'2.5\u00d710\u207b\u00b3 (0.001)','est').verdict,'together'); assert.equal(one({m1:'138',sd1:'12',n1:'40'},'138 mm Hg (SD 12 mm Hg), n=40','m1').verdict,'together');
  assert.deepEqual(v({ev1:'12',n1:'139'},'12 men of 139'),{ev1:'together',n1:'together'}); assert.deepEqual(v({ev1:'41',n1:'123'},'41/123 (33.3%) vs. 60/119 (50.4%)'),{ev1:'together',n1:'together'});
});
test('text copied from a PDF breaks lines inside a sentence; a table row still ends at its line',()=>{
  const h={est:'0.71',lo:'0.55',hi:'0.92'},all={est:'together',lo:'together',hi:'together'};
  for(const t of ['The hazard ratio for death was 0.71\n(95% CI 0.55 to 0.92).','HR 0.71 (95% CI\n0.55 to 0.92)','HR 0.71 (95% CI 0.55 to\r\n0.92)','HR 0.71 (95% CI 0.55\n\u2013 0.92)','The hazard ratio was\n0.71 (0.55-0.92)','In the whole group the hazard ratio was 0.71 with intervals\nrunning 0.55 to 0.92.'])assert.deepEqual(v(h,t),all,t);
  assert.deepEqual(v({ev1:'12',n1:'150'},'Death occurred in 12\nof 150 patients'),{ev1:'together',n1:'together'});
  assert.deepEqual(v({ev1:'12',n1:'150'},'Death occurred in 12 of\n150 patients'),{ev1:'together',n1:'together'});
  // two rows, two paragraphs: not one sentence
  for(const t of ['Smith 2011\t12\t148\nJones 2012\t25\t150','Smith\t12\t148\tlow\nJones\t25\t150\tlow','Deaths were 12\n\nof 150 patients','1 (Smith)\t12\t148\n2 (Jones)\t25\t150'])assert.equal(one({ev1:'12',n1:'150'},t,'ev1').verdict,'alone',t);
});
test('a comma-separated row is read as its cells',()=>{
  for(const t of ['12,150,25,148','Smith,2011,12,150,25,148'])assert.deepEqual(v({ev1:'12',n1:'150',ev0:'25',n0:'148'},t),{ev1:'together',n1:'together',ev0:'together',n0:'together'},t);
  assert.deepEqual(v({ev1:'56',n1:'1234567'},'56 of 1,234,567 people'),{ev1:'together',n1:'together'});
  assert.deepEqual(v({ev1:'12',n1:'12345'},'12 of 12,345, 9 of 80'),{ev1:'together',n1:'together'});
});
