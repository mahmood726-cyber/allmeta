const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const rCheck = require('../r-check.js');
function page(trials, scale = 'linear') {
  const el = () => ({ value: '', innerHTML: '', style: {}, addEventListener() {}, setAttribute() {}, getAttribute() { return null; } });
  const els = {};
  const document = { getElementById: id => els[id] ||= el(), getElementsByName: () => [], querySelectorAll: () => [], createElement: el, body: el() };
  const sb = { document, console, Math, JSON, localStorage: { getItem() { return null; }, setItem() {} }, confirm() { return false; } };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(root, 'shared/ma-core.js'), 'utf8'), sb);
  for (const m of fs.readFileSync(path.join(root, 'inspect-sr/index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], sb);
  if (trials) {
    sb.state = { trials: trials.map(t => ({ label: 'Test input', resp: {}, dj: {}, overall: '', est: '', se: '', ...t })), cur: 0 };
    els.scale.value = scale;
    sb.renderPooled();
  }
  return { html: els.pooled.innerHTML, state: sb.__almInspectSrRState() };
}
test('L05: one trial has no estimable I-squared on either display scale', () => {
  for (const scale of ['linear', 'exp']) {
    const p = page([{ est: '-0.4', se: '0.15', overall: 'no' }], scale);
    console.log(scale + ': ' + p.html);
    assert.equal((p.html.match(/— \(1 trial: not estimable\)/g) || []).length, 3);
    assert.ok(p.state.page.every(r => r.k === 1 && r.I2 === null));
    assert.ok(p.html.includes(scale === 'linear' ? '-0.400</code> (-0.694, -0.106)' : '0.670</code> (0.500, 0.899)'));
    const script = rCheck.buildScript(p.state);
    assert.match(script, /if \(r\$k >= 2\) chk\("  I\^2 \(%\)"/);
    assert.match(script, /I\^2: not estimable with one trial \(page shows none\)/);
    assert.equal((script.match(/I2 = NA\)/g) || []).length, 3);
  }
});
test('L05: default empty workspace and multi-trial I-squared remain unchanged', () => {
  const empty = page();
  assert.equal(empty.state, null);
  assert.ok(!empty.html.includes('not estimable'));
  const p = page([{ est: '-0.4', se: '0.15', overall: 'no' }, { est: '-0.4', se: '0.15', overall: 'no' }]);
  assert.equal((p.html.match(/<td>0%<\/td>/g) || []).length, 3);
  assert.ok(p.state.page.every(r => r.k === 2 && r.I2 === 0));
});
