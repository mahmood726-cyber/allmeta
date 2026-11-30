const {test}=require('node:test');const assert=require('node:assert/strict');
const V=require('../view.js'); const {example,read}=require('./helpers.cjs'); const S=require('../../shared/surrogate-v1.js');
test('F13: plotted trials have escaped identities, numeric axes, clipped fit and data table',()=>{
 const p=example();p[0].label='<script>bad</script>';const r=S.analyze({pairs:p}),h=V.drawScatter(p,r);
 assert.match(h,/<clipPath/);assert.match(h,/clip-path="url\(#surrogate-plot-clip\)"/);
 assert.match(h,/<title>&lt;script&gt;bad&lt;\/script&gt;/);assert.doesNotMatch(h,/<script>/);
 assert.match(h,/<caption>Plotted trial values/);for(const x of p) for(const k of ['s','f','seF']) assert.ok(h.includes('>'+x[k]+'<'));
 assert.ok((h.match(/class="axis-tick"/g)||[]).length>=4);
 assert.match(read('surrogate-validation/index.html'),/AlmSurrogateView.drawScatter\(pairs, r\)/);
});
