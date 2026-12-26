const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.resolve(__dirname, '../..');
function page(html = fs.readFileSync(path.join(root,'fragility/index.html'),'utf8')) {
  const els = {};
  function el(id) { return els[id] ||= {value: id === 'measure' ? 'OR' : '', innerHTML:'', textContent:'', disabled:false, style:{}, events:{}, addEventListener(k,f){this.events[k]=f;}}; }
  const ctx = {console, document:{getElementById:el},}; ctx.window=ctx; vm.createContext(ctx);
  for (const f of ['shared/ma-core.js','shared/fragility.js','fragility/page-policy.js']) {
    if(fs.existsSync(path.join(root,f))) vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx);
  }
  for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) if(!/src=/.test(m[1])) vm.runInContext(m[2],ctx);
  return {ctx,el};
}
module.exports={page};
