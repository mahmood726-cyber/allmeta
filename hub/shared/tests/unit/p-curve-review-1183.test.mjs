import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const require = createRequire(import.meta.url);
const P = require(join(root, 'p-curve/puni-star.js'));
const read = path => readFileSync(join(root, path), 'utf8');

// Run the complete UI with its real engine; only DOM operations are stubbed.
function panel(kind) {
  const prefix = kind === 'puni-star' ? 'pst' : 'hyb';
  const element = () => ({ value: '', textContent: '', hidden: false, disabled: false,
    dataset: {}, children: [], classList: { toggle() {}, remove() {} },
    addEventListener() {}, append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    get lastChild() { return this.children.at(-1); },
    querySelector(selector) { return this.children.find(node => selector === `td[data-key="${node.dataset.key}"]`); } });
  const elements = new Map();
  const el = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const context = vm.createContext({ window: { AlmPuniStar: P },
    document: { getElementById: el, createElement: element, addEventListener() {} } });
  vm.runInContext(read(`p-curve/${kind}-ui.js`), context);
  el(`${prefix}-scale`).value = 'var';
  el(`${prefix}-side`).value = 'right';
  el(`${prefix}-alpha`).value = '0.05';
  el(`${prefix}-level`).value = '0.95';
  const ui = context.window[kind === 'puni-star' ? 'AlmPuniStarUI' : 'AlmHybridUI'];
  return { el: suffix => el(`${prefix}-${suffix}`), ui };
}

test('p-uniform near-ridge uncertainty clears a previous fit and disables export', () => {
  const { el, ui } = panel('puni-star');
  el('data').value = 'A,0.2,0.03\nB,0.5,0.04';
  assert.ok(ui.run());
  assert.ok(ui.csv());
  el('data').value = 'A,0.391993,0.04\nB,0.391993,0.04';
  ui.run();
  assert.match(el('status').textContent, /Refused: Numerical uncertainty/);
  assert.match(el('status').textContent, /finite maximum may still exist/i);
  assert.equal(ui.snapshot(), null);
  assert.equal(ui.csv(), null);
  assert.equal(el('out').hidden, true);
  assert.equal(el('csv').disabled, true);
});

for (const kind of ['puni-star', 'hybrid']) {
  const hybrid = kind === 'hybrid';
  const rows = hybrid ? 'Jones,0.6,0.04,c\nBrown,0.15,0.02,r' : 'Jones,0.2,0.03\nBrown,0.5,0.04';
  for (const missing of ['', 'NA']) {
    test(`${kind}: missing first-study numbers (${missing || 'empty'}) refuse the entire input`, () => {
      const { el, ui } = panel(kind);
      el('data').value = rows;
      assert.ok(ui.run(), el('status').textContent);
      el('data').value = `Smith,${missing},${missing}${hybrid ? ',c' : ''}\n${rows}`;
      ui.run();
      assert.match(el('status').textContent, /^Refused: line 1 .*needs an effect/);
      assert.equal(ui.snapshot(), null);
      assert.equal(ui.csv(), null);
      assert.equal(el('out').hidden, true);
      assert.equal(el('csv').disabled, true);
    });
  }
  test(`${kind}: explicit headings and headerless data retain every study`, () => {
    const { el, ui } = panel(kind);
    for (const header of ['', `study,effect,variance${hybrid ? ',type' : ''}\n`,
      `EFFECT,SE${hybrid ? ',TYPE' : ''}\n`, `label\tyi\tvi${hybrid ? '\tconventional' : ''}\n`]) {
      el('data').value = header + rows;
      const result = ui.run();
      assert.ok(result, el('status').textContent);
      assert.deepEqual(Array.from(result.data.labels), ['Jones', 'Brown']);
    }
  });
  test(`${kind}: arbitrary text is not a heading and errors retain source line numbers`, () => {
    const { el, ui } = panel(kind);
    for (const first of ['Smith', `Smith,NA,NA${hybrid ? ',r' : ''}`]) {
      el('data').value = `# comment\n\n${first}\n${rows}`;
      ui.run();
      assert.match(el('status').textContent, /^Refused: line 3 /);
    }
  });
}

for (const [kind, tag, fields] of [
  ['puni-star', 'ALMPS', { DATA: 'sets', R: 'r', X: 'exact', LL: 'points' }],
  ['hybrid', 'ALMHY', { DATA: 'sets', ML: 'ml', PROF: 'profile', TWO: 'two', X: 'exact', Q: 'q' }]
]) {
  for (const ending of ['\n', '\r\n']) {
    test(`${kind}: reference builder preserves records with ${ending === '\n' ? 'LF' : 'CRLF'}`, () => {
      const scratch = join(root, '.codex-scratch');
      mkdirSync(scratch, { recursive: true });
      const dir = mkdtempSync(join(scratch, 'reference-'));
      try {
        const ref = JSON.parse(read(`p-curve/validate/${kind}-reference.json`));
        const lines = Object.entries(fields).flatMap(([suffix, field]) =>
          ref[field].map(row => `${tag}${suffix} ${JSON.stringify(row)}`));
        lines.push(`${tag}INFO ${JSON.stringify(ref.provenance.versions)}`);
        const input = join(dir, 'stdout.txt'), builder = join(dir, `${kind}-reference-build.mjs`);
        copyFileSync(join(root, `p-curve/validate/${kind}-reference-build.mjs`), builder);
        writeFileSync(input, [...lines, `${tag}DONE`, ''].join(ending));
        const run = spawnSync(process.execPath, [builder, input], { encoding: 'utf8' });
        assert.equal(run.status, 0, run.stderr);
        const actual = JSON.parse(readFileSync(join(dir, `${kind}-reference.json`), 'utf8'));
        for (const field of Object.values(fields)) assert.deepEqual(actual[field], ref[field]);
        assert.deepEqual(actual.provenance.versions, ref.provenance.versions);
        // The completion gate must still reject a genuinely truncated run.
        writeFileSync(input, lines.join(ending) + ending);
        const incomplete = spawnSync(process.execPath, [builder, input], { encoding: 'utf8' });
        assert.notEqual(incomplete.status, 0);
        assert.match(incomplete.stderr, /output is incomplete/);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });
  }
}

test('p-uniform README discloses the near-flat exception to both estimate claims', () => {
  const ref = JSON.parse(read('p-curve/validate/puni-star-reference.json'));
  const pick = row => row.set === 'no.maximum' && row.side === 'right' && row.alpha === 0.1;
  const data = ref.sets.find(row => row.set === 'no.maximum');
  const fit = P.fit(data.yi, data.vi, { side: 'right', alpha: 0.1 });
  const independent = ref.exact.find(pick), shipped = ref.r.find(pick);
  const relative = Math.abs(fit.est - independent.est) / Math.abs(independent.est);
  const absolute = Math.abs(fit.est - shipped.est);
  assert.ok(relative > 5e-8 && relative < 1e-5);
  assert.ok(absolute > 1e-4 && absolute < 0.05);
  const results = read('p-curve/validate/README-puni-star.md').split('Results (unit test):')[1].split('\n## ')[0];
  assert.match(results, /exception[^]*`no\.maximum`[^]*right[^]*0\.1/i);
  assert.ok(results.includes(relative.toExponential(2)), 'disclose the observed relative estimate difference');
  assert.ok(results.includes(absolute.toFixed(6)), 'disclose the observed absolute estimate difference');
  for (const tolerance of ['1e-5', '0.05', '0.02']) assert.ok(results.includes(tolerance), `disclose ${tolerance} exception tolerance`);
});
