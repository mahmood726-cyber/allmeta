import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { read, example } = require('./helpers.cjs');
const S = require('../../shared/surrogate-v1.js');
const B = require('../../shared/surrogate-bivariate.js');

for (const bivariate of [false, true]) test(`R download names required packages (bivariate=${bivariate})`, () => {
  const pairs = example().map(p => ({ ...p, seS: 0.3, rho: 0 }));
  const nodes = {};
  const node = id => nodes[id] ||= { textContent: '', handlers: {},
    addEventListener(e, fn) { this.handlers[e] = fn; },
    closest() { return { parentNode: { insertBefore() {} } }; } };
  const ctx = { __lastSurrogate: S.analyze({ pairs }), __lastSurrogatePairs: pairs,
    __lastSurrogateBivariate: bivariate ? { reml: B.fit({ pairs, ci: false }) } : null,
    document: { readyState: 'complete',
      getElementById: id => id === 'rv-panel' ? null : node(id),
      createElement: () => ({ setAttribute() {}, click() {}, remove() {} }),
      body: { appendChild() {} } },
    Blob: class {}, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    setTimeout() {}, location: { href: 'file:///surrogate-validation/index.html', protocol: 'file:' } };
  ctx.window = ctx;
  vm.runInNewContext(read('surrogate-validation/r-verify.js'), ctx);
  node('rv-download').handlers.click();
  assert.match(node('rv-status').textContent, /downloaded.*metafor/);
  if (bivariate) assert.match(node('rv-status').textContent, /mvmeta/);
  else assert.doesNotMatch(node('rv-status').textContent, /mvmeta/);
});
