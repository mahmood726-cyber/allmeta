const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function page() {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const nodes = new Map();
  function element() {
    let html='', text='';
    return { value: '', children: [], attrs: {}, listeners: {},
      get innerHTML() { return html; }, set innerHTML(v) { html=v; text=''; this.children=[]; },
      get textContent() { return text + this.children.map(c=>c.textContent).join(''); },
      set textContent(v) { text=v; html=''; this.children=[]; },
      setAttribute(k,v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; },
      appendChild(c) { this.children.push(c); }, addEventListener(k,f) { this.listeners[k] = f; },
      focus() {}, click() {}, remove() {} };
  }
  const document = { getElementById(id) { if (!nodes.has(id)) nodes.set(id,element()); return nodes.get(id); },
    createElement: element, createElementNS: element, body: element() };
  for (const [k,v] of Object.entries({scenario:'C1',n:'50',a:'2.1',q1:'3.5',m:'4.8',q3:'6.1',b:'9.9'})) document.getElementById(k).value=v;
  const ctx = vm.createContext({document, console, TextEncoder, crypto:require('node:crypto').webcrypto,
    Blob, URL, setTimeout, clearTimeout});
  ctx.window=ctx;
  const workflow = path.join(root,'workflow.js');
  if (fs.existsSync(workflow)) vm.runInContext(fs.readFileSync(workflow,'utf8'),ctx);
  vm.runInContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1],ctx);
  vm.runInContext(fs.readFileSync(path.join(root,'r-check.js'),'utf8'),ctx);
  return {ctx, document, set(fields) { for (const [k,v] of Object.entries(fields)) document.getElementById(k).value=String(v); ctx.runCalc(); },
    snapshot() { return JSON.parse(JSON.stringify({inputs:ctx.__almM2MInputs(),results:ctx.__almLastM2M(),
      table:document.getElementById('results-body').children.map(x=>x.innerHTML),
      plot:document.getElementById('plot').children.map(x=>({text:x.textContent,attrs:x.attrs}))})); } };
}
module.exports={page};
