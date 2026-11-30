const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('F24: final page-local responsive and forced-color contracts', () => {
 const html = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.ok(html.indexOf('layout.css') > html.indexOf('../hub/app-style.css'));
 const css = fs.readFileSync(path.join(__dirname,'../layout.css'),'utf8');
 assert.match(css, /@media \(max-width: 600px\)/);
 assert.match(css, /\.row3, \.row4 \{ grid-template-columns: 1fr;/);
 assert.match(css, /#hub-back \{ left: auto !important; right: 12px;/);
 assert.match(css, /@media \(forced-colors: active\)/);
 for (const variable of ['panel','input-bg','accent-soft','warn-soft','ink','muted','border','accent','warn'])
   assert.match(css, new RegExp('--'+variable+': (Canvas|CanvasText|LinkText|Field)'));
 assert.match(css, /button\.primary \{ background: ButtonFace !important; color: ButtonText !important;/);
});
