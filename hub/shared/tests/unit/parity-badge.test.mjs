import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {classify}=require('../../../../shared/parity-badge.js');
test('no text, or text without a verdict line, is grey, never green',()=>{
  assert.equal(classify('').state,'none'); assert.equal(classify('R script downloaded. Run it with Rscript.').state,'none');
});
test('MATCH n/n is green and shows the count',()=>{
  const c=classify('R (WebR 0.4, metafor 4.8): MATCH 7/7'); assert.equal(c.state,'match'); assert.match(c.label,/7\/7/);
});
test('MISMATCH is red',()=>{ assert.equal(classify('x\nMISMATCH 5/7 agree').state,'mismatch'); });
test('a MATCH count that is not n/n is never green',()=>{ assert.equal(classify('MATCH 5/7').state,'mismatch'); });
test('partial checks are amber, not green',()=>{
  assert.equal(classify('MATCH 3/3 (partial: pooled estimate only; FI/FQ NOT checked, package fragility unavailable)').state,'partial');
  assert.equal(classify('PARTIAL MATCH 4/4').state,'partial');
});
test('WebR failure is an error, and a stale result is not shown as a verdict',()=>{
  assert.equal(classify('WebR failed: no network').state,'error');
  assert.equal(classify('R result discarded: the analysis on the page changed while R was running').state,'none');
});
test('last verdict line wins',()=>{ assert.equal(classify('MISMATCH 1/2 agree\nlater\nMATCH 2/2').state,'match'); });
test('loading in a vm context with a fake document but no timers does not throw (page test harnesses)',async()=>{
  const vm=await import('node:vm'), fs=await import('node:fs');
  const src=fs.readFileSync(new URL('../../../../shared/parity-badge.js',import.meta.url),'utf8');
  const ctx={document:{readyState:'complete',getElementById:()=>null}}; ctx.window=ctx; vm.createContext(ctx);
  assert.doesNotThrow(()=>vm.runInContext(src,ctx));
});
