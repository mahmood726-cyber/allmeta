import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const br = require('../../../../shared/benefit-risk-v1.js');
const exporter = require('../../../../benefit-risk/export.js');
const plain = x => JSON.parse(JSON.stringify(x));
function extractor() {
  const p = loadPage('extract/index.html');
  p.ctx.__almExtract.setMeasurePref('auto');
  return p.ctx.__almExtract;
}
test('extract: explicit comparison wins over repeated narrative count and stray fractions', () => {
  const api = extractor();
  for (const prefix of ['', 'At 5/6 sites, 3/4 of participants enrolled. ', 'Bleeding occurred in 5/80 patients. ']) {
    const ex = api.extractRecord({id:'test', abstract:prefix + 'Death occurred in 12/100 patients on drug (12/100 vs 20/100, OR 0.55, 95% CI 0.25 to 1.2).'});
    assert.deepEqual(plain(api.toComparisonStudy(ex).arms).map(a => [a.events,a.n]), [[12,100],[20,100]]);
  }
});
test('extract: deduplication stays within a clause and retains equal explicit arms', () => {
  const api = extractor();
  assert.equal(api.extractEvents('Deaths 12/100 (12/100 vs 20/100).').length, 2);
  assert.equal(api.extractEvents('Deaths 12/100; deaths 12/100.').length, 2);
  assert.equal(api.extractEvents('Deaths 12/100 vs 12/100.').length, 2);
  assert.equal(api.extractEvents('At 5/6 sites, 3/4 of participants enrolled.').length, 0);
});
test('extract: unsupported counts and uncertain arms have visible notes', () => {
  const api = extractor();
  const ex = api.extractRecord({id:'test', abstract:'Death in 15 (30%) of 50. OR 0.55 (95% CI 0.25 to 1.2).'});
  assert.match(ex.eventWarnings.join(' '), /no event counts extracted/i);
  const ambiguous = api.extractRecord({id:'test', abstract:'Deaths 12/100; admissions 20/100. OR 0.55 (95% CI 0.25 to 1.2).'});
  assert.match(ambiguous.eventWarnings.join(' '), /arms could not be identified/i);
});
function registry() { return loadPage('registry-pubbias/index.html', {shared:['shared/ma-core.js','shared/registry-pubbias-v1.js']}); }
test('registry: published duplicate labels are refused in page and shared engine', () => {
  const p = registry();
  const rows = ['a','b','a'].map(label => ({label,est:0.2,se:0.1}));
  const r = p.ctx.AlmRegistryPubbias.assess({published:rows,ghosts:[{label:'a',est:0.3,se:0.1}]});
  assert.equal(r.ok,false); assert.match(r.error,/duplicate.*label/i);
  p.el('f-pub').value='a,0.2,0.1\nb,0.3,0.2\na,0.2,0.1';
  p.fire('btn-run');
  assert.equal(p.ctx.__lastRPB,null);
  assert.match(p.el('result').innerHTML,/duplicate.*label/i);
});
test('registry: cross-list collision warns but calculation remains available', () => {
  const p = registry();
  p.el('f-pub').value='a,0.2,0.1\nb,0.3,0.2'; p.el('f-ghost').value='a,0.3,0.1'; p.fire('btn-run');
  assert.equal(p.ctx.__lastRPB.ok,true);
  assert.match(p.ctx.__lastRPB.warnings.join(' '), /a.*published/i);
  assert.match(p.el('result').innerHTML,/a.*published/i);
});
test('transitivity: refuse mixed-unit column while screening other columns', () => {
  const p = loadPage('transitivity/index.html',{shared:['shared/transitivity-v1.js']});
  p.el('f-transit').value='trial,node,female,age\na,A,45%,50\nb,B,0.4,52'; p.fire('btn-run');
  assert.match(p.el('transit-out').innerHTML,/mark every value with % or none/);
  const r=p.ctx.__lastTransit;
  assert.ok(r); assert.equal(r.modifiers.find(m=>m.name==='female').status,'na');
  assert.notEqual(r.modifiers.find(m=>m.name==='age').status,'na');
  for (const cells of [['45%','40%'],['0.45','0.4']]) {
    p.el('f-transit').value=`trial,node,female\na,A,${cells[0]}\nb,B,${cells[1]}`; p.fire('btn-run');
    assert.doesNotMatch(p.el('transit-out').innerHTML,/mark every value/);
    assert.equal(p.ctx.__lastTransit.modifiers[0].status,'ok');
  }
});
test('multi-outcome: correlation label agrees with tested 0.5 default', () => {
  const h=readFileSync(new URL('../../../../multi-outcome-ma/index.html',import.meta.url),'utf8');
  assert.match(h,/Within-study correlation[^<]*\(default 0\.5\)/);
  assert.match(h,/id="f-rho-within"[^>]*value="0.5"/);
});
test('benefit-risk: repaired weights and reasons survive JSON export', () => {
  for (const weights of [[-1,2],[0,0],[-1,0],[1,2]]) {
    const input={criteria:weights.map((weight,i)=>({id:'c'+i,type:'benefit',weight})), treatments:[0,1].map(i=>({id:'t'+i,perf:{c0:{mean:i},c1:{mean:i+1}}})),iterations:4};
    const r=br.analyze(input); assert.equal(r.ok,true);
    const adjusted=weights.some(w=>w<0)||weights.every(w=>w===0);
    assert.equal(r.weightsAdjusted,adjusted);
    assert.equal(Boolean(r.weightsAdjustmentReason),adjusted);
    assert.equal(JSON.parse(exporter.serialize(input,r)).result.weightsAdjusted,adjusted);
    assert.equal(JSON.parse(exporter.serialize(input,r)).result.weightsAdjustmentReason,r.weightsAdjustmentReason);
  }
});

test('registry: unlabeled numeric engine inputs remain supported', () => {
  const p=registry();
  const r=p.ctx.AlmRegistryPubbias.assess({published:[{est:0.2,se:0.1},{est:0.3,se:0.2}]});
  assert.equal(r.ok,true);
});

test('extract: an outcome reported as n/N of participants is kept; only enrolment counts are left out', () => {
  const api = extractor();
  assert.deepEqual(plain(api.extractEvents('Response occurred in 45/150 of participants on drug vs 30/148 on placebo.')), [{events:45,total:150},{events:30,total:148}]);
  assert.equal(api.extractEvents('At 5/6 sites, 140/150 patients were enrolled.').length, 0);
});
test('extract: a hazard ratio or mean difference without event counts gets no event note', () => {
  const api = extractor();
  for (const abstract of ['Survival was longer (HR 0.70, 95% CI 0.55 to 0.90).', 'A cohort of adults with asthma.'])
    assert.equal(api.extractRecord({id:'test', abstract}).eventWarnings.length, 0);
});
test('registry: rows without a label are pooled, not called duplicates', () => {
  const p = registry();
  p.el('f-pub').value=',0.2,0.1\n,0.3,0.2'; p.el('f-ghost').value=',0.3,0.1'; p.fire('btn-run');
  assert.equal(p.ctx.__lastRPB.ok,true); assert.equal(p.ctx.__lastRPB.warnings.length,0);
});
