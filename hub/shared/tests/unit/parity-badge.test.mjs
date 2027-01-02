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

// B7 use-case run: after "Download R script" on the TSA page the status line read "R script downloaded. Run it with Rscript
// --vanilla; its last line says MATCH n/n or MISMATCH." and the badge turned red "R check: MISMATCH" with no check run.
test('download instructions that mention MATCH / MISMATCH are not a verdict',()=>{
  for (const t of [
    'R script downloaded. Run it with Rscript --vanilla; its last line says MATCH n/n or MISMATCH.',
    'Downloaded benefit-risk-check.R - run it with Rscript; it ends with MATCH n/n or MISMATCH.',
    'Saved x.R - run it with Rscript; it ends with MATCH n/n or MISMATCH.']) {
    assert.equal(classify(t).state,'none',t); assert.match(classify(t).label,/not run/);
  }
  assert.equal(classify('R script downloaded; it ends with MATCH n/n or MISMATCH.\nMISMATCH 3/5 agree').state,'mismatch');
});

// Found reviewing #1231 / #1389: the shared "Check in R" panel calls attach() after every completed check, and each call
// put another badge above the same panel (two after the first check, one more per check).
test('attach() twice on the same panel leaves one badge; a rebuilt panel gets its own',async()=>{
  const vm=await import('node:vm'), fs=await import('node:fs');
  const src=fs.readFileSync(new URL('../../../../shared/parity-badge.js',import.meta.url),'utf8');
  const mk=()=>{const e={children:[],style:{},dataset:{},textContent:'',className:'',setAttribute(){},
    insertBefore(c){e.children.unshift(c);c.parentNode=e;return c;},appendChild(c){e.children.push(c);c.parentNode=e;return c;},
    get firstChild(){return e.children[0]||null;}};
    Object.defineProperty(e,'nextSibling',{get(){const s=e.parentNode?e.parentNode.children:[];return s[s.indexOf(e)+1]||null;}});return e;};
  let panel=mk(), status=panel.appendChild(mk());
  const ctx={document:{readyState:'loading',addEventListener(){},getElementById:(id)=>id==='rcheck-status'?status:null,createElement:mk}};
  ctx.window=ctx; vm.createContext(ctx); vm.runInContext(src,ctx);
  const badges=(h)=>h.children.filter(c=>c.className==='alm-parity-badge');
  assert.equal(ctx.AlmParityBadge.attach(),true); status.textContent='R: MATCH 3/3';
  assert.equal(ctx.AlmParityBadge.attach(),true); assert.equal(ctx.AlmParityBadge.attach(),true);
  assert.equal(badges(panel).length,1,'badges on one panel');
  const first=panel; panel=mk(); status=panel.appendChild(mk());   // the page rebuilt its results (analyse-my-data does)
  assert.equal(ctx.AlmParityBadge.attach(),true);
  assert.equal(badges(panel).length,1); assert.equal(badges(first).length,1);
});
