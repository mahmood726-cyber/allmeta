import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const A=createRequire(import.meta.url)('../../../../shared/analyse-my-data.js');
const F=JSON.parse(readFileSync(new URL('../fixtures/analyse-input-shapes.json',import.meta.url)));
const R=JSON.parse(readFileSync(new URL('./analyse-input-shapes.json',import.meta.url)));
export const arms={kind:'prepare-continuous',label:'Study_ID',effectid:'ID',m1:'X_mined',sd1:'SD_mined',n1:'N_mined',m0:'XC',sd0:'SDC',n0:'NC'};
export const smcr={kind:'smcr',label:'studyid',effectid:'esid',post:'Postmean',pre:'Premean',sd:'Presd',n:'Pren'};
const read=(text,columns,rows=[])=>A.parseTable(A.withReading(text,{columns,rows}));
test('SMCR preparation requires an assumed correlation and preserves hierarchy without pooling',()=>{
  const no=read(F.smcr,smcr);assert.equal(A.detect(no).type,null);assert.match(A.detect(no).reasons.join(' '),/correlation/);
  const t=read(F.smcr,{...smcr,rho:'0.5'});assert.equal(A.detect(t).type,null);assert.equal(t.prepared.studies.length,4);
  assert.deepEqual(t.prepared.studies.map(s=>s.id),['a','b','c','d']);
  assert.match(t.prepared.csv,/study,effect_id,yi,vi,sei/);assert.match(t.prepared.csv,/Outcome/);
  const changed=read(F.smcr,{...smcr,rho:'0.3'});assert.equal(t.prepared.studies[0].yi,changed.prepared.studies[0].yi);assert.notEqual(t.prepared.studies[0].vi,changed.prepared.studies[0].vi);
});
test('raw independent arms prepare SMD, MD or lnRR and retain study/effect IDs',()=>{
  for(const measure of ['SMD','MD','ROM']) {const t=read(F.rawarms,{...arms,measure});assert.equal(A.detect(t).type,null);assert.equal(t.prepared.studies.length,4);assert.equal(t.prepared.measure,measure);assert.match(t.prepared.csv,/X_mined/);}
  const t=read(F.rawarms,arms);assert.equal(t.prepared,undefined);assert.match(A.detect(t).reasons.join(' '),/measure/);
});
test('events and non-events become totals only after explicit mapping and filtering',()=>{
  const t=read(F.cells,{kind:'binary-cells',label:'study',ev1:'tpos',none1:'tneg',ev0:'cpos',none0:'cneg'},[{column:'sex',value:'combined'}]);
  const d=A.detect(t);assert.equal(d.type,'binary');assert.equal(t.rows.length,3);
  assert.deepEqual(t.rows.map(r=>r.slice(-2)),[['25','28'],['43','40'],['18','22']]);
});
test('unmapped Trt1/Trt2 source and packed arm cells name ambiguity, never produce empty network',()=>{
  for(const text of ['study,Trt1,Trt2,OutcomeA,OutcomeB\nA,Alpha,Beta,1,2\nB,Beta,Gamma,3,4','study,result\nA,E: 14 ± 8.2/C: 22 ± 4.1\nB,E: 12 ± 7/C: 20 ± 4','study,result\nA,E1: 7/39 E2: 6/36 C: 13/37\nB,E: 4/20 C: 5/20']) {
    const d=A.detect(A.parseTable(text));assert.equal(d.type,null);assert.match(d.reasons.join(' '),/ambiguous|packed|outcome columns/i);
  }
});
test('wide x/SD columns accept an explicitly shared per-group n in bulk preparation',()=>{
  const t=read(F.widecontinuous,{kind:'prepare-continuous',label:'study',m1:'x_1',m0:'x_2',sd1:'SD_1',sd0:'SD_2',n1:'n',n0:'n',people:'each',measure:'SMD'});
  assert.equal(t.prepared.studies.length,3);
  assert.equal(read(F.widecontinuous,{kind:'prepare-continuous',label:'study',m1:'x_1',m0:'x_2',sd1:'SD_1',sd0:'SD_2',n1:'n',n0:'n',measure:'SMD'}).prepared,undefined);
});
test('prepared effects and variances agree with stored metafor to 1e-6',()=>{
  const cases=[];
  for(const rho of ['0.3','0.5','0.7']) cases.push([read(F.smcr,{...smcr,rho}),R['smcr_'+rho]]);
  for(const measure of ['SMD','MD','ROM']) cases.push([read(F.rawarms,{...arms,measure}),R['arms_'+measure]]);
  cases.push([read(F.widecontinuous,{kind:'prepare-continuous',label:'study',m1:'x_1',m0:'x_2',sd1:'SD_1',sd0:'SD_2',n1:'n',n0:'n',people:'each',measure:'SMD'}),R.widecontinuous]);
  for(const [t,ref] of cases) {assert.equal(t.prepared.studies.length,ref.yi.length);t.prepared.studies.forEach((s,i)=>{for(const k of ['yi','vi']) assert.ok(Math.abs(s[k]-ref[k][i])<=1e-6,`${t.prepared.measure} ${k}: ${s[k]} vs ${ref[k][i]}`);});}
});
test('four-cell effects agree with metafor 1e-6; REML fit 1e-4',()=>{
  const t=read(F.cells,{kind:'binary-cells',label:'study',ev1:'tpos',none1:'tneg',ev0:'cpos',none0:'cneg'},[{column:'sex',value:'combined'}]),fx=A.toEffects(t,A.detect(t),{}),fit=A.analyse(fx,{knhaFloor:false});
  fx.studies.forEach((s,i)=>{for(const k of ['yi','vi']) assert.ok(Math.abs(s[k]-R.cells[k][i])<=1e-6);});
  for(const k of ['mu','se','lo','hi','tau2','I2','Q']) assert.ok(Math.abs(fit[k]-R.cells[k])<=1e-4,k);
});
test('preparation fails closed on invalid values, duplicate IDs or ambiguous mappings',()=>{
  for(const rho of ['', '1','-1.1','word']) assert.equal(read(F.smcr,{...smcr,rho}).prepared,undefined);
  for(const text of [F.smcr.replace('15,10,4,20','15,10,0,20'),F.smcr.replace('A,b,','A,a,'),F.smcr.replace('15,10,4,20','15,10,4,2'),F.smcr+'\nD,e,pain,1,2,3']) assert.equal(read(text,{...smcr,rho:'.5'}).prepared,undefined);
  assert.equal(read(F.rawarms.replace('12,3,25','0,3,25'),{...arms,measure:'ROM'}).prepared,undefined);
  assert.equal(read(F.rawarms,{...arms,sd1:'X_mined',measure:'SMD'}).prepared,undefined);
  const cells={kind:'binary-cells',label:'study',ev1:'tpos',none1:'tneg',ev0:'cpos',none0:'cneg'};
  for(const text of [F.cells.replace('4,21','-4,21'),F.cells.replace('4,21','4,2.1'),F.cells.replace('4,21','NA,21')]) assert.equal(A.detect(read(text,cells)).type,null);
});

test('uncertainty conversion refuses ambiguous duplicate headers',()=>{
  const duplicate='study,SMD,SMD,n1,n2\nA,0.4,1.4,20,30\nB,0.2,1.2,25,35';
  const t=read(duplicate,{kind:'smd-groups',label:'study',est:'SMD',n1:'n1',n0:'n2',definition:'g'});
  assert.equal(A.detect(t).type,null);assert.match(A.detect(t).reasons.join(' '),/ambiguous.*SMD/i);
});
test('wide conversion refuses unmatched arm series',()=>{
  const extra='study,treatment1,treatment2,resp1,resp2,resp3,n1,n2,n3\nA,Alpha,Beta,4,5,6,20,20,20\nB,Alpha,Beta,7,8,9,30,30,30';
  const w=read(extra,{kind:'network-wide',label:'study',treat:'treatment1',events:'resp1',total:'n1'});
  assert.equal(A.detect(w).type,null);assert.match(A.detect(w).reasons.join(' '),/arm 3.*treatment/i);
});
