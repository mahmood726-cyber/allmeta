'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
test('L26 live validation getters use settings saved with the displayed fit',()=>{
 const p=page();assert.ok(p.analyse(rows()).results);
 const sc=p.sandbox._webrInternals.getScenarios().find(s=>s.id==='cur_primary');
 const original=sc.getRCode();
 p.run('Object.assign(APP.config,{reMethod:"DL",useHKSJ:true,confLevel:0.9});');
 assert.equal(sc.getRCode(),original,'live check reads mutable config');
 assert.equal(p.run('APP.config.reMethod'),'DL');
 p.run('APP.results = JSON.parse(JSON.stringify(APP.results));');
 assert.equal(sc.getRCode(),null,'unpaired restored results must not guess their fit settings');
 assert.equal(sc.getJSValues(),null);
});
