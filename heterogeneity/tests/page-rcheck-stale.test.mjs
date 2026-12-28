import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
// A MATCH verdict must not outlive the numbers it checked: when the page's results change after a check, the
// verdict and R output are cleared and the status says the check is out of date. R runner and DOM are stubbed.
const src=(f)=>fs.readFileSync(new URL('../../'+f,import.meta.url),'utf8');
function mkEl(tag){ const e={tag,attrs:{},style:{},children:[],listeners:{},observers:[],disabled:false,dataset:{},
  setAttribute(k,v){e.attrs[k]=v;}, appendChild(c){e.children.push(c);c.parentNode=e;return c;}, insertBefore(c){e.children.unshift(c);c.parentNode=e;return c;}, get firstChild(){return e.children[0];}, addEventListener(t,f){(e.listeners[t]=e.listeners[t]||[]).push(f);},
  click(){(e.listeners.click||[]).forEach(f=>f());}};
  let text='';
  Object.defineProperty(e,'textContent',{get:()=>text,set(value){text=value;e.observers.forEach(f=>queueMicrotask(f));}});
  return e; }
function setup(){
  const host=mkEl('div'), second=mkEl('div'), byId={}, timers=[], listeners={};
  const document={ querySelector:(s)=>s==='#m'?host:s==='#second'?second:null, querySelectorAll:()=>[], getElementById:(id)=>byId[id]||null,
    addEventListener(t,f){(listeners[t]||= []).push(f);},
    createElement:(t)=>{const e=mkEl(t); Object.defineProperty(e,'id',{get(){return e.attrs.id;}}); const sa=e.setAttribute; e.setAttribute=(k,v)=>{sa(k,v); if(k==='id') byId[v]=e;}; return e;}, body:mkEl('body') };
  let state={k:4,mu:-0.207}, pending=null;
  const ctx={console,document,setTimeout:(f)=>{f();return 0;},setInterval:(f)=>{timers.push(f);return 1;},JSON,Math,
    MutationObserver:class { constructor(f){this.f=f;} observe(el){el.observers.push(this.f);} }};
  ctx.window=ctx; ctx.globalThis=ctx; vm.createContext(ctx);
  ctx.AlmWebR={runR:()=>new Promise(res=>{pending=res;})};
  vm.runInContext(src('heterogeneity/page-rcheck.js'),ctx); vm.runInContext(src('heterogeneity/parity-badge.js'),ctx);
  assert.ok(ctx.AlmPageRCheck.attach({mount:'#m',getState:()=>state,buildScript:()=>'x',filename:'f.R'}));
  const tick=()=>timers.forEach(f=>f());
  return {byId,tick,host,fire:(event)=>(listeners[event]||[]).forEach(f=>f()),
    setState:(s)=>{state=s;},finish:(stdout)=>pending({ok:true,stdout,versions:{webR:'1',metafor:'4'}}),ctx};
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
  await flush();
  const badge=t.host.children.find(e=>e.className==='alm-parity-badge');
  assert.equal(badge.dataset.state,'none'); assert.match(badge.textContent,/out of date/);
  assert.equal(badge.style.background,'#f3f4f6');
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
  assert.equal(t.host.children.filter(e=>e.className==='alm-parity-badge').length,1);
});

for(const event of ['click','input','change','keyup']) {
  test(`${event} invalidates a completed verdict without waiting for the polling timer`,async()=>{
    const t=setup(); t.byId['rcheck-webr'].click(); t.finish('MISMATCH 30/33 agree'); await flush();
    t.setState({k:4,mu:.063}); t.fire(event);
    assert.match(t.byId['rcheck-status'].textContent,/out of date/);
    assert.equal(t.byId['rcheck-out'].textContent,'');
  });
}

test('results changed while R runs are discarded without exposing its output',async()=>{
  const t=setup(); t.byId['rcheck-webr'].click(); t.setState({k:4,mu:.063});
  t.finish('MATCH 33/33'); await flush();
  assert.match(t.byId['rcheck-status'].textContent,/R result discarded/);
  assert.equal(t.byId['rcheck-out'].textContent,'');
  assert.equal(t.byId['rcheck-webr'].disabled,false);
});

test('starting a new check clears the old verdict before the runner emits progress',async()=>{
  const t=setup(); t.byId['rcheck-webr'].click(); t.finish('MATCH 33/33'); await flush();
  t.byId['rcheck-webr'].click(); await flush();
  assert.equal(t.byId['rcheck-out'].textContent,'');
  assert.doesNotMatch(t.byId['rcheck-status'].textContent,/MATCH/);
  assert.equal(t.host.children.find(e=>e.className==='alm-parity-badge').dataset.state,'none');
  t.finish('MATCH 33/33'); await flush();
});

test('value comparisons detect mutations and keep prefixed panels independent',async()=>{
  const t=setup(), first={k:4,mu:-.207}, second={k:4,mu:.1}; t.setState(first);
  t.ctx.AlmPageRCheck.attach({mount:'#second',prefix:'second',getState:()=>second,buildScript:()=>'x'});
  t.byId['rcheck-webr'].click(); t.finish('MATCH 33/33'); await flush();
  t.byId['second-webr'].click(); t.finish('MATCH 10/10'); await flush();
  first.mu=.063; t.tick();
  assert.match(t.byId['rcheck-status'].textContent,/out of date/);
  assert.match(t.byId['second-status'].textContent,/MATCH 10\/10/);
  second.mu=.2; t.tick();
  assert.match(t.byId['second-status'].textContent,/out of date/);
});
