'use strict';
// The previous trial's RMST and CIF must be cleared when follow-up input is refused.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('a refused trial clears the previous competing-risk trial results', () => {
  const nodes = {};
  const node = id => nodes[id] ||= {
    value: '', innerHTML: '', style: {}, on: {},
    addEventListener(event, handler) { this.on[event] = handler; },
  };
  const ctx = { console, document: { getElementById: node } };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const file of ['shared/vendor/registry-ipd/engine.js', 'shared/vendor/registry-ipd/examples.js']) {
    vm.runInContext(read(file), ctx);
  }
  vm.runInContext(read('registry-survival/index.html').match(/<script>([\s\S]*?)<\/script>/)[1], ctx);

  nodes['btn-ex-cr'].on.click();
  assert.match(nodes['surv-summary'].innerHTML, /RMST/);
  assert.match(nodes.cif.innerHTML, /Aalen-Johansen/);
  assert.notEqual(nodes['cif-panel'].style.display, 'none');

  const trial = JSON.parse(nodes['f-trial'].value);
  trial.arms[0].follow_up_max = 1;
  nodes['f-trial'].value = JSON.stringify(trial);
  nodes['btn-run'].on.click();
  assert.match(nodes['verdict-box'].innerHTML, /follow_up_max.*before the last/);
  // Main now uses an empty-state message instead of an empty summary element.
  assert.match(nodes['surv-summary'].innerHTML, /No survival summary/);
  assert.doesNotMatch(nodes['surv-summary'].innerHTML, /RMST|<table/);
  assert.equal(nodes.km.innerHTML, '');
  assert.equal(nodes.cif.innerHTML, '');
  assert.equal(nodes['cif-panel'].style.display, 'none');
});
