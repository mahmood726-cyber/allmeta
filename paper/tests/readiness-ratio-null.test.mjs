// Run: node --test paper/tests/readiness-ratio-null.test.mjs
// The "significant while the CI crosses the no-effect line" gate must use the RATIO null (1) whenever the pooled-result bus
// says scale === "ratio" - including when the producer sent no `measure` (forest-plot / heterogeneity omit it unless the user names one).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const dir=fileURLToPath(new URL('../assets/js/',import.meta.url));
function load(analysis,text){
  const PS={state:{analysis,outcomes:[],figures:{}},getField:p=>text[p.replace('studentText.','')]||'',allFieldValues:()=>({})};
  const win={PaperStudio:PS}; win.window=win;
  vm.runInNewContext(fs.readFileSync(dir+'paper-readiness-checks.js','utf8'),{window:win,document:{querySelector:()=>null},console});
  return PS;
}
const issues=(PS)=>Array.from(PS.runReadinessCheck('clean').issues).filter(i=>/no-effect line/.test(i.msg)).map(i=>String(i.field));
const claim={coverFinding:'The drug significantly reduced events versus placebo in this review of six trials overall.'};
test('ratio scale with NO measure name: a CI 0.78-1.06 crossing 1 blocks a "significantly" claim',()=>{
  const PS=load({effectMeasure:'effect',effectScale:'ratio',ciLower:'0.78',ciUpper:'1.06'},claim);
  assert.deepEqual(issues(PS),['studentText.coverFinding']);
});
test('named ratio measure still works (OR) and IRR is recognised',()=>{
  for(const m of['OR','IRR','rate ratio'])assert.deepEqual(issues(load({effectMeasure:m,ciLower:'0.78',ciUpper:'1.06'},claim)),['studentText.coverFinding'],m);
});
test('linear scale: CI crossing 0 is flagged; CI 0.78-1.06 on a linear scale (does not cross 0) is not',()=>{
  assert.deepEqual(issues(load({effectMeasure:'MD',effectScale:'linear',ciLower:'-0.5',ciUpper:'0.4'},claim)),['studentText.coverFinding']);
  assert.deepEqual(issues(load({effectMeasure:'MD',effectScale:'linear',ciLower:'0.78',ciUpper:'1.06'},claim)),[]);
});
test('a ratio CI that excludes 1 raises nothing',()=>{
  assert.deepEqual(issues(load({effectMeasure:'effect',effectScale:'ratio',ciLower:'0.60',ciUpper:'0.90'},claim)),[]);
});
test('loadRapidMetaData copies the bus scale into analysis.effectScale',()=>{
  const src=fs.readFileSync(dir+'paper-studio.js','utf8');
  assert.match(src,/a\.effectScale\s*=\s*r\.scale/);
});
