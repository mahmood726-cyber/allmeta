const {test}=require('node:test');const assert=require('node:assert/strict');const format=require('../src/ui/outputFormat');
test('chart table serialization preserves all values and escapes model labels',()=>{
 assert.equal(typeof format.chartTableHTML,'function');
 const html=format.chartTableHTML(['Cycle','<script>'],[[0,0],[1,-1.25]]);
 assert.match(html,/<th scope="col">Cycle<\/th>/);assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('<script>'));
 assert.equal((html.match(/<tr>/g)||[]).length,3);assert.match(html,/<td>0<\/td><td>0<\/td>/);assert.match(html,/<td>1<\/td><td>-1.25<\/td>/);
});
