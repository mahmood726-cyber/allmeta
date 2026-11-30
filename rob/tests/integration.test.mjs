import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
const root = new URL('../../',import.meta.url);
const read = p => readFileSync(new URL(p,root),'utf8');
// Minimal DOM adapter checks script wiring only; it is not a browser/layout oracle.
function page(html) {
  const nodes=new Map(), downloads=[];
  function node() { return {get outerHTML(){return '<svg viewBox="'+(this.attrs.viewBox||'')+'">'+this.innerHTML+'</svg>';},style:{},attrs:{},children:[],events:{},innerHTML:'',textContent:'',value:'',setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k]??null;},appendChild(n){this.children.push(n);},removeChild(){},querySelectorAll(){return [];},querySelector(){return null;},contains(){return false;},addEventListener(k,f){this.events[k]=f;},click(){if(this.download)downloads.push(this.download);this.events.click?.();}}; }
  const document={getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);},createElement:node,body:node(),activeElement:null};
  const storage=new Map();
  const ctx=vm.createContext({document,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},console,Blob,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout:()=>0,clearTimeout(){},confirm:()=>true});
  ctx.window=ctx;
  for(const m of html.matchAll(/<script(?:\s+src="([^"]+)")?[^>]*>([\s\S]*?)<\/script>/g)) {
    if(m[1]) {const p=new URL(m[1],new URL('rob/index.html',root));vm.runInContext(readFileSync(p,'utf8'),ctx,{filename:m[1]});}
    else if(m[2].trim()) vm.runInContext(m[2],ctx,{filename:'inline.js'});
  }
  return {ctx,nodes,downloads,document,storage};
}
const baseline=execFileSync('git',['show','HEAD:rob/index.html'],{encoding:'utf8'});
function demo(p){p.document.getElementById('btn-demo').events.click();return JSON.parse(JSON.stringify(p.ctx.__almRob.state().studies[0]));}
test('page loads local modules and preserves demo ratings, answers and every cue-score number',()=>{const before=demo(page(baseline));const after=demo(page(read('rob/index.html')));for(const field of ['verdicts','confidence','answers'])assert.deepEqual(after.suggestion[field],before.suggestion[field],field);assert.deepEqual(after.answers,before.answers);assert.equal(after.text,before.text);assert.equal(after.label,before.label);});
test('unconfirmed demo figure refused by wired handler; record export still works',()=>{const p=page(read('rob/index.html'));demo(p);p.document.getElementById('btn-export-svg').events.click();assert.equal(p.downloads.length,0);assert.match(p.document.getElementById('__toast').textContent,/Demo RCT 2021.*D1/);p.document.getElementById('btn-export-record').events.click();assert.deepEqual(p.downloads,['rob-record.json']);const st=p.ctx.__almRob.state().studies[0];st.domains.forEach(d=>st.confirmed[d.id]=true);p.document.getElementById('btn-export-svg').events.click();assert.ok(p.downloads.includes('rob-traffic-light.svg'));});
test('storage-denied synthesis still downloads',()=>{const p=page(read('rob/index.html'));demo(p);p.ctx.localStorage.setItem=()=>{throw new Error('denied');};p.document.getElementById('btn-push-synth').events.click();assert.deepEqual(p.downloads,['rob-assessments-v1.json']);});
