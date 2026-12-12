const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const load=require('./p30-harness.cjs');
test('optional controls run two rows safely, invalidate stale results, preserve original exports',()=>{
 const {h}=load();
 for(const id of ['alm-parity-p30','p30-status','p30-run','p30-draws','p30-seed']) h.nodes[id]={innerHTML:'',textContent:'',value:'',addEventListener(e,f){this[e]=f;}};
 const before=JSON.stringify(h.window._almLastGosh());
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../parity-p30.js'),'utf8'),{window:h.window,document:{getElementById:id=>h.nodes[id]}});
 h.nodes.src.value='-0.7,0.2,<img src=x onerror=alert(1)>\n0.1,0.3,B';
 h.nodes['p30-draws'].value='3'; h.nodes['p30-seed'].value='9'; h.nodes['p30-run'].click();
 assert.match(h.nodes['p30-status'].textContent,/exact; 3 fits; seed 9/);
 assert.equal(JSON.stringify(h.window._almLastGosh()),before);
 h.nodes['p30-seed'].input(); assert.match(h.nodes['p30-status'].textContent,/Inputs changed/);
 h.nodes['p30-seed'].value='bad';h.nodes['p30-run'].click(); assert.match(h.nodes['p30-status'].textContent,/Seed bad/);
 assert.doesNotMatch(h.nodes['p30-status'].textContent,/Mean estimate/);
 assert.equal(h.nodes['p30-status'].innerHTML,'');
});
test('the page gains only the parity hook and the appended mount/script, nothing else refers to the module',()=>{
 // Requirement (was a byte comparison with a scratch copy of the old page): exactly one hook line and one mount+script,
 // the mount last in <body>, and no other reference to the optional module, so the original page is untouched.
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const hook='window.__almGoshParityFit = function (rows, model) { return pool(rows, model); };';
 const mount='<div id="alm-parity-p30" role="region" aria-label="Optional metafor-distribution sampling"></div><script src="parity-p30.js"></script>';
 assert.equal(html.split(hook).length-1,1,'hook once');
 assert.equal(html.split(mount).length-1,1,'mount once');
 assert.match(html.slice(html.indexOf(mount)+mount.length).trim(),/^<\/body>/,'mount is the last element of body');
 const stripped=html.split(hook).join('').split(mount).join('');
 assert.ok(!/parity-p30|ParityFit/.test(stripped),'no other reference to the optional module');
});
