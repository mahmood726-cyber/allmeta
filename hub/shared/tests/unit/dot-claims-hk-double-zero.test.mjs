import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),A=require('../../../../shared/analyse-my-data.js');
const data=text=>{const t=A.parseTable(text),d=A.detect(t),fx=A.toEffects(t,d,{});return {t,d,fx};};
test('ordinary HK wording acknowledges narrower intervals, including identical effects',()=>{for(const csv of ['A,.1,1000\nB,.2,1000\nC,.3,1000','A,.1,.2\nB,.1,.2\nC,.1,.2']){const {t,d,fx}=data('study,yi,sei\n'+csv),a=A.analyse(fx),text=A.recommend(d,fx,a,A.validate(t,d)).cautions.join(' ');assert.doesNotMatch(text,/wider and safer/);assert.match(text,/narrower/);}});
test('all double-zero OR data cannot yield a pooled effect',()=>{const {fx}=data('study,events1,n1,events0,n0\nA,0,25,0,100\nB,0,25,0,100');assert.throws(()=>A.analyse(fx),/no events|double.zero/i);});
test('mixed data explicitly flag double-zero inclusion',()=>{const {t,d,fx}=data('study,events1,n1,events0,n0\nA,0,25,0,100\nB,10,25,20,100');assert.ok(Number.isFinite(A.analyse(fx).mu));assert.match(A.recommend(d,fx,null,A.validate(t,d)).cautions.join(' '),/double.zero|no events in either/i);});
