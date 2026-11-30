const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
// Requirement (not a fixed sentence): the page says GOSH patterns are exploratory and that streamed exact results use
// a density grid, and the strict replay template's text snapshot carries the same wording as the page.
test('L22 page and strict replay template disclose scope',()=>{
 const page=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'), tpl=fs.readFileSync(path.join(__dirname,'..','validate/adapter.js'),'utf8');
 for(const phrase of ['patterns are exploratory, not tests of subgroups','streamed exact results: a density grid','do not establish distinct populations','does not by itself establish homogeneous evidence']){
  assert.ok(page.includes(phrase),'page: '+phrase); assert.ok(tpl.includes(phrase),'replay template: '+phrase);
 }
});
