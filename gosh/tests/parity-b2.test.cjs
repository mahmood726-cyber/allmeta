const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.join(__dirname, '../parity-b2.js');
const api = () => require(file);
test('mount and script are present', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /id="alm-parity-b2"/);
  assert.match(html, /src="parity-b2.js"/);
});
test('right-closed intervals include lowest endpoint; densities integrate to one', () => {
  // hist documentation: [0,1], (1,3]; counts 3,2; density=count/(n*width).
  const h = api().histogram([0, .5, 1, 2, 3], [0, 1, 3]);
  assert.deepEqual(h.counts, [3,2]);
  assert.deepEqual(h.density, [.6,.2]);
  assert.equal(h.density[0] + 2*h.density[1], 1);
});
test('hist uses the documented 1e-7 median-width edge tolerance', () => {
  assert.deepEqual(api().histogram([1+1e-8, 1+1e-6], [0,1,2,3,4,5]).counts, [1,1,0,0,0]);
});
test('invalid, uncovered, empty and nonfinite input fails closed', () => {
  for (const b of [[0,0,1],[1,0],[0,Infinity],[0]]) assert.throws(()=>api().histogram([0],b), /break/i);
  assert.throws(()=>api().histogram([0,2],[0,1]), /exclude 1 of 2/);
  assert.throws(()=>api().histogram([], [0,1]), /finite|empty/i);
  assert.throws(()=>api().histogram([NaN], [0,1]), /finite/i);
  assert.throws(()=>api().parseBreaks('0,,1'), /break/i);
});
test('automatic explicit edges cover constant and signed observations', () => {
  for (const v of [[0,0,0],[-2,0,3],[2,2]]) {
    const b=api().defaultBreaks(v), h=api().histogram(v,b);
    assert.equal(h.counts.reduce((a,b)=>a+b,0),v.length);
  }
});
test('height is a positive ratio and invalid settings are refused', () => {
  assert.equal(api().height(.25), .25);
  for (const v of ['',0,-1,Infinity,'abc',3]) assert.throws(()=>api().height(v), /height/i);
});
function node(id) {
  return {id, value:'', checked:true, style:{}, dataset:{}, children:[], textContent:'', disabled:false,
    setAttribute(k,v){this[k]=String(v);}, append(...c){this.children.push(...c);},
    replaceChildren(...c){this.children=c;}, addEventListener(e,f){this[e]=f;}, remove(){}, click(){}};
}
function browser() {
  const nodes={}, get=id=>nodes[id] ||= node(id);
  const document={getElementById:get,createElement:node,createElementNS:(_,t)=>node(t),body:node('body')};
  const rows=[{estimate:0,I2:0,members:[1]},{estimate:1,I2:10,members:[2]},{estimate:2,I2:20,members:[1,2]}];
  const window={AlmGoshSummary:{refresh:()=>({rows,n:3,k:2,model:'FE',sampled:false})}};
  const ctx={window,document,console,setTimeout};
  vm.runInNewContext(fs.readFileSync(file,'utf8'),ctx);
  get('b2-height').value='.25'; get('src').value='0,1,A\n2,1,B';get('model').value='FE';get('n-sample').value='5000';
  return {get,window, P:window.AlmGoshParityB2};
}
test('UI contract: both histograms, height, counts and explicit toggles',()=>{
  const {get,P}=browser(); P.refresh();
  assert.equal(get('b2-x-plot').children.filter(n=>n.id==='rect').length, P.state.x.counts.length);
  assert.equal(get('b2-x-plot').height,'100');
  assert.match(get('b2-status').textContent,/3 subset/);
  get('b2-xhist').checked=false; get('b2-xhist').change();
  assert.equal(get('b2-x-plot').hidden,true);
  assert.equal(get('b2-y-plot').hidden,false);
});
test('advantage: invalid breaks report excluded count visibly and clear prior output',()=>{
  const {get,P}=browser(); P.refresh();
  get('b2-xbreaks').value='0,1'; P.refresh();
  assert.match(get('b2-status').textContent,/exclude 1 of 3/);
  assert.equal(P.state,null); assert.equal(get('b2-json').disabled,true);
  assert.equal(get('b2-x-plot').children.length,0);
});
test('advantage: reproducible snapshot includes actual memberships and plotted settings; stale export refused',()=>{
  const {get,P}=browser(); P.refresh();
  const j=JSON.parse(P.json());
  assert.equal(j.schema,'allmeta-gosh-marginals-v1');
  assert.equal(j.inputs.text,get('src').value);assert.equal(j.settings.hh,.25);
  assert.deepEqual(j.rows[2].members,[1,2]);assert.equal(j.histograms.x.counts.reduce((a,b)=>a+b),3);
  assert.match(P.rScript(),/hist\(/);assert.match(P.rScript(),/right=TRUE, include.lowest=TRUE/);
  get('src').value='changed';assert.throws(()=>P.json(),/changed/i);
  assert.equal(get('b2-json').disabled,true);
});
test('input events invalidate the plots and downloads',()=>{
  const {get,P}=browser();P.refresh();get('src').input();
  assert.equal(P.state,null);assert.equal(get('b2-r').disabled,true);
});
test('metafor 5.2.1 rendered layout and default pretty breaks: TODO_R', {skip:'TODO_R: reviewer browser/R oracle; explicit-break arithmetic is tested above'},()=>{});
