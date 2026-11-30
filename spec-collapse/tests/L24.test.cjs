const {test}=require('node:test'),assert=require('node:assert/strict');
const {page}=require('./harness.cjs');
test('L24: local result semantics and text trimfill labels',()=>{
 const {html,elements}=page();
 assert.match(html,/<div id="banner" role="status" aria-live="polite">/);
 assert.match(html,/tabindex="0" role="region" aria-label="Specification results"/);
 assert.match(html,/<caption>.*k includes imputed studies/);
 assert.equal((html.match(/<th scope="col">/g)||[]).length,7);
 assert.match(elements.specs.innerHTML,/<td>yes<\/td>/);
 assert.match(elements.specs.innerHTML,/<td>no<\/td>/);
});
