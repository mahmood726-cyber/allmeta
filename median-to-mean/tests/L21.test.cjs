const {test}=require('node:test');
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
test('results have a named keyboard-focusable overflow region and shrinking panels',()=>{
 assert.match(html,/<div class="table-scroll" role="region" aria-label="Estimated results table" tabindex="0">\s*<table/);
 assert.match(html,/\.table-scroll\s*\{[^}]*overflow-x:\s*auto/);
 assert.match(html,/\.panel\s*\{[^}]*min-width:\s*0/);
 assert.match(html,/@media \(max-width:480px\)\s*\{\s*\.grid-3\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
});
