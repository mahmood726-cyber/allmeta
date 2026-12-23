import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const E = require('../empirical-priors.js');
const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

// As in strict-input.test.cjs, run the actual parser and panel in a minimal DOM.
function panel() {
  const nodes = new Map();
  function node(tag = 'div') {
    return {
      tag, style: {}, dataset: {}, children: [], value: '', textContent: '',
      set id(id) { nodes.set(id, this); },
      setAttribute(k, v) { this[k] = v; }, removeAttribute(k) { delete this[k]; },
      append(...children) {
        this.children.push(...children);
        if (tag === 'select' && this.children.length === 1) this.value = this.children[0].value;
      },
      replaceChildren(...children) { this.children = []; this.append(...children); },
      addEventListener(k, f) { this['on' + k] = f; },
    };
  }
  for (const id of ['alm-emp', 'src']) { const n = node(); n.id = id; }
  const html = read('index.html').replace(/\r\n/g, '\n');
  const start = html.indexOf('    function parse(text) {');
  const end = html.indexOf('\n    }\n', start);
  assert.ok(start >= 0 && end > start);
  const parse = vm.runInNewContext('(' + html.slice(start, end + 6) + ')');
  const context = { window: { AlmEmpiricalPriors: { ...E }, __almBmaParse: parse },
    document: { readyState: 'complete', getElementById: (id) => nodes.get(id), createElement: node } };
  vm.runInNewContext(read('empirical-priors-ui.js'), context);
  return { nodes, parse, E: context.window.AlmEmpiricalPriors,
    run(text) { nodes.get('src').value = text; nodes.get('emp-run').onclick(); } };
}

test('decimal-comma parser warnings survive in the panel and CSV, with their line numbers', () => {
  const h = panel(), input = '-0,42, 0.012\n-0,25, 0.018';
  const parsed = h.parse(input);
  assert.equal(parsed.notes.length, 2);
  assert.deepEqual(Array.from(parsed.rows, (r) => r.yi), [42, 25]);
  h.run(input);
  const result = h.E.panel.last().res;
  assert.ok(Math.abs(result.mu.mean - 33.5009) < 0.0001);
  const shown = h.nodes.get('emp-notes');
  assert.equal(shown.hidden, false);
  for (const note of parsed.notes) {
    const warning = 'line ' + note.line + ': ' + note.reason;
    assert.ok(shown.textContent.includes(warning), shown.textContent);
    assert.ok(E.csv(result).includes(warning.replace(/"/g, '""')), E.csv(result));
  }
  h.run('A, -0.42, 0.012\nB, -0.25, 0.018');
  assert.equal(h.nodes.get('emp-notes').hidden, true);
  assert.doesNotMatch(E.csv(h.E.panel.last().res), /decimal commas/);
});

test('Rhodes shortest tau interval compares the boundary against an interior minimum', () => {
  // Deliberately constructed two-study regression input, not a research dataset.
  const r = E.posterior([0, 0.56], [0.01, 0.01], E.rhodes());
  const candidate = [0.0420455146, 1.4009884153]; // independently integrated in R
  assert.ok(Math.abs(r.cdf.tau(candidate[1]) - r.cdf.tau(candidate[0]) - 0.95) < 1e-9);
  const [lo, hi] = r.tau.shortest;
  assert.ok(hi - lo <= candidate[1] - candidate[0] + 1e-9, JSON.stringify(r.tau.shortest));
  assert.ok(Math.abs(lo - candidate[0]) < 1e-6 && Math.abs(hi - candidate[1]) < 1e-6);
  assert.ok(Math.abs(r.cdf.tau(hi) - r.cdf.tau(lo) - 0.95) < 1e-9);
});

test('Rhodes shortest tau interval retains zero when the boundary is narrower', () => {
  const r = E.posterior([0, 0], [0.01, 0.01], E.rhodes());
  assert.equal(r.tau.shortest[0], 0);
  assert.ok(Math.abs(r.cdf.tau(r.tau.shortest[1]) - 0.95) < 1e-9);
});

test('prior quantile endpoints are zero and infinity for both families', () => {
  for (const p of [E.turner(), E.rhodes()]) {
    assert.equal(E.quantile(p, 0), 0);
    assert.equal(E.quantile(p, 1), Infinity);
    for (const invalid of [-0.1, 1.1, NaN]) assert.ok(Number.isNaN(E.quantile(p, invalid)));
  }
});
