const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const app=path.resolve(__dirname,'..');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/parity-grid.json'),'utf8'));
function load(document) {
  const ctx=vm.createContext({document});
  vm.runInContext(fs.readFileSync(path.join(app,'parity-grid.js'),'utf8'),ctx);
  return ctx;
}
const state=()=>({treatments:['A','B','C'],edges:[{a:'A',b:'B',weight:2},{a:'A',b:'C',weight:1},{a:'B',b:'C',weight:1}]});
test('netgraph.netmeta oracle: |app-R| / max(1,|R|) <= 1e-6',()=>{
  const api=load().NmaParityGrid;
  let max=0;
  for(const f of fixture) {
    const s=state(), before=JSON.stringify(s),g=api.graph(s,f.style);
    f.nodes.forEach((r,i)=>{assert.equal(g.nodes[i].label,r.trts);assert.equal(g.nodes[i].color,r.col);
      const d=Math.abs(g.nodes[i].size-r.cex)/Math.max(1,Math.abs(r.cex));max=Math.max(max,d);assert.ok(d<=1e-6);});
    f.edges.forEach((r,i)=>{assert.equal(g.edges[i].a,r.treat1);assert.equal(g.edges[i].b,r.treat2);
      assert.equal(g.edges[i].color,r.col);assert.equal(g.edges[i].weight,r['n.stud']);});
    assert.equal(JSON.stringify(s),before);
  }
  console.log('max relative difference',max);
});
function dom() {
  function node(tag){return {tag,children:[],attrs:{},events:{},value:'',textContent:'',
    appendChild(e){this.children.push(e);return e;},replaceChildren(){this.children=[];},
    setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,v){this.events[k]=v;}};}
  return {body:node('body'),createElement:node,createElementNS:(_,tag)=>node(tag)};
}
const all=e=>[e,...e.children.flatMap(all)];
const block=/<!-- BEGIN P61 GRID PARITY -->\r?\n<script src="parity-grid.js" defer><\/script>\r?\n<!-- END P61 GRID PARITY -->\r?\n/g;
function baseline(html) {
  assert.equal([...html.matchAll(block)].length,1,'one marked block containing only the script tag');
  const stripped=html.replace(block,'');
  assert.doesNotMatch(stripped,/parity-grid\.js/,'nothing outside the block refers to the module');
  return stripped;
}
test('default state and existing output nodes equal the page with the sole grid script block removed',async()=>{
  const Module=require('node:module'),filename=path.join(__dirname,'p61_page.cjs');
  const m=new Module(filename,module);m.filename=filename;m.paths=module.paths;m.strip=baseline;
  m._compile(fs.readFileSync(filename,'utf8').replace("const html = fs.readFileSync(pageFile, 'utf8');",
    "const html = module.strip(fs.readFileSync(pageFile, 'utf8'));"),filename);
  const before=await m.exports.loadPage(app),after=await require('./p61_page.cjs').loadPage(app);
  assert.equal(JSON.stringify(after.ctx._nmaState),JSON.stringify(before.ctx._nmaState));
  assert.deepEqual(after.consoleErrors,before.consoleErrors);
  const html=fs.readFileSync(path.join(app,'index.html'),'utf8');
  for(const id of [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])) {
    const a=after.document.getElementById(id),b=before.document.getElementById(id);
    assert.equal(!!a,!!b);if(!a)continue;
    for(const key of ['textContent','innerHTML','value','disabled'])assert.equal(a[key],b[key],`${id}.${key}`);
  }
  assert.throws(()=>baseline(html+'<script src="parity-grid.js"></script>'),'planted extra reference must fail');
});
test('ADVANTAGE: labelled graph has a semantic edge table, safe treatment text, and reads fresh state on each explicit click',()=>{
  const document=dom(),ctx=load(document),section=document.body.children[0];
  assert.equal(section.tag,'section'); assert.ok(section.attrs['aria-label']);
  assert.equal(all(section).filter(e=>e.tag==='svg').length,0);
  ctx._nmaState=state();const button=all(section).find(e=>e.tag==='button');button.events.click();
  assert.equal(all(section).filter(e=>e.tag==='svg').length,1);
  assert.equal(all(section).filter(e=>e.tag==='table').length,1);
  assert.equal(all(section).filter(e=>e.tag==='th').length,3);
  const colors=all(section).filter(e=>e.tag==='input');
  colors[0].value='#112233';colors[1].value='#445566';
  all(section).find(e=>e.tag==='select').value='2';button.events.click();
  assert.ok(all(section).filter(e=>e.tag==='circle').every(e=>e.attrs.fill==='#112233'&&e.attrs.r==='12'));
  assert.ok(all(section).filter(e=>e.tag==='line').every(e=>e.attrs.stroke==='#445566'));
  const hostile='<img src=x onerror=alert(1)>';
  ctx._nmaState={treatments:[hostile,'New'],edges:[{a:hostile,b:'New',weight:7}]};
  button.events.click();
  assert.ok(all(section).some(e=>e.tag==='td'&&e.textContent===hostile));
  assert.ok(all(section).some(e=>e.tag==='td'&&e.textContent==='7'));
  assert.equal(all(section).filter(e=>e.tag==='img').length,0);
  ctx._nmaState.edges[0].weight=NaN;button.events.click();
  assert.equal(all(section).filter(e=>e.tag==='table').length,0);
  assert.ok(all(section).some(e=>/edge row 1.*NaN/.test(e.textContent)));
});
