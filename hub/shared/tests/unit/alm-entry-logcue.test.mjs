// A ratio printed on the log scale ("log HR 0.4", "log odds ratio 0.5") must not be logged a second time.
// Before this fix the scale choice was only offered when a value was <= 0, so positive log ratios were
// silently read as natural ratios: log OR 0.5 (0.2 to 0.8) was applied as yi = ln(0.5) = -0.693.
// R reference (R 4.6.0, metafor 5.2.1): conv.wald(out, ci.lb, ci.ub) gives
//   log OR 0.5 (0.2 to 0.8): yi 0.5, sei 0.153064037077396
//   log HR 0.4 (0.2 to 0.6): yi 0.4, sei 0.102042691384931
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url),A=require("../../../../shared/alm-entry.js"),UI=require("../../../../shared/alm-entry-ui.js");
class Element {
  constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.attrs={};this.handlers={};this._text="";this.value="";this.disabled=false;}
  set textContent(v){this._text=String(v);this.children=[];}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join("");}
  appendChild(c){this.children.push(c);c.parent=this;return c;}
  replaceChildren(...cs){this.children=[];this._text="";cs.forEach(c=>this.appendChild(c));}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k];}
  addEventListener(k,fn){(this.handlers[k]||=[]).push(fn);}
  async fire(type){for(const fn of this.handlers[type]||[])await fn({target:this});}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
}
const descendants=el=>[el,...el.children.flatMap(descendants)];
function setup(){
  const doc={createElement(tag){return new Element(tag,this);}},root=new Element("div",doc);
  let applied=null;globalThis.AlmFeaturesState={};
  const panel=UI.mountProvenance(root,{schema:"generic",usedAs:"log ratio",apply(rs){applied=rs;return {ok:true};}});
  const all=()=>descendants(root),button=t=>all().find(e=>e.tagName==="button"&&e.textContent===t);
  const field=t=>all().find(e=>e.tagName==="label"&&e.textContent.startsWith(t))?.children.find(e=>["input","select"].includes(e.tagName));
  const set=async(t,value)=>{const e=field(t);assert.ok(e,t);if(e.type==="checkbox")e.checked=value;else e.value=value;await e.fire(e.tagName==="select"||e.type==="checkbox"?"change":"input");};
  const paste=async text=>{const p=all().find(e=>e.tagName==="textarea");p.value=text;await p.fire("input");await button("Extract candidates").fire("click");};
  const add=async()=>{await set("Choose the source result","0");await button("Add chosen result").fire("click");};
  const complete=async()=>{
    for(const [k,v] of [["Your initials","SM"],["Study label","Smith 2020"],["Full reference","Report"],["Source type","Table"],["Location","1"],["Outcome measured","Mortality"],["Timepoint","12 weeks"],["What was randomised?","individuals"]])if(field(k))await set(k,v);
    for(const k of ["Analysis population","Adjusted for other factors?","Type of value"])if(field(k))await set(k,"not stated");
  };
  return {root,panel,field,set,button,paste,add,complete,applied:()=>applied};
}
const close=(a,b)=>Math.abs(a-b)<=1e-12*Math.max(1,Math.abs(b));
for(const [text,yi,sei] of [
  ["The log odds ratio was 0.5 (95% CI 0.2 to 0.8).",0.5,0.153064037077396],
  ["Mortality: log HR 0.40 (95% CI 0.20 to 0.60)",0.4,0.102042691384931],
]){
  test(`log cue: "${text}" asks for the scale and is not logged twice`,async()=>{
    const c=A.extract(text,"generic").candidates.find(x=>x.kind==="effect_ci");
    assert.equal(c.scaleCue,"log");
    const h=setup();await h.paste(text);await h.add();await h.complete();
    assert.ok(h.field("Ratio scale"),"scale choice is offered for positive values printed as log");
    assert.equal(h.field("I confirm").disabled,true,"confirm waits for the scale choice");
    await h.set("Ratio scale","log");
    assert.equal(h.field("I confirm").disabled,false);
    await h.set("I confirm",true);await h.button("Use these rows").fire("click");
    const row=h.applied()[0];
    assert.ok(close(row.yi,yi),`yi ${row.yi} vs R ${yi}`);assert.ok(close(row.sei,sei),`sei ${row.sei} vs R ${sei}`);
  });
}
test("no log cue: a natural HR keeps the current reading and asks nothing extra",async()=>{
  const c=A.extract("HR 0.7 (95% CI 0.5-0.9)","generic").candidates[0];
  assert.equal(c.scaleCue,undefined);
  const h=setup();await h.paste("HR 0.7 (95% CI 0.5-0.9)");await h.add();await h.complete();
  assert.equal(h.field("Ratio scale"),undefined);assert.equal(h.field("I confirm").disabled,false);
});
test("the word 'log' elsewhere in the sentence is not a log-scale cue",()=>{
  for(const t of ["We used a log-rank test. HR 0.7 (95% CI 0.5-0.9)","Log in to view. Odds ratio 1.4 (95% CI 1.1 to 1.8)"])
    assert.equal(A.extract(t,"generic").candidates.find(x=>x.kind==="effect_ci").scaleCue,undefined,t);
});
