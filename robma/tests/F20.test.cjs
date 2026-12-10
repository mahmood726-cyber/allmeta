const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
test('automatic results are live and R output is labelled and focusable',()=>{
 const h=fs.readFileSync('robma/index.html','utf8'),r=fs.readFileSync('robma/r-check.js','utf8');
 for(const id of ['headline','r-note']) a.match(h,new RegExp('id="'+id+'"[^>]*role="status"[^>]*aria-live="polite"'));
 a.match(r,/<pre id="r-check-out"[^>]*tabindex="0"[^>]*aria-label="R verification output"/);
});
