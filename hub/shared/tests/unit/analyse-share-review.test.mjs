import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import A from '../../../../shared/analyse-my-data.js';
import P from '../../../../shared/analysis-plan.js';
import EX from '../../../../analyse-my-data/examples.js';
import pack from '../../../../shared/url-pack.js';

const source = readFileSync(new URL('../../../../analyse-my-data/page.js', import.meta.url), 'utf8');
// Exercise the actual share/open handlers in isolation; analysis rendering and the
// outcome store are boundaries. Parsing, allowed plan choices and URL packing are real.
const shareSource = source.slice(source.indexOf('  var SHARE_MAX_CHARS'), source.lastIndexOf('})();'));
function element() {
  return { value: '', hidden: false, children: [], listeners: {}, style: {},
    set textContent(value) { this.children = []; this.text = value; },
    appendChild(child) { this.children.push(child); return child; },
    setAttribute() {}, addEventListener(name, fn) { this.listeners[name] = fn; } };
}
function harness() {
  const nodes = new Map(), $ = id => { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); };
  const result = { restored: null, error: null, current: null };
  const location = { href: 'http://127.0.0.1/analyse-my-data/', hash: '' };
  const context = vm.createContext({ A, $, location, URL, TextEncoder, Promise, navigator: {},
    wanted: undefined, saved: null, state: null, gen: 0,
    window: { AlmPlan: P, AlmUrlPack: pack, addEventListener() {} },
    V: { start() {}, current: () => result.current, fresh() { result.current = null; } },
    el: () => element(), msg: (kind, text) => ({ kind, text }), closeBook() {},
    fileTrouble(title, text) { result.error = { title, text }; },
    restore(o) { vm.runInContext('clearShare()', context); result.restored = o; $('data').value = o.text; $('mbin').value = o.measure; }
  });
  vm.runInContext(shareSource, context);
  async function waitFor(done) {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (done()) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('share handler did not finish');
  }
  return { $, result,
    async open(payload) {
      result.restored = result.error = null;
      location.hash = '#a=' + await pack.pack(payload); vm.runInContext('openShared()', context);
      await waitFor(() => result.restored || result.error);
    },
    async share() {
      $('share').listeners.click();
      await waitFor(() => $('share-out').children.some(c => c.id === 'share-url'));
      const input = $('share-out').children.find(c => c.id === 'share-url');
      assert.ok(input, 'a share URL is available');
      return pack.unpack(new URL(input.value).hash.slice(3));
    }
  };
}
function fixture() {
  const text = EX['binary-bcg'].text, table = A.parseTable(text), det = A.detect(table);
  const plan = P.propose(P.design(table, det, 'RR'));
  P.setOn(plan, 'loo', false);
  return { plan, payload: { v: 1, text, measure: 'RR', plan: P.save(plan) } };
}

test('opened share retains the exact saved plan over successive shares without a run', async () => {
  const { payload } = fixture();
  let next = payload;
  for (let hop = 0; hop < 2; hop++) {
    const h = harness(); await h.open(next);
    assert.equal(h.result.error, null);
    next = await h.share();
    assert.deepEqual(next, payload);
  }
});

test('invalid saved options are refused, including unticked items and unknown option names', async () => {
  const { plan, payload } = fixture();
  const candidates = [['main', 'estimator', 'BOGUS'], ...plan.items.flatMap(i => i.options.map(o => [i.id, o.id, 'BOGUS']))];
  candidates.push(['main', 'unknown-option', 'REML'], ['main', 'estimator', null], ['main', 'estimator', 1]);
  for (const [id, key, value] of candidates) {
    const saved = JSON.parse(payload.plan); saved.items.find(i => i.id === id).options[key] = value;
    const h = harness(); await h.open({ ...payload, plan: JSON.stringify(saved) });
    assert.equal(h.result.restored, null, `${id}.${key}=${value} must not be restored`);
    assert.equal(h.result.error?.title, 'Link could not be opened');
    assert.equal(h.$('data').value, '');
  }
});

test('data edits discard an incoming plan and a newly saved outcome takes precedence', async () => {
  const { payload } = fixture(), h = harness(); await h.open(payload);
  h.$('data').value += '\n'; h.$('data').listeners.input();
  assert.equal((await h.share()).plan, null);
  await h.open(payload);
  const newer = JSON.parse(payload.plan); newer.items.find(i => i.id === 'loo').on = true;
  h.result.current = { ...payload, plan: JSON.stringify(newer) };
  assert.equal((await h.share()).plan, h.result.current.plan);
});

test('valid nondefault choices and text-only legacy links remain accepted', async () => {
  const { plan, payload } = fixture();
  for (const item of plan.items) for (const option of item.options) {
    for (const [value] of option.choices) {
      const saved = JSON.parse(payload.plan); saved.items.find(i => i.id === item.id).options[option.id] = value;
      const h = harness(); await h.open({ ...payload, plan: JSON.stringify(saved) });
      assert.equal(h.result.error, null, `${option.id}=${value}`);
      assert.ok(h.result.restored);
    }
  }
  const h = harness(); await h.open({ ...payload, plan: null });
  assert.equal(h.result.error, null);
  assert.equal((await h.share()).plan, null);
});
