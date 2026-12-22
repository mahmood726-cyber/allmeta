import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js'), EX=require('../../../../analyse-my-data/examples.js'), R=require('../../../../shared/analysis-report.js');
function ctx(key,edit){
  let text=EX[key].text; if(edit) text=edit(text);
  const t=A.parseTable(text),d=A.detect(t),fx=A.toEffects(t,d,{measure:'RR'}),an=A.analyse(fx,{});
  return {title:'Report',fx,an,findings:A.validate(t,d),interpretation:A.interpret(fx,an),methods:A.methodsText(fx,an,{}),script:A.rScript(t,d,fx,an),measureName:'RR',rcheck:null};
}
test('report holds the page numbers, both plots, and says plainly that R was not run',()=>{
  const c=ctx('binary-bcg'), h=R.build(c);
  assert.ok(h.includes('Pooled RR: '+(c.an.shown.est>=1?c.an.shown.est.toFixed(2):c.an.shown.est.toFixed(3))));
  assert.match(h,/<svg[^>]*aria-label="Forest plot"/); assert.match(h,/<svg[^>]*aria-label="Funnel plot"/);
  assert.match(h,/has <b>not<\/b> been compared with R/); assert.ok(!/<script/i.test(h)); assert.ok(!/https?:\/\//.test(h.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g,'')));
});
test('a verified run states the result and versions instead',()=>{
  const c=ctx('binary-bcg'); c.rcheck={line:'MATCH 5/5',versions:'WebR 0.5.5, metafor 4.8-0'};
  const h=R.build(c); assert.match(h,/MATCH 5\/5/); assert.match(h,/metafor 4\.8-0/); assert.ok(!/has <b>not<\/b>/.test(h));
});
test('study names and messages with markup are escaped everywhere',()=>{
  const c=ctx('binary-bcg'); c.fx.studies[0].label='<script>alert(1)</script>"&'; c.findings=[{severity:'warn',msg:'<img src=x onerror=1>'}]; c.methods='<b>x</b>';
  const h=R.build(c); assert.ok(!/<script>alert/.test(h)); assert.ok(!/<img /.test(h)); assert.ok(!/<b>x<\/b>/.test(h));
  assert.ok(h.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});
test('output is deterministic, and fewer than 3 studies gets no funnel plot',()=>{
  const c=ctx('binary-bcg'); assert.equal(R.build(c),R.build(c));
  const t=A.parseTable('study,yi,sei\nA,0.2,0.1\nB,0.4,0.2'),d=A.detect(t),fx=A.toEffects(t,d,{}),an=A.analyse(fx,{});
  const h=R.build({fx,an,findings:[],interpretation:[],methods:'',script:'',rcheck:null}); assert.ok(!/aria-label="Funnel plot"/.test(h)); assert.match(h,/Fewer than 3 studies/);
});
test('every number in the forest plot is finite (no NaN or Infinity in the SVG)',()=>{
  for(const k of ['binary-bcg','continuous','effect-se','correlation','proportion']){ const t=A.parseTable(EX[k].text),d=A.detect(t),fx=A.toEffects(t,d,{}),an=A.analyse(fx,{});
    const h=R.build({fx,an,findings:[],interpretation:[],methods:'',script:'',rcheck:null}); assert.ok(!/NaN|Infinity|undefined/.test(h.replace(/NA/g,'')),k); }
});
