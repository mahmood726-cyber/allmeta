const {test}=require('node:test'),a=require('node:assert/strict'),p=require('../input.js');
test('refuse every malformed row with its original line and label; accept no partial dataset',()=>{
 const r=p.parse('# comment\nGood, .1, .2\nSuffix, .3junk, .2\nMissing, .2\nZero, .1, 0\nExtra, x, .1, .2\nGood2, .4, .3');
 a.deepEqual(r.errors.map(e=>e.line),[3,4,5,6]); a.deepEqual(r.errors.map(e=>e.label),['Suffix','Missing','Zero','Extra']); a.deepEqual(r.yi,[]);
});
test('decimal grammar, labels, range protection, and page refusal',()=>{
 a.deepEqual(p.parse('A, -1e-2, +.2\nB, 1., 2E-1').yi,[-.01,1]);
 for(const row of ['A, , .2','A, 0x10, .2','A, Infinity, .2','A, .1, 1e-200',', .1, .2']) a.equal(p.parse(row).errors.length,1,row);
 const page=require('./page-harness.cjs')(); page.type('Good,.1,.2\nBad,.2junk,.3\nGood2,.2,.3'); a.equal(page.sb._almLastRoBMA(),null);a.match(page.els.headline.textContent,/line 2.*Bad/);
});
