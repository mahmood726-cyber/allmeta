// Review of PR #868 (component-nma multi-arm panel): the panel's inputs must stay out of the page's autosave, so the
// saved keys equal main's. Before this fix AlmAutosave.install used its default selectors and the panel had no
// data-alm-noautosave, so a real browser saved
//   branch: cma-inactive, cma-src, compare-src, complex-src, inactive, level, model, show-tests, src, tau-preset
//   main:                         compare-src, complex-src, inactive, level, model, show-tests, src, tau-preset
// (Chromium, localStorage 'alm-autosave:component-nma' after an input event). The fix marks the section
// data-alm-noautosave and appends :not([data-alm-noautosave] *) to every default selector, as other panels do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../../../component-nma/index.html', import.meta.url), 'utf8');
const DEFAULTS = ['textarea', 'select', 'input[type=text]', 'input[type=number]',
  'input[type=checkbox]', 'input[type=radio]', 'input[type=range]'];

test('the multi-arm panel section is marked data-alm-noautosave', () => {
  const tag = html.match(/<section[^>]*id="cma-panel"[^>]*>/);
  assert.ok(tag, 'cma-panel section');
  assert.match(tag[0], /\sdata-alm-noautosave(\s|>|=)/);
});

test('AlmAutosave.install excludes [data-alm-noautosave] from every default selector and does not name the panel', () => {
  const call = html.match(/AlmAutosave\.install\(\{[\s\S]*?\}\);/);
  assert.ok(call, 'install call');
  assert.match(call[0], /appKey:\s*'component-nma'/);
  assert.doesNotMatch(call[0], /cma-/);
  const list = call[0].match(/selectors:\s*\[([\s\S]*?)\]\.map/);
  assert.ok(list, 'explicit selectors');
  const sels = [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(sels, DEFAULTS, 'same element types as the default selectors, so main\'s keys are kept');
  assert.match(call[0], /\+\s*':not\(\[data-alm-noautosave\] \*\)'/);
});
