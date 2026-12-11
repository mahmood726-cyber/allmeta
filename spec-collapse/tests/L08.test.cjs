const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=()=>fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
test('L08: weight selector clearly affects WL only',()=>{
 assert.match(html(),/WL weights/);
 assert.match(html(),/specification table, naive pool and concordance use the entire grid/);
});
