const {test}=require('node:test'),a=require('node:assert/strict'),f=require('../format.js');
test('large BFs use four significant digits consistently above 1e5',()=>{
 for(const x of [1e5,123456.789,9.99e20,1e21]) a.equal(f.fmtBF(x,Math.log(x)),x.toExponential(3));
 a.equal(f.fmtBF(6.738859,Math.log(6.738859)),'6.74');a.equal(f.fmtBF(2.698955,Math.log(2.698955)),'2.70');
 a.equal(f.fmtBF(1e-5,Math.log(1e-5)),'1.000e-5');a.equal(f.fmtBF(Infinity,900),'7.329e+390');
});
