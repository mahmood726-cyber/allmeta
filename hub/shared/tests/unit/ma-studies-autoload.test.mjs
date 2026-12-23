import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync(new URL('../../../../shared/ma-studies-v1.js',import.meta.url),'utf8');

test('loading the bus module in a bare vm (no setTimeout, stub document) does not throw',()=>{
  const win={document:{readyState:'complete',getElementById:()=>null},location:{search:'?fromBus=1'},localStorage:{getItem:()=>null,setItem(){},removeItem(){}}};
  win.window=win; const ctx=vm.createContext(win);
  assert.doesNotThrow(()=>vm.runInContext(src,ctx));
  assert.equal(typeof ctx.MaStudies.autoLoadFromBus,'function');
});
test('autoLoadFromBus presses the load button only with the marker and a non-empty bus',()=>{
  let clicks=0; const store={};
  const mk=(search)=>{const win={document:{readyState:'complete',getElementById:id=>id==='btn-bus-load'?{click(){clicks++;}}:null},location:{search},
    localStorage:{getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}},setTimeout:()=>0};
    win.window=win; const ctx=vm.createContext(win); vm.runInContext(src,ctx); return ctx;};
  let c=mk('?fromBus=1'); assert.equal(c.MaStudies.autoLoadFromBus(c.window),false); assert.equal(clicks,0); // empty bus
  c.MaStudies.write([{label:'A',est:-0.2,se:0.1},{label:'B',est:-0.4,se:0.2}]);
  assert.equal(c.MaStudies.autoLoadFromBus(c.window),true); assert.equal(clicks,1);
  c=mk(''); assert.equal(c.MaStudies.autoLoadFromBus(c.window),false); assert.equal(clicks,1); // no marker
});
