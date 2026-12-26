const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.resolve(__dirname, '../..');
module.exports = function page() {
  const els = {};
  const mk = id => ({ id, value:'', innerHTML:'', textContent:'', checked:false, hidden:false,
    style:{}, handlers:{}, addEventListener(k,f){this.handlers[k]=f;}, setAttribute(){},
    getAttribute(){return null;}, appendChild(){}, click(){}, remove(){} });
  const document = {getElementById:id=>els[id]||(els[id]=mk(id)),querySelector:()=>null,
    querySelectorAll:()=>[],createElement:()=>mk(''),body:mk('body')};
  const sb = { document, console, Math, JSON, Number, String, isFinite, parseFloat };
  sb.window=sb; vm.createContext(sb);
  for (const f of ['shared/ma-core.js','shared/transportability-v1.js']) vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),sb);
  const html=fs.readFileSync(path.join(root,'transportability/index.html'),'utf8');
  for (const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    if (!m[1]) vm.runInContext(m[2],sb);
    else if (m[1].startsWith('page-')) vm.runInContext(fs.readFileSync(path.join(root,'transportability',m[1]),'utf8'),sb);
  }
  return {sb,els,html};
};
