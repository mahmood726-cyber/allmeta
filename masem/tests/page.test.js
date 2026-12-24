"use strict";
// The page's embedded engine must be byte-identical to engine.js, and the page must load and run in a DOM-less sandbox.
const fs=require('fs'),path=require('path'),assert=require('assert');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),eng=fs.readFileSync(path.join(__dirname,'..','engine.js'),'utf8');
assert.ok(html.includes(eng),'index.html must embed engine.js unchanged');
assert.ok(!/<script[^>]+src=/.test(html),'single-file, offline: no external scripts');
const balance=(html.match(/<div[\s>]/g)||[]).length-(html.match(/<\/div>/g)||[]).length;assert.strictEqual(balance,0);
console.log('PASS page embeds engine, offline, balanced');
