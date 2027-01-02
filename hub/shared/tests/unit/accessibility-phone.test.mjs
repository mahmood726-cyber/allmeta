import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
const pages = ['heterogeneity','nma','powerma','mcid','bucher','dta-sroc','influence','evalue','fragility'];
test('F1: DTA grid and axis mount can shrink', () => {
 const s=read('dta-sroc/index.html');
 for(const r of [/grid-template-columns:\s*minmax\(0,\s*1fr\)/, /\.panel\s*\{[^}]*min-width:\s*0/, /#alm-axis-mount\s*\{[^}]*min-width:\s*0;\s*overflow-x:\s*auto/]) assert.match(s,r);
});
for(const page of pages) test('F2: '+page+' has a persistent result summary updated by its run', () => {
 const s=read(page+'/index.html');
 const node=s.match(/<[^>]+id="analysis-status"[^>]*>/)?.[0];
 assert.ok(node); assert.match(node,/role="status"/); assert.match(node,/aria-live="polite"/); assert.doesNotMatch(node,/\shidden[\s>=]/);
 assert.match(s,/getElementById\(['"]analysis-status['"]\)\.textContent\s*=/);
});
test('F2: search announces messages and counts', () => {
 const s=read('search/index.html');
 assert.match(s,/<[^>]+id="msg"[^>]*aria-live="polite"/);
 assert.match(s,/<[^>]+id="stats"[^>]*role="status"/);
});
test('F3: CSV paste has an accessible name', () => assert.match(read('hub/shared/csv-upload.js'), /<textarea[^>]*aria-label(?:ledby)?="/));
for(const page of ['funnel-plot','tsa']) test('F4: '+page+' chart has result-based alternative', () => {
 const s=read(page+'/index.html');
 assert.match(s,/role=\\"img\\" aria-label=\\"/);
 assert.match(s,/95% CI/); assert.match(s,/studies/);
});
test('F5: shared keyboard focus outline', () => assert.match(read('hub/app-style.css'), /button:focus-visible\s*\{[^}]*outline:\s*2px solid #1a4f8b[^}]*outline-offset:\s*2px/));
test('F6: compact controls and checkbox labels have 24px targets', () => {
 const s=read('hub/app-style.css');
 for(const id of ['alm-mp-copy','alm-mp-txt','alm-mp-md','mp-run','mp-csv','parity-run']) assert.match(s,new RegExp(String.raw`#${id}[\s\S]*?min-height: 24px`));
 assert.match(s,/label:has\(input\[type="checkbox"\]\)/); assert.match(s,/label:has\(input\[type="radio"\]\)/);
 assert.match(read('median-to-mean/index.html'),/button\s*\{[^}]*min-height:\s*24px/);
});
test('F7: screen back link has explicit contrasting colours', () => {
 const s=read('screen/index.html');
 assert.match(s,/\.screen-navigation #hub-back\s*\{[^}]*color:\s*#1a4f8b[^}]*background:\s*#e8f3f1/);
 const lum=h=>{const c=h.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
 assert.ok((lum('e8f3f1')+.05)/(lum('1a4f8b')+.05)>=4.5);
});

test('F2: lifecycle keeps opted-in result summaries exposed', () => {
 const s=read('hub/shared/analysis-lifecycle.js');
 assert.match(s,/data-live-summary/);
});
test('F4: NMA host is a network graph, labelled without invented estimates', () => {
 const s=read('nma/index.html');
 assert.match(s,/Network graph: /); assert.match(s,/role=\\"img\\" aria-label=\\"/);
});

// Execute the page's SVG-opening statement with deterministic chart inputs.
for (const page of ['funnel-plot', 'tsa', 'nma']) test('F4 runtime: '+page+' label uses the current chart values', () => {
 const line=read(page+'/index.html').split('\n').find(s=>s.includes('p.push("<svg') || s.includes('parts.push("<svg'));
 const out=[];
 vm.runInNewContext(line,{p:out,parts:out,W:720,H:500,studies:[{},{}],fe:{mu:.5,lo:.2,hi:.8},fmt:x=>String(x),escapeXml:x=>x,
  series:[{cumMu:.5,cumSE:.1}],Z975:1.959963984540054,treatments:['A','B'],rows:[{study:'one'},{study:'two'},{study:'two'}]});
 assert.match(out[0],/role="img" aria-label="/);
 assert.match(out[0],/2 studies/);
 if(page!=='nma') {assert.match(out[0],/estimate 0.5/);assert.match(out[0],/95% CI/);}
});
test('F4 runtime: Doi label uses the same fixed-effect pool as the funnel',()=>{
 const line=read('funnel-plot/index.html').split('\n').find(s=>s.includes('const p = ["<svg'));
 const svg=vm.runInNewContext(line+'; p[0]',{W:420,H:220,k:3,fe:{mu:.5,lo:.2,hi:.8},fmt:x=>String(x),escapeXml:x=>x});
 assert.match(svg,/role='img' aria-label='Doi plot: 3 studies; fixed-effect estimate 0.5, 95% CI 0.2 to 0.8/);
});
test('edited inline page scripts parse without executing browser or network code',()=>{
 for(const page of [...pages,'funnel-plot','tsa','search','screen','median-to-mean']) {
  for(const m of read(page+'/index.html').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
   if(/\bsrc=|application\/ld\+json/.test(m[1])) continue;
   new vm.Script(m[2],{filename:page+'/index.html'});
  }
 }
});
