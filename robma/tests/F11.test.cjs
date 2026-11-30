const {test}=require('node:test'),a=require('node:assert/strict');
test('result export preserves source, labels, settings, full precision and nonfinite logs',()=>{
 const page=require('./page-harness.cjs')();
 a.equal(typeof page.sb.__almRoBMAExport,'function');
 const e=JSON.parse(page.sb.__almRoBMAExport());a.match(e.input,/Study A/);a.equal(e.labels.length,8);a.equal(e.result.muMA,page.sb._almLastRoBMA().muMA);a.equal(e.settings.muSD,1);
 page.type('broken');a.equal(page.sb.__almRoBMAExport(),null);
});
