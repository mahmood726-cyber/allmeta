const test=require('node:test'),assert=require('node:assert/strict');
require('../keyboard-policy.js');
test('F32: panels support Enter/Space and shortcuts preserve text entry',()=>{
 const k=globalThis.NmaKeyboard;
 assert.equal(k.panelKey('Enter'),true);assert.equal(k.panelKey(' '),true);assert.equal(k.panelKey('Escape'),false);
 assert.equal(k.shortcut('?',false,true),false);assert.equal(k.shortcut('?',false,false),true);assert.equal(k.shortcut('?',true,false),false);
});
