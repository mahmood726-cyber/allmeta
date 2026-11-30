const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
test('R verification scope is disclosed in visible text and generated script',()=>{
 const s=fs.readFileSync('robma/r-check.js','utf8');a.match(s,/does not verify rendered text, input parsing or model suitability/);a.doesNotMatch(s,/recomputes every number shown here/);a.match(s,/stored numerical results/);
});
