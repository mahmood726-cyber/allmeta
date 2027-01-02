// Minimal document for numeric/rendering regression; this is not a browser test.
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const root=path.resolve(__dirname,'../..');
function page(sources={}) {
  const nodes={};
  function node(tag='div') { return {tag, value:'', hidden:false, children:[], listeners:{},
    set textContent(v){this.text=String(v);this.children=[];},get textContent(){return (this.text||'')+this.children.map(x=>x.textContent).join('');},
    setAttribute(k,v){this[k]=v;},appendChild(n){this.children.push(n);return n;},
    addEventListener(k,f){(this.listeners[k] ||= []).push(f);},click(){for(const f of this.listeners.click||[]) f();},
    remove(){}, innerHTML:''}; }
  for(const id of ['data','model','cc','cc-to','tau-method','run','out','note','cc-note','reference','export-json']) nodes[id]=node();
  Object.assign(nodes.model,{value:'fe'});nodes.cc.value='0.5';nodes['cc-to'].value='all';nodes['tau-method'].value='DL';
  const ctx={console,document:{getElementById:id=>nodes[id],createElement:node,readyState:'loading',addEventListener(){},querySelector(){return null;}},location:{href:'http://localhost/nma-survival-nph/',protocol:'http:'}};
  ctx.window=ctx;vm.createContext(ctx);
  const read=file=>sources[file] ?? fs.readFileSync(path.join(root,file),'utf8');
  const html=read('nma-survival-nph/index.html');
  for(const m of html.matchAll(/<script(?:\s+src="([^"]+)")?[^>]*>([\s\S]*?)<\/script>/g)) {
    if(m[1] && !/nma-multiarm-v1|nma-survival-nph|page-local/.test(m[1])) continue;
    vm.runInContext(m[1]?read(path.relative(root,path.resolve(root,'nma-survival-nph',m[1])).replaceAll('\\','/')):m[2],ctx);
  }
  return {ctx,nodes,makeNode:node,render:()=>nodes.out.textContent};
}
module.exports={page};
