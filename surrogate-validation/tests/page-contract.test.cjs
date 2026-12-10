const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm'),fs=require('node:fs');
const {read}=require('./helpers.cjs');const S=require('../../shared/surrogate-v1.js'),V=require('../view.js');
function page(html,engine) {
 const nodes={};function node(id){return nodes[id] ||= {value:'',innerHTML:'',textContent:'',handlers:{},addEventListener(event,fn){this.handlers[event]=fn;}};}
 const c={document:{getElementById:node},AlmSurrogate:engine,AlmSurrogateView:V};c.window=c;
 vm.createContext(c);for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1],c);
 node('btn-example').handlers.click();return {c,node};
}
test('page wiring renders details, exports only current results and clears on invalid input',()=>{
 const p=page(read('surrogate-validation/index.html'),S);assert.equal(p.c.__lastSurrogate.k,6);assert.equal(p.node('btn-json').disabled,false);
 assert.match(p.node('result').innerHTML,/Full precision result details/);assert.match(p.node('plot').innerHTML,/Plotted trial values/);
 p.node('f-data').value='bad input';p.node('f-data').handlers.input();assert.equal(p.c.__lastSurrogate,null);assert.equal(p.node('plot').innerHTML,'');assert.equal(p.node('btn-json').disabled,true);
});
test('existing example statistic display strings are byte-identical', {skip:!process.env.BASELINE_ENGINE},()=>{
 const old={};vm.runInNewContext(fs.readFileSync(process.env.BASELINE_ENGINE,'utf8'),old);
 const before=page(fs.readFileSync(process.env.BASELINE_PAGE,'utf8'),old.AlmSurrogate),after=page(read('surrogate-validation/index.html'),S);
 const cards=p=>Array.from(p.node('result').innerHTML.matchAll(/<span class="v">([^<]*)<\/span>/g),m=>m[1]);
 assert.equal(cards(before).length,6);assert.deepEqual(cards(after),cards(before));
});
