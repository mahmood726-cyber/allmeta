const {test}=require('node:test'),a=require('node:assert/strict');
test('full R download never installs and fails closed on unreviewed package versions',()=>{
 const s=require('./page-harness.cjs')().sb.RobmaFullR.build([.1,.2],[.2,.3],'OR');
 a.doesNotMatch(s,/install.packages/);a.match(s,/packageVersion/);a.match(s,/4\.0\.0/);a.match(s,/stop\(/);a.match(s,/JAGS/);
});
