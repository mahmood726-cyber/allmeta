import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const P=require('../../../../shared/methods-panel.js');
globalThis.AlmMethodsText=require('../../../../shared/methods-text.js');

const spec={k:6,measure:'OR',scale:'log',model:'random',estimator:'PM',ci:'hksj-floor',prediction:true,heterogeneity:true,
  software:{name:'the Ahmadmeta "Forest plot" page'},result:{estimate:-0.5,lo:-0.9,hi:-0.1,tau2:0.1,I2:50,onLogScale:true,piLo:-1.4,piHi:0.4}};

test('text and markdown carry methods, results and references',()=>{
  const b=P.build(spec,'T');
  assert.match(b.text,/^Methods\n/);
  assert.match(b.text,/Paule-Mandel/);
  assert.match(b.text,/variance multiplier is not allowed to fall below 1/);
  assert.match(b.text,/pooled OR was 0\.61 \(95% CI 0\.41 to 0\.90\)/);
  assert.match(b.markdown,/^## T/);
  assert.match(b.text,/References\n1\. /);
});
test('nothing unused is named, and gaps stay out of the copied text',()=>{
  const b=P.build(spec);
  assert.ok(!/Egger|REML|DerSimonian|leave|sensitivity/i.test(b.r.paragraph));
  assert.ok(b.r.missing.some(m=>/sensitivity/.test(m)));
  assert.ok(!/Still to add|sensitivity analyses/.test(b.text));
});
test('no result yet: no invented numbers',()=>{
  const s=Object.assign({},spec); delete s.result;
  const b=P.build(s);
  assert.match(b.text,/no pooled result to report yet/);
  assert.ok(!/\d\.\d\d \(95% CI/.test(b.text));
});
test('page-supplied sentences and results text replace the pooled-effect wording',()=>{
  const b=P.build({k:8,measure:'GEN',model:'random',estimator:'PM',heterogeneity:false,coveredByExtra:['heterogeneity','confidence interval'],
    resultsText:'Slope 0.01.',extraMethods:['One moderator was used.']});
  assert.match(b.text,/One moderator was used\./);
  assert.match(b.text,/Results\nSlope 0\.01\./);
  assert.ok(!b.r.missing.some(m=>/heterogeneity|confidence interval/.test(m)));
});
test('forest plot: a difference measure with exponentiated axis writes no text',()=>{
  const fs=require('node:fs');
  const html=fs.readFileSync(new URL('../../../../forest-plot/index.html',import.meta.url),'utf8');
  assert.match(html,/meas === "MD" \|\| meas === "SMD" \|\| meas === "RD"\)\) \{\s*return \{ blocked:/);
  assert.match(html,/var ratio = s\.scale === "exp" \|\| isRatio;/);
});
