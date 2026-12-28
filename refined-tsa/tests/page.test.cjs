// Execute the actual inline page handlers with a minimal DOM in Node when browsers cannot launch.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const T = require("../refined-tsa.js");
const html = fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
function page() {
  const elements = new Map(), timers = [];
  function element(id,tagName="DIV",value="") {
    const children={}, events={};
    const el={id,tagName,value,innerHTML:"",textContent:"",events,
      addEventListener:(name,fn)=>{events[name]=fn;},
      querySelector:(s)=>children[s]||(children[s]=element(id+" "+s))};
    elements.set(id,el); return el;
  }
  for (const m of html.matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"[^>]*>/g)) element(m[2],m[1].toUpperCase());
  for (const m of html.matchAll(/<input\b[^>]*\bid="([^"]+)"[^>]*>/g)) elements.get(m[1]).value=m[0].match(/\bvalue="([^"]*)"/)?.[1]||"";
  for (const m of html.matchAll(/<textarea\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g)) elements.get(m[1]).value=m[2];
  for (const m of html.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const opts=[...m[2].matchAll(/<option\b[^>]*value="([^"]+)"[^>]*>/g)];
    elements.get(m[1]).value=(opts.find(o=>o[0].includes("selected"))||opts[0])[1];
  }
  const document={body:{dataset:{}},getElementById:id=>elements.get(id),querySelectorAll:()=>[...elements.values()].filter(e=>e.id.startsWith("f-"))};
  const window={AlmRefinedTSA:T};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{window,document,setTimeout:fn=>timers.push(fn)});
  const flush=()=>{while(timers.length) timers.shift()();}; flush();
  return {window,document,get:id=>elements.get(id),click:id=>{elements.get(id).events.click();flush();},
    fill:(id,value)=>{const e=elements.get(id);e.value=value;e.events[e.tagName==="SELECT"?"change":"input"]?.();}};
}
test("page loads its local engine and renders the simulated example",()=>{
  assert.ok(fs.existsSync(path.join(__dirname,"..",html.match(/<script src="([^"]+)"/)[1])));
  const p=page();
  assert.equal(p.document.body.dataset.ready,"1");
  assert.equal(p.window.__refinedTsaLast.RIS,115490);
  assert.equal(p.window.__refinedTsaLast.looks.length,16);
  assert.match(p.get("summary").innerHTML,/RIS used/);
});
test("edits clear stale results; malformed input is refused; harm is labelled",()=>{
  const p=page();
  p.fill("src","Bad, ,100,20,100");
  assert.equal(p.window.__refinedTsaLast,null);
  assert.match(p.get("status").textContent,/Inputs changed/);
  p.click("btn-run");
  assert.match(p.get("status").innerHTML,/Not computed/);
  assert.equal(p.get("looks").querySelector("tbody").innerHTML,"");
  p.fill("src","S1,80,100,40,100\nS2,180,300,100,300");p.fill("f-adj","fixed");p.click("btn-run");
  assert.match(p.get("summary").innerHTML,/opposite direction/);
  assert.doesNotMatch(p.get("summary").innerHTML,/Efficacy boundary crossed/);
});
test("living page handler locks the design and retains earlier boundaries after adding a trial",()=>{
  const p=page();
  p.fill("src","A,90,500,100,500\nB,260,1400,280,1400");p.fill("f-adj","fixed");p.fill("f-pc","0.2");
  p.click("btn-lock");
  const before=p.window.__refinedTsaLast.looks.map(l=>l.upper);
  p.fill("f-new","C,1,50,25,50");p.click("btn-add");
  const r=p.window.__refinedTsaLast;
  assert.equal(r.looks.length,3);assert.deepEqual(r.looks.slice(0,2).map(l=>l.upper),before);
  assert.equal(r.RIS,3878);assert.equal(r.looks[2].decision,"efficacy");
  assert.match(p.get("living-status").textContent,/Added C/);
});
