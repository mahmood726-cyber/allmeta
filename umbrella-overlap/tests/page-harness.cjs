const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
module.exports = function () {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const nodes = {}, blobs = [];
  for (const m of html.matchAll(/id="([^"]+)"/g)) nodes[m[1]] = {value:'',innerHTML:'',hidden:true,disabled:true,handlers:{},addEventListener(k,f){this.handlers[k]=f;}};
  const context = {window:null,document:{getElementById:id=>nodes[id],body:{appendChild(){}},createElement:()=>({click(){},remove(){}})},Blob,URL:{createObjectURL(b){blobs.push(b);return 'blob:test';},revokeObjectURL(){}},setTimeout:f=>f()};
  context.window=context; vm.createContext(context);
  for (const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    if (m[1] && !/umbrella|results-export|matrix-view|overlap-pooling|pooling-view/.test(m[1])) continue;
    vm.runInContext(m[1] ? fs.readFileSync(path.join(__dirname,'..',m[1]),'utf8') : m[2],context);
  }
  return {html,nodes,context,blobs};
};
