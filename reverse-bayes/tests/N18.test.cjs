const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('result details form a live region and table headers identify rows',()=>{
 const html=page().html;
 assert.match(html,/<section[^>]*aria-label="Results"[^>]*aria-live="polite"[^>]*aria-atomic="true"/);
 const table=html.match(/<table id="tbl"[\s\S]*?<\/table>/)[0];
 assert.equal((table.match(/<th scope="row">/g)||[]).length,5);
 assert.doesNotMatch(table,/<th>/);
});
