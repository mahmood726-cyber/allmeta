const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
// Synthetic teaching example, extracted from the actual page rather than copied numbers.
function example() {
  const h = read('surrogate-validation/index.html');
  const body = h.match(/function loadExample\(\) \{([\s\S]*?)\n    \}/)[1];
  const field = {};
  vm.runInNewContext(body, {$:()=>field, run(){}, toast(){}});
  return field.value.split('\n').filter(l=>l && l[0]!=='#').map(l=>{
    const [label,s,f,seF]=l.split(','); return {label:label.trim(),s:+s,f:+f,seF:+seF};
  });
}
function rverify(result, pairs, protocol='https:') {
  const context = {window:{__lastSurrogate:result,__lastSurrogatePairs:pairs},
    document:{readyState:'loading',addEventListener(){}},location:{href:protocol+'//local/',protocol}};
  vm.runInNewContext(read('surrogate-validation/r-verify.js'),context);
  return context.window.AlmSurrogateRVerify;
}
module.exports={read, example, rverify};
