const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const s=fs.readFileSync(path.join(__dirname,'../exact-ui.js'),'utf8');
test('L21 narrow exact Y ticks are distinct, default ticks unchanged',()=>{
 const fn=s.match(/  function yTickLabels\(values\) \{[\s\S]*?\n  }/);assert.ok(fn);
 const ctx={};vm.createContext(ctx);vm.runInContext(fn[0],ctx);
 for(const values of [[.1,.11,.12,.13,.14],[1,1.000000001,1.000000002,1.000000003,1.000000004]])assert.equal(new Set(ctx.yTickLabels(values)).size,5);
 assert.equal(JSON.stringify(ctx.yTickLabels([0,25,50,75,100])),JSON.stringify(['0','25','50','75','100']));
 assert.match(s,/yLabels\[i\]/);
});
test('L21 exact progress has an accessible name',()=>assert.match(s,/<progress[^>]*aria-label="Exact enumeration progress"/));
