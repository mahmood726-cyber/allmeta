const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L20 each study marker exposes an escaped label and keyboard focus target',()=>{
 const {w,d}=page(); w.AlmMvPage.load('"Trial <A> & ""quoted""",1,2,3,4,0\nOther,2,2,4,4,0','cov','A','B');
 const svg=d.getElementById('plot-host').innerHTML;
 assert.match(svg,/tabindex='0' role='img' aria-label='Study: Trial &lt;A&gt; &amp; &quot;quoted&quot;'/);
 assert.match(svg,/<title>Study: Other<\/title>/);
 assert.equal((svg.match(/tabindex='0'/g)||[]).length,2);
});
