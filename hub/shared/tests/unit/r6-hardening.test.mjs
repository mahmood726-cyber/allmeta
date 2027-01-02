import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root = new URL('../../../../', import.meta.url);
const read = p => fs.readFileSync(new URL(p, root), 'utf8');

test('webr-runner: R and JS error text is escaped before it reaches innerHTML', () => {
  const s = read('shared/webr-runner.js');
  const calls = [...s.matchAll(/_setOutput\('<strong[^']*'\s*\+\s*([^;]*?)\s*\+\s*'<\/strong>'\)/g)];
  assert.equal(calls.length, 2, 'both error paths found');
  for (const c of calls) assert.match(c[1], /^_escHtml\(/, 'error text passes through _escHtml: ' + c[1]);
  const fn = new Function(s.match(/function _escHtml[\s\S]*?\n  }\n/)[0] + 'return _escHtml;')();
  assert.equal(fn('<img src=x onerror=1>&"\''), '&lt;img src=x onerror=1&gt;&amp;&quot;&#39;');
});

test('living-meta: project id is URL-encoded inside the inline onclick', () => {
  const s = read('living-meta/living-meta-complete.html');
  assert.ok(s.includes("window.location.hash='#/project/${encodeURIComponent(p.id)}/search'"));
  assert.ok(!s.includes("#/project/${p.id}/search'\" onkeydown"));
});
