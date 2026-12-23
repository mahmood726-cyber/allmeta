// Review of #857: the new panel's fields must not enter the page's autosave draft, so main's saved keys
// (including positional idx: keys) stay exactly as they were. Checked in Chromium against origin/main: keys identical.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('rare-events-glmm/index.html', root), 'utf8');
const panel = readFileSync(new URL('rare-events-glmm/umrs.js', root), 'utf8');
test('autosave install skips fields inside [data-alm-noautosave]', () => {
  const i = html.indexOf('AlmAutosave.install({');
  assert.ok(i >= 0, 'install call found');
  assert.match(html.slice(i, i + 600), /:not\(\[data-alm-noautosave\] \*\)/);
});
test('the new panel carries data-alm-noautosave', () => {
  assert.match(panel, /section\.id = 'umrs-panel'; section\.setAttribute\('data-alm-noautosave'/);
});
