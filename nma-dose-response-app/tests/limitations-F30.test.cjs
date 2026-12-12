const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(process.env.P61_TEST_HTML || path.join(__dirname,'../index.html'),'utf8');
// Balance braces only on closing characters; keep the extracted statistical comparison unchanged.
function extract(name){const i=html.indexOf('function '+name+'(');let d=0;for(let k=html.indexOf('{',i);k<html.length;k++){if(html[k]==='{')d++;else if(html[k]==='}' && --d===0)return html.slice(i,k+1);}throw Error(name);}
const c=vm.createContext({Number,Math,isFinite,String});vm.runInContext(['esc','fmtNum','webrTol','checkMatch','buildComparisonTable','renderWebrResults'].map(extract).join('\n'),c);
test('F30: absent comparator objects and null metrics cannot count as agreement',()=>{
 const r={effect:0,se:.1,tau2:0,I2:0,Q:0,ci_lb:-.2,ci_ub:.2},a={effect:0,se:.1,tau2:0,I2:0,Q:0,ci:{lower:-.2,upper:.2}};
 assert.equal(c.checkMatch(r,a),true);
 console.log('missing comparator verdict',c.checkMatch(r,null));assert.equal(c.checkMatch(r,null),false);
 assert.equal(c.checkMatch(r,{...a,tau2:null}),false);assert.equal(c.checkMatch({...r,tau2:null},a),false);
});

test('F30: missing or skipped pools cannot produce an agreement verdict',()=>{
 const r={effect:0,se:.1,tau2:0,I2:0,Q:0,ci_lb:-.2,ci_ub:.2};
 for(const pools of [[],[{name:'A',k:1,skip:true}],[{name:'A',k:2,rData:r,appData:null}]]) {
  const container={innerHTML:''};c.renderWebrResults(container,pools,pools.length?null:r,null,null,'DL test');
  console.log('rendered verdict',container.innerHTML.replace(/<[^>]+>/g,' ').slice(-220));
  assert.match(container.innerHTML,/Comparison incomplete or mismatched/);
  assert.doesNotMatch(container.innerHTML,/arithmetic agrees/);
 }
});
