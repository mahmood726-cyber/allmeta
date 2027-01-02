import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = p => fs.readFileSync(new URL(p, root), 'utf8');
const RC = require('../../../../shared/rob-core.js');
const check = require('../../../../shared/rob2-check.js');
const NM = require('../../../../shared/nma-multiarm-v1.js');
// Execute the page's own compute functions, without browser dependencies.
function functions(path, start, end, exports) {
  const source = read(path), ctx = vm.createContext({window: {}, document: {getElementById: () => ({addEventListener() {}})}});
  vm.runInContext(source.slice(source.indexOf(start), source.indexOf(end)) + '\nthis.api = {' + exports + '};', ctx);
  return ctx.api;
}
test('RoB core D1 agrees with the shared RoB2 algorithm for all 125 combinations', () => {
  const values = ['Y','PY','PN','N','NI'];
  for (const a of values) for (const b of values) for (const c of values) {
    const answers = {'1.1':a,'1.2':b,'1.3':c};
    assert.equal(RC.ROB2_DOMAINS[0].judge(answers), check.derive('D1', answers).judgement, JSON.stringify(answers));
  }
});
const {validate} = functions('prisma-flow/index.html', 'function validate(s)', 'function inputWarnings()', 'validate');
const keys = ['db','reg','removed','removedDup','removedAuto','removedOther','screened','excludedScreen','sought','notRetrieved','assessed','excludedEligible','websites','organisations','citations','otherSought','otherNotRetrieved','otherAssessed','otherExcluded','studies','reports'];
const zero = () => Object.fromEntries(keys.map(k => [k,0]));
for (const [name, changes, pattern, blank] of [
  ['screening',{db:10},/Records screened/, 'screened'],
  ['seeking',{db:10,screened:10},/Reports sought \(0\)/, 'sought'],
  ['assessment',{sought:10},/Reports assessed \(0\)/, 'assessed'],
  ['other assessment',{websites:10,otherSought:10},/Other methods: reports assessed \(0\)/, 'otherAssessed'],
  ['included reports',{reports:1},/Reports of included studies \(1\) should equal/, 'assessed'],
]) test('PRISMA reconciles explicit zero: ' + name, () => {
  const state = {...zero(),...changes,_blank:[]};
  assert.ok(validate(state).some(w => pattern.test(w)), JSON.stringify(validate(state)));
  assert.ok(!validate({...state,_blank:[blank]}).some(w => pattern.test(w)), 'blank is not zero');
});
test('PRISMA removal split: optional, its boxes start at 0, and checked once given', () => {
  assert.ok(!validate({...zero(),removed:10,_blank:[]}).some(w => /split of removed/.test(w)));
  assert.ok(validate({...zero(),removed:10,removedDup:4,_blank:[]}).some(w => /split of removed/.test(w)));
});
test('PRISMA consistent explicit zeros have no warnings', () => assert.equal(validate({...zero(),_blank:[]}).length,0));
const power = functions('powerma/index.html', 'function qnorm(', 'function clearResult(', 'sampleSize,inputError');
const inputs = {alpha:0.05,power:0.8,ratio:1,md:0.2,sdC:1};
test('PowerMA equal-arm total is the sum of rounded arm sizes', () => {
  const r = power.sampleSize('continuous',inputs);
  assert.equal(r.nPerArm,393);
  assert.equal(r.totalN,785); // the formula's total rounded up, equal to RTSA ris(); two equal arms need 2 x 393 (page note)
});
test('PowerMA refuses D2 below I2 and accepts equal or greater D2', () => {
  assert.match(power.inputError('continuous',inputs,0.5,0.4), /D² must be at least I²/);
  assert.equal(power.inputError('continuous',inputs,0.5,0.5),'');
  assert.equal(power.inputError('continuous',inputs,0.5,0.6),'');
});
test('NMA exact extreme-scale fit retains zero Q and B-C contrast', () => {
  const rows = [['T','A','B',1e10],['T','A','C',1e10],['T','B','C',0],['U','A','B',1e10]].map(([study,t1,t2,est])=>({study,t1,t2,est,se:1e-7}));
  for (const model of ['fe','re']) for (const ref of ['A','B','C']) {
    const r = NM.fit(rows,{ref,model});
    assert.ok(r.ok,r.error);
    assert.equal(r.Q,0,`${model}/${ref}: Q=${r.Q}`);
    const d = t => t===ref ? 0 : r.d[r.nonref.indexOf(t)];
    assert.equal(d('C')-d('B'),0);
    assert.equal(d('B')-d('A'),1e10);
  }
});


test('RoB browser script order supports reviewer D1 edits', () => {
  const ctx = vm.createContext({}); ctx.window = ctx;
  const html = read('rob/index.html');
  const paths = [...html.matchAll(/<script src="([^"\n]+)"/g)].map(m => m[1]);
  for (const path of paths.filter(p => /rob2-check\.js|rob-core\.js|RobEdit\.js/.test(p))) {
    vm.runInContext(read('rob/' + path),ctx);
  }
  const st = {answers:{D1:{'1.1':'Y','1.2':'Y','1.3':'N'}},suggestion:{verdicts:{},support:{},cues:{},confidence:{}}};
  ctx.RobEdit.answer(st,'D1','1.3','Y',ctx.RobCore);
  assert.equal(st.suggestion.verdicts.D1,'some');
});

test('PowerMA page renders whole arms and clears results for D2 below I2', () => {
  const values = {outcome:'continuous',alpha:'0.05',power:'0.8',ratio:'1',md:'0.2','sd-c':'1',i2:'0',d2:'0'};
  const elements = {}, listeners = {};
  const el = id => elements[id] ||= {value:values[id] || '',innerHTML:'',style:{},
    addEventListener(event,fn) { listeners[id+event]=fn; },insertAdjacentHTML() {},
    textContent:'',querySelector:()=>null};
  const ctx = vm.createContext({document:{getElementById:el,querySelector:()=>null,addEventListener() {}},setTimeout() {}});
  ctx.window=ctx;
  const script = [...read('powerma/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m => m[1].includes('function sampleSize('))[1];
  vm.runInContext(script,ctx);
  assert.match(el('tbl-body').innerHTML, /<td>393<\/td><td>785<\/td>/);
  assert.equal(ctx.__almLastPowerMA().single_study_total_n,785);
  el('i2').value='50'; el('d2').value='40'; listeners['btn-runclick']();
  assert.match(el('tbl-body').innerHTML,/Not computed: D\u00b2 must be at least I\u00b2/);
  assert.equal(el('plot').innerHTML,'');
  assert.equal(ctx.__almLastPowerMA(),null);
});

test('PowerMA stored R raw results retain parity, totals included', () => {
  for (const c of JSON.parse(read('powerma/tests/fixtures/powerma-oracle.json'))) {
    const r = power.sampleSize(c.params.outcome,c.params);
    assert.ok(Math.abs(r.nPerArmRaw-c.nPerArmRaw)<1e-6);
    assert.ok(Math.abs(r.totalNRaw-c.totalNRaw)<1e-6);
    assert.equal(r.totalN,c.totalN);
  }
});


test('NMA refuses nonzero corrections that cannot be represented beside extreme offsets', () => {
  const rows = [['T','A','B',1e10],['U','A','C',1e10],['V','B','C',2e-7]].map(([study,t1,t2,est])=>({study,t1,t2,est,se:1e-7}));
  const r = NM.fit(rows,{ref:'A',model:'fe'});
  assert.equal(r.ok,false);
  assert.match(r.error,/numerically unresolved contrast/);
});
