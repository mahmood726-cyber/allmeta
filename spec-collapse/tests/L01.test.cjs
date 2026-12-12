const {test} = require('node:test');
const assert = require('node:assert/strict');
const {page} = require('./harness.cjs');
test('L01: any refused row prevents a partial analysis and names its line', () => {
 const {ctx,elements} = page();
 for(const bad of ['0.4oops, .2','0,4, 0,1','effect, SE','0.1, -1','0.1, .2, "open']) {
  const text = '.1,.2,A\n.2,.3,B\n.3,.2,C\n'+bad;
  const parsed=ctx.parse(text);
  assert.equal(parsed.studies.length,0, 'invalid input must not return a usable partial dataset');
  assert.match(parsed.errs.join(' '),/line 4/);
  elements.data.value=text; ctx.run();
  assert.equal(ctx.__lastSpec,null);
  assert.equal(elements.cards.innerHTML,'');
  assert.match(elements.banner.textContent,/line 4/);
 }
});
