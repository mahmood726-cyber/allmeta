// Exercise the real panel and calculations with a minimal DOM when Chromium cannot launch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const rows = JSON.parse(read('./fixtures/ranking-networks.json'))[1].rows;

function setup() {
  const elements = new Map(), events = {}, downloads = [], blobs = [];
  class Element {
    constructor(id = '') { this.id = id; this.children = []; this.events = {}; this.value = ''; this.hidden = false; this.disabled = false; this.textContent = ''; }
    set innerHTML(s) {
      this.html = s; this.children = [];
      for (const m of s.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)) {
        const el = new Element(m[1]); el.hidden = /\bhidden\b/.test(m[0]); el.disabled = /\bdisabled\b/.test(m[0]); elements.set(el.id, el);
      }
    }
    get innerHTML() { return this.html || ''; }
    get firstChild() { return this.html || this.children[0]; }
    addEventListener(type, callback) { this.events[type] = callback; }
    appendChild(el) { this.children.push(el); }
    click() { if (this.download) downloads.push(this.download); else this.events.click?.(); }
    remove() {}
  }
  const html = read('../index.html');
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) elements.set(m[1], new Element(m[1]));
  const doc = { readyState: 'complete', getElementById: id => elements.get(id), createElement: () => new Element(), body: new Element(), addEventListener: (type, f) => { events[type] = f; } };
  let changed;
  const context = createContext({ document: doc, Blob, URL: { createObjectURL: b => { blobs.push(b); return 'blob:test'; }, revokeObjectURL() {} }, setTimeout: fn => fn(),
    MutationObserver: class { constructor(fn) { changed = fn; } observe() {} } });
  context.window = context;
  for (const file of ['../../shared/nma-multiarm-v1.js', '../prediction-panel.js']) runInContext(read(file), context);
  // Prediction also mounts; keep only the ranking panel's input listeners for this unit test.
  context.__almNmaCompute = () => ({ rows });
  runInContext(read('../ranking-panel.js'), context);
  const get = id => elements.get(id);
  get('f-ref').value = 'C'; get('f-dir').value = 'desirable';
  return { context, get, events, changed: () => changed(), downloads, blobs, html };
}

test('panel is wired after prediction, renders every displayed value and exports CSV without changing existing results', async () => {
  const s = setup(), { context, get } = s;
  assert.ok(s.html.indexOf('src="prediction-panel.js"') < s.html.indexOf('src="ranking-panel.js"'));
  assert.ok(get('rk-csv').disabled);
  get('sucra-host').innerHTML = 'existing rankings';
  get('rk-run').click();
  assert.equal(get('rk-out').hidden, false);
  assert.equal(get('rk-csv').disabled, false);
  assert.match(get('rk-status').textContent, /6 trials \(2 multi-arm\), 4 treatments\. A smaller effect is better\./);
  const want = context.AlmNmaRanking.analyse(rows, { ref: 'C' }).treatments.slice().sort((a, b) => b.sucra - a.sucra);
  const actual = get('rk-body').children.map(tr => tr.children.map(td => td.textContent));
  assert.deepEqual(actual, Array.from(want, t => [t.treatment, ...['best', 'plainBest', 'sucra', 'plainSucra'].map(k => (100 * t[k]).toFixed(1) + '%')]));
  assert.match(get('rk-r').textContent, /rk <- t\(apply\(x, 1, rank\)\)/);
  assert.equal(get('sucra-host').innerHTML, 'existing rankings');
  get('rk-csv').click();
  assert.deepEqual(s.downloads, ['nma-ranking.csv']);
  assert.equal(await s.blobs[0].text(), context.AlmNmaRanking.csv(context.AlmNmaRanking.analyse(rows, { ref: 'C' })));
});

test('direction, changed inputs and reruns clear stale results; insufficient data disables export', () => {
  const { context, get, events, changed } = setup();
  get('rk-run').click();
  get('f-dir').value = 'undesirable'; events.change({ target: get('f-dir') });
  assert.equal(get('rk-out').hidden, true); assert.equal(get('rk-csv').disabled, true);
  get('rk-run').click();
  assert.match(get('rk-status').textContent, /A larger effect is better/);
  assert.match(get('rk-r').textContent, /apply\(-x, 1, rank\)/);
  changed(); assert.equal(get('rk-out').hidden, true);
  get('rk-run').click(); events.input({ target: get('f-data') });
  assert.equal(get('rk-body').children.length, 0); assert.equal(get('rk-r').textContent, '');
  context.__almNmaCompute = () => ({ rows: rows.slice(0, 1) });
  get('rk-run').click();
  assert.match(get('rk-status').textContent, /Not calculated:.*at least 2 degrees of freedom/);
  assert.equal(get('rk-csv').disabled, true);
});
