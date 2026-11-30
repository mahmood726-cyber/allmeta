'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(process.env.IPD_TEST_PAGE || path.join(__dirname,'..','ipd-meta-pro.html'),'utf8');
const summary = html.slice(html.indexOf('var overallText = overallTotalCount'),html.indexOf('var summaryColor ='));
const start = html.indexOf('var allPass = overallTotalCount');
const badge = html.slice(start,html.indexOf('webrStatusBadge.style.background',start));
let failures=0;
for(const [total,pass,notChecked,skip,rOnly,want] of [
 [2,2,0,0,3,'2/2 PASS; 3 R-only quantities not compared'],
 [2,2,0,0,1,'2/2 PASS; 1 R-only quantity not compared'],
 [2,2,1,0,0,'2/2 PASS, 1 NOT CHECKED'],
 [2,2,0,1,0,'2/2 PASS, 1 skipped'],
 [2,2,0,0,0,'2/2 PASS']
]) {
 const c={overallTotalCount:total,overallPassCount:pass,overallNotCheckedCount:notChecked,overallSkipCount:skip,overallROnlyCount:rOnly,webrStatusBadge:{}};
 vm.runInNewContext(summary+badge,c);
 console.log(JSON.stringify({counts:[total,pass,notChecked,skip,rOnly],summary:c.overallText,badge:c.webrStatusBadge.textContent}));
 try { assert.equal(c.overallText,want); assert.equal(c.webrStatusBadge.textContent,notChecked||skip ? want : 'All PASS'); }
 catch(e) { failures++; console.log('FAIL',e.message); }
}
assert.equal(failures,0);
