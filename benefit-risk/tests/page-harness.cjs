const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
function page(read=(p)=>fs.readFileSync(path.join(root,p),'utf8')) {
 const html=read('benefit-risk/index.html'), nodes={};
 for(const m of html.matchAll(/id="([^"]+)"/g))nodes[m[1]]={value:'',innerHTML:'',textContent:'',hidden:false,handlers:{},addEventListener(type,fn){this.handlers[type]=fn;}};
 nodes['f-iters'].value='10000';nodes['f-seed'].value='12345';
 const context={document:{getElementById:id=>nodes[id]},console};context.window=context;
 vm.createContext(context);
 for(const file of ['shared/benefit-risk-v1.js','benefit-risk/input.js','benefit-risk/presentation.js','benefit-risk/export.js']) {
  if(file.startsWith('shared/')||html.includes('src="'+path.basename(file)+'"')) vm.runInContext(read(file),context,{filename:file});
 }
 for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(match[1],context);
 return {nodes,context,example(){nodes['btn-example'].handlers.click();return JSON.parse(JSON.stringify({input:context.__lastBRInput,result:context.__lastBR}));}};
}
module.exports={page};
