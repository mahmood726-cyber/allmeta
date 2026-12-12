const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module');
const app=path.resolve(__dirname,'..');
const block=/<!-- BEGIN P61 OPT-IN PARITY -->\r?\n[\s\S]*?<!-- END P61 OPT-IN PARITY -->\r?\n/g;
function baseline(html) {
  assert.equal([...html.matchAll(block)].length,1,'one marked script block');
  const stripped=html.replace(block,'');
  assert.doesNotMatch(stripped,/parity-(ui|fp|distance|metadata)\.js/,'nothing else refers to optional modules');
  const added=html.match(block)[0].replace(/<!--[^>]*-->/g,'').trim();
  assert.match(added,/^(?:<script src="parity-(?:ui|fp|distance|metadata)\.js" defer><\/script>\s*){4}$/);
  return stripped;
}
function pageLoader(remove) {
  const filename=path.join(__dirname,'p61_page.cjs');
  let source=fs.readFileSync(filename,'utf8');
  if(remove) source=source.replace("const html = fs.readFileSync(pageFile, 'utf8');", "const html = module.strip(fs.readFileSync(pageFile, 'utf8'));");
  const m=new Module(filename,module);m.filename=filename;m.paths=module.paths;m.strip=baseline;m._compile(source,filename);
  return m.exports.loadPage;
}
test('default analysis is unchanged when the sole opt-in script block is removed',async()=>{
  baseline(fs.readFileSync(path.join(app,'index.html'),'utf8'));
  const current=await pageLoader(false)(app), previous=await pageLoader(true)(app);
  assert.equal(JSON.stringify(current.ctx.__p61.state),JSON.stringify(previous.ctx.__p61.state));
  assert.deepEqual(current.consoleErrors,previous.consoleErrors);
  // Existing output nodes (including plot inputs) must retain their text, HTML and values.
  for(const id of [...fs.readFileSync(path.join(app,'index.html'),'utf8').matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])) {
    const a=current.document.getElementById(id),b=previous.document.getElementById(id);
    assert.equal(!!a,!!b,`${id} presence`);
    if (!a) continue; // Some IDs occur only inside dynamically generated markup.
    for(const key of ['textContent','innerHTML','value','disabled']) assert.equal(a[key],b[key],`${id}.${key}`);
  }
});
function dom() {
  function node(tag) {
    return {tag,children:[],attrs:{},events:{},textContent:'',value:'',
      appendChild(e){this.children.push(e);return e;},replaceChildren(){this.children=[];},
      setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this.events[k]=fn;}};
  }
  return {body:node('body'),createElement:node};
}
function all(e) {return [e,...e.children.flatMap(all)];}
test('opt-in UI: landmark, no automatic calculation, working examples, safe errors and text',()=>{
  const document=dom(),ctx=vm.createContext({document});
  for(const name of ['ui','fp','distance','metadata']) vm.runInContext(fs.readFileSync(path.join(app,`parity-${name}.js`),'utf8'),ctx);
  const section=document.body.children[0];assert.equal(section.tag,'section');assert.ok(section.attrs['aria-label']);
  assert.equal(all(section).filter(e=>e.tag==='table').length,0);
  for(const details of section.children) {
    const buttons=all(details).filter(e=>e.tag==='button');
    buttons[0].events.click();buttons[1].events.click();
    assert.equal(all(details).filter(e=>e.tag==='table').length,1);
    assert.ok(all(details).some(e=>e.tag==='textarea' && e.readOnly && e.value.includes('values')));
  }
  const details=section.children[1],input=all(details).find(e=>e.tag==='textarea');
  input.value=JSON.stringify({labels:['<img src=x onerror=alert(1)>','B'],edges:[]});
  all(details).find(e=>e.tag==='button' && e.textContent==='Calculate').events.click();
  assert.ok(all(details).some(e=>e.textContent==='<img src=x onerror=alert(1)>'));
  assert.equal(all(details).filter(e=>e.tag==='img').length,0);
  input.value=JSON.stringify({labels:['A','B'],edges:[['A','<bad>']]});
  all(details).find(e=>e.tag==='button' && e.textContent==='Calculate').events.click();
  assert.ok(all(details).some(e=>/row 1.*<bad>/.test(e.textContent)));
  assert.equal(all(details).filter(e=>e.tag==='table').length,0,'stale results cleared on refusal');
  for(const name of ['ui','fp','distance','metadata']) assert.doesNotMatch(fs.readFileSync(path.join(app,`parity-${name}.js`),'utf8'),/innerHTML|fetch\(|https?:\/\//);
});
