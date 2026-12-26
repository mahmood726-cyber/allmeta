// The page writes its methods paragraph with shared/methods-text.js, not with the engine's own methodsText().
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
test('the methods paragraph the page shows (shared/methods-text.js) states the floor, and only when asked',()=>{
  const MT=require('../../../../shared/methods-text.js'), base={k:4,measure:'OR',scale:'log',model:'random',estimator:'REML',ci:'hksj'};
  assert.match(MT.write({...base,ciFloor:true}).paragraph,/adjustment, with its variance scale not allowed below 1, with a t distribution on k-1/);
  assert.doesNotMatch(MT.write(base).paragraph,/not allowed below 1/);
  const src=require('fs').readFileSync(new URL('../../../../analyse-my-data/page.js',import.meta.url),'utf8');
  assert.match(src,/ciFloor: an\.knha/);
});
