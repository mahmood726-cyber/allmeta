const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
test('F18: page-local button overrides load after the hub cascade', () => {
  assert.ok(html.indexOf('href="buttons.css"') > html.indexOf('href="../hub/app-style.css"'));
});
test('F18: hover and forced-colors buttons retain readable text and visible focus', () => {
  const file = path.join(__dirname, '../buttons.css');
  assert.ok(fs.existsSync(file), 'page-local contrast rules missing');
  const css = fs.readFileSync(file, 'utf8');
  const hover = css.match(/button\.primary:hover:not\(:disabled\)\s*\{([^}]+)\}/)[1];
  const bg = hover.match(/background:\s*(#[0-9a-f]{6})/i)[1];
  function lum(hex) { const c = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return c[0]*.2126+c[1]*.7152+c[2]*.0722; }
  assert.ok(1.05 / (lum(bg) + .05) >= 4.5, 'white hover text needs 4.5:1 contrast');
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
  assert.match(css, /background:\s*ButtonFace\s*!important/);
  assert.match(css, /color:\s*ButtonText\s*!important/);
  assert.match(css, /border:\s*1px solid ButtonText\s*!important/);
  assert.match(css, /outline:\s*2px solid Highlight\s*!important/);
});
