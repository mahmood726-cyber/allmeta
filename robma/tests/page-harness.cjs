const fs=require('node:fs'), vm=require('node:vm');
module.exports=function(){
 const els={}; const mk=id=>({id,value:'',_h:'',get innerHTML(){return this._h},set innerHTML(v){this._h=String(v)},get textContent(){return this._h.replace(/<[^>]*>/g,'')},set textContent(v){this._h=String(v)},style:{},addEventListener(t,f){this['on'+t]=f},appendChild(){},removeChild(){},click(){},setAttribute(){}});
 const document={getElementById:id=>els[id]||(els[id]=mk(id)),querySelector:()=>null,createElement:()=>mk(''),body:mk('body'),readyState:'loading',addEventListener(){}};
 const sb={document,console}; sb.window=sb; vm.createContext(sb);
 const html=fs.readFileSync('robma/index.html','utf8');
 for(const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
  if(m[1] && !(m[1]==='../shared/robma.js'||!m[1].includes('/'))) continue;
  vm.runInContext(m[1]?fs.readFileSync('robma/'+m[1],'utf8'):m[2],sb);
 }
 return {sb,els,type(text){els['f-data'].value=text;els['f-data'].oninput()},capture(){return JSON.stringify({head:els.headline.innerHTML,body:els['model-body'].innerHTML,result:sb._almLastRoBMA()})}};
};
