const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.resolve(__dirname, '../..');
function page() {
 const elements = {};
 const document = {getElementById(id) { return elements[id] ||= {value: id === 'scheme' ? 'uniform' : '', textContent:'', innerHTML:'', addEventListener(){}}; }};
 const ctx = {document, console}; ctx.window = ctx; ctx.globalThis = ctx;
 vm.createContext(ctx);
 const html = fs.readFileSync(path.join(root, 'spec-collapse/index.html'), 'utf8');
 for (const name of ['shared/ma-core.js','shared/trimfill.js','shared/spec-collapse.js','spec-collapse/input.js']) {
  if(fs.existsSync(path.join(root,name))) vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),ctx);
 }
 for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1],ctx);
 return {ctx, elements, html};
}
module.exports = {page, root};
