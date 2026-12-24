import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
// A MATCH verdict must not outlive the numbers it checked: when the page's results change after a check, the
// verdict and R output are cleared and the status says the check is out of date. R runner and DOM are stubbed.
const src=(f)=>fs.readFileSync(new URL('../../../../'+f,import.meta.url),'utf8');
function mkEl(tag){ const e={tag,attrs:{},style:{},children:[],listeners:{},textContent:'',disabled:false,dataset:{},
  setAttribute(k,v){e.attrs[k]=v;}, appendChild(c){e.children.push(c);c.parentNode=e;return c;}, insertBefore(c){e.children.unshift(c);c.parentNode=e;return c;}, get firstChild(){return e.children[0];}, addEventListener(t,f){(e.listeners[t]=e.listeners[t]||[]).push(f);},
  click(){(e.listeners.click||[]).forEach(f=>f());}}; return e; }
function setup(){
  const host=mkEl('div'), byId={}, timers=[];
  const document={ querySelector:(s)=>s==='#m'?host:null, querySelectorAll:()=>[], getElementById:(id)=>byId[id]||null, addEventListener(){},
    createElement:(t)=>{const e=mkEl(t); Object.defineProperty(e,'id',{get(){return e.attrs.id;}}); const sa=e.setAttribute; e.setAttribute=(k,v)=>{sa(k,v); if(k==='id') byId[v]=e;}; return e;}, body:mkEl('body') };
  let state={k:4,mu:-0.207}, pending=null;
  const ctx={console,document,setTimeout:(f)=>{f();return 0;},setInterval:(f)=>{timers.push(f);return 1;},JSON,Math};
  ctx.window=ctx; ctx.globalThis=ctx; vm.createContext(ctx);
  ctx.AlmWebR={runR:()=>new Promise(res=>{pending=res;})};
  vm.runInContext(src('shared/page-rcheck.js'),ctx); vm.runInContext(src('shared/parity-badge.js'),ctx);
  assert.ok(ctx.AlmPageRCheck.attach({mount:'#m',getState:()=>state,buildScript:()=>'x',filename:'f.R'}));
  const tick=()=>timers.forEach(f=>f());
  return {byId,tick,setState:(s)=>{state=s;},finish:(stdout)=>pending({ok:true,stdout,versions:{webR:'1',metafor:'4'}}),ctx};
}
const flush=()=>new Promise(r=>setImmediate(r));

test('a MATCH verdict is cleared when the page results change after the check',async()=>{
  const t=setup(); t.byId['rcheck-webr'].click(); t.finish('...\nMATCH 33/33\n'); await flush();
  assert.match(t.byId['rcheck-status'].textContent,/MATCH 33\/33/); assert.match(t.byId['rcheck-out'].textContent,/MATCH 33\/33/);
  assert.equal(t.ctx.AlmParityBadge.classify(t.byId['rcheck-status'].textContent+'\n'+t.byId['rcheck-out'].textContent).state,'match');
  t.setState({k:4,mu:0.063}); t.tick();               // page re-run on other data
  const text=t.byId['rcheck-status'].textContent+'\n'+t.byId['rcheck-out'].textContent;
  assert.ok(!/MATCH/.test(text),'verdict still shown: '+text);
  assert.match(t.byId['rcheck-status'].textContent,/out of date/);
  assert.equal(t.byId['rcheck-out'].textContent,''); assert.equal(t.byId['rcheck-out'].style.display,'none');
  const c=t.ctx.AlmParityBadge.classify(text); assert.equal(c.state,'none'); assert.match(c.label,/out of date, re-run Check in R/);
});
test('a verdict stays while the page results are unchanged, and results going away also invalidate it',async()=>{
  const t=setup(); t.byId['rcheck-webr'].click(); t.finish('MATCH 33/33'); await flush();
  t.tick(); t.setState({k:4,mu:-0.207}); t.tick();    // same values, new object
  assert.match(t.byId['rcheck-status'].textContent,/MATCH 33\/33/);
  t.setState(null); t.tick(); assert.match(t.byId['rcheck-status'].textContent,/out of date/);
});
test('after invalidation a new check on the new results shows its own verdict',async()=>{
  const t=setup(); t.byId['rcheck-webr'].click(); t.finish('MATCH 33/33'); await flush();
  t.setState({k:4,mu:0.063}); t.tick();
  t.byId['rcheck-webr'].click(); t.finish('MISMATCH 30/33 agree'); await flush();
  assert.match(t.byId['rcheck-status'].textContent,/MISMATCH 30\/33/);
  t.tick(); assert.match(t.byId['rcheck-status'].textContent,/MISMATCH 30\/33/);
});
