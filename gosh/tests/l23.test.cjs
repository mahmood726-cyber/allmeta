const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
// Requirement (not a fixed sentence): the page says the built-in BCG demonstration uses rounded inputs, and the strict
// replay template's text snapshot carries the same wording.
test('L23 page and strict replay template disclose scope',()=>{
 for(const p of ['index.html','validate/adapter.js'])assert.ok(fs.readFileSync(path.join(__dirname,'..',p),'utf8').includes('The BCG demo uses rounded inputs.'),p);
});
