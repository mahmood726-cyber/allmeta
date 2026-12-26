'use strict';
// Minimal event/element double, not a browser or accessibility test.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const app = path.resolve(__dirname, '..');
function page() {
  class Element {
    constructor(value='') { this.value=value; this.children=[]; this.dataset={}; this.style={}; this.events={}; this.attrs={}; this._html=''; this.textContent=''; }
    set innerHTML(s) { this._html=s; this.children=[]; } get innerHTML() { return this._html; }
    appendChild(c) { this.children.push(c); return c; } replaceChildren(...c) { this.children=c; this._html=''; }
    setAttribute(k,v) { this.attrs[k]=v; } removeAttribute(k) { delete this.attrs[k]; } getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(k,f) { (this.events[k] ||= []).push(f); }
    dispatch(k) { for(const f of this.events[k] || []) f({target:this,currentTarget:this}); }
    click() { this.dispatch('click'); } select() {} focus() {} remove() {}
    querySelectorAll() { return []; }
  }
  const elements=new Map();
  const document={getElementById(id) { if(!elements.has(id)) elements.set(id,new Element()); return elements.get(id); },createElement:()=>new Element(),body:new Element(),execCommand:()=>false};
  const html=fs.readFileSync(path.join(app,'index.html'),'utf8');
  for(const m of html.matchAll(/<input\b[^>]*id="([^"]+)"[^>]*>/g)) { const v=m[0].match(/value="([^"]*)"/); if(v) document.getElementById(m[1]).value=v[1]; }
  const pending=new Map(); let n=0;
  const setTimeout=(fn)=>{ pending.set(++n,fn); return n; }, clearTimeout=id=>pending.delete(id);
  const window={matchMedia:()=>({matches:false})}, navigator={};
  const ctx=vm.createContext({window,document,navigator,console,setTimeout,clearTimeout,matchMedia:window.matchMedia,URL,Blob,performance:{now:()=>0}});
  const allowed=/^(\.\.\/shared\/(multivariate-ma|stats-qt|build-info)\.js|plus\.js|plus-ui\.js|input\.js|kept-fit\.js|page-tools\.js)$/;
  for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src=m[1].match(/src="([^"]+)"/);
    if(src && !allowed.test(src[1])) continue;
    // Only the app inline IIFE; other shared boot scripts are outside this contract.
    if(!src && !m[2].includes('var EXAMPLE')) continue;
    vm.runInContext(src?fs.readFileSync(path.join(app,src[1]),'utf8'):m[2],ctx);
  }
  return {w:window,d:document,navigator,pending,ctx};
}
module.exports={page,clone:x=>JSON.parse(JSON.stringify(x))};
