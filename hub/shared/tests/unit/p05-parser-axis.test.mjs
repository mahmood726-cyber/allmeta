import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('heterogeneity/index.html', root), 'utf8');
// Run the actual main page script and numerical modules without a browser.
// Only DOM/storage and unrelated UI hooks are stubbed; parsing, pooling and
// rendering execute unchanged. Lifecycle scheduling is synchronous here.
function appHarness(saved = null, shareLinks = false) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const listeners = new Map();
      const classes = new Set();
      elements.set(id, {
        value: id === 'f-tau2' ? 'pm' : '', innerHTML: '', textContent: '',
        classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
        setAttribute(name, value) { this[name] = value; },
        querySelector() { return null; },
        addEventListener(type, fn) { listeners.set(type, fn); },
        dispatchEvent(event) { listeners.get(event.type)?.(event); }
      });
    }
    return elements.get(id);
  }
  const context = vm.createContext({
    document: { getElementById: element },
    localStorage: { getItem() { return saved && JSON.stringify(saved); }, setItem() {} },
    location: { hash: '' },
    btoa: value => Buffer.from(value, 'binary').toString('base64'),
    console: { warn() {} },
    alm: { analysisLifecycle: render => render, plotExport() {} }
  });
  context.window = context;
  for (const file of ['shared/ma-core.js', 'shared/heterogeneity-ci.js']) {
    vm.runInContext(readFileSync(new URL(file, root), 'utf8'), context, { filename: file });
  }
  const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find(([, source]) => source.includes('function parseStudies('));
  assert.ok(main, 'The production analysis script must exist');
  vm.runInContext(main[1], context, { filename: 'heterogeneity/index.html' });
  if (shareLinks) {
    vm.runInContext(readFileSync(new URL('hub/shared/url-state.js', root), 'utf8'), context);
    context.__almSnapshot = () => ({ data: element('f-data').value, tau2: element('f-tau2').value });
    context.__almRestore = state => {
      element('f-data').value = state.data;
      element('f-tau2').value = state.tau2;
      element('f-data').dispatchEvent({ type: 'input' });
    };
    // Execute the page's URL initialization after its initial render, just as on reload.
    const init = html.match(/    window\.alm\.urlState\(\{ version: 1 \}\);([\s\S]*?)    window\.alm\.resetUndo\(/);
    assert.ok(init, 'URL initialization boundary must exist');
    vm.runInContext('window.alm.urlState({ version: 1 });' + init[1], context);
  }
  return {
    warnings: () => element('warn-banner').innerHTML,
    hash: () => context.location.hash,
    studies: () => JSON.parse(JSON.stringify(context._almLastStudies())),
    run(data, axis = {}) {
      context.__almAxis = axis;
      element('f-data').value = data;
      element('f-data').dispatchEvent({ type: 'input' });
      return {
        info: context._almLastFE(),
        studies: JSON.parse(JSON.stringify(context._almLastStudies())),
        warnings: element('warn-banner').innerHTML,
        stats: element('stats-wrap').innerHTML,
        svg: element('svg-host').innerHTML,
        invalid: element('f-data')['aria-invalid']
      };
    }
  };
}

for (const [name, data] of [
  ['decimal-comma effects with integer SEs', 'A\t-0,20\t1\nB\t-0,35\t1\nC\t0,05\t1'],
  ['integer effects with decimal-comma SEs', 'A\t2\t0,10\nB\t3\t0,10\nC\t4\t0,10'],
  ['year-shaped effects with decimal-comma SEs', 'A\t2020\t0,10\nB\t2021\t0,10\nC\t2022\t0,10'],
  ['Unicode-minus decimal-comma effects', 'A\t\u22120,20\t1\nB\t\u22120,35\t1\nC\t\u22120,05\t1'],
]) {
  test(`P05 parser regression: refuses ${name} and clears prior results`, () => {
    const app = appHarness();
    assert.ok(app.run('A,2,1\nB,4,1\nC,6,1').info);
    const result = app.run(data);
    assert.equal(result.info, null, `Must refuse input; pooled mean was ${result.info?.sum.mu}`);
    assert.deepEqual(result.studies, []);
    assert.equal(result.stats, '');
    assert.doesNotMatch(result.svg, /<circle/);
    assert.match(result.svg, /No fitted analysis/);
    assert.match(result.warnings, /Analysis blocked/);
    assert.match(result.warnings, /decimal commas are not accepted/);
    assert.equal(result.invalid, 'true');
  });
}

test('P05 parser control: decimal points and integer companions remain valid in tab-separated data', () => {
  for (const data of ['A\t-0.20\t1\nB\t-0.35\t1\nC\t0.05\t1',
    'A\t2020\t0.10\nB\t2021\t0.10\nC\t2022\t0.10']) {
    const result = appHarness().run(data);
    assert.equal(result.info.sum.k, 3);
    assert.equal(result.warnings, '');
    assert.equal(result.invalid, 'false');
  }
});

for (const [name, axis] of [
  ['automatic', {}],
  ['manual', { x: [0, 0.0002], y: [0, 0.0001] }],
]) {
  test(`P05 plot regression: ${name} small ranges have distinct, accurate tick labels on both axes`, () => {
    const result = appHarness().run('A, 0.200, 0.1\nB, 0.201, 0.1\nC, 0.202, 0.1', axis);
    assert.match(result.svg, /<circle/);
    for (const [anchor, coordinate, origin, span, maximum] of [
      ['middle', 'x', 78, 578, axis.x?.[1] ?? Math.max(...result.info.baujat.map(p => p.x)) * 1.1],
      ['end', 'y', 386, -328, axis.y?.[1] ?? Math.max(...result.info.baujat.map(p => p.y)) * 1.15],
    ]) {
      const ticks = [...result.svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)]
        .filter(([, attrs]) => attrs.includes(`text-anchor="${anchor}"`) &&
          attrs.includes('font-size="13"') && attrs.includes('fill="#5c6470"'));
      const labels = ticks.map(([, , label]) => label);
      assert.ok(labels.length >= 3, `${anchor}: expected multiple ticks`);
      assert.equal(new Set(labels).size, labels.length, `${anchor}: duplicate ticks ${labels}`);
      for (const [, attrs, label] of ticks) {
        const position = Number(attrs.match(new RegExp(`\\b${coordinate}="([^"]+)"`))[1]);
        const expected = (position - origin) / span * maximum;
        assert.ok(Math.abs(Number(label) - expected) <= maximum * 1e-6,
          `${anchor}: label ${label} does not describe coordinate ${expected}`);
      }
    }
  });
}

for (const field of ['1,200,000', '\u22120,20e2', 'oops,20']) {
  test(`P05 tab fields stay intact: refuses ${field} in either numeric column`, () => {
    for (const row of [`A\t${field}\t1`, `A\t1\t${field}`]) {
      const result = appHarness().run(`${row}\nB\t2\t1\nC\t3\t1`);
      assert.equal(result.info, null);
      assert.deepEqual(result.studies, []);
      assert.match(result.warnings, /Analysis blocked/);
    }
  });
}

test('P05 share overflow warning survives restoring local data on reload', () => {
  const data = ['A', 'B', 'C'].map((label, i) => `${label.repeat(1500)}\t${i}\t1`).join('\n');
  const app = appHarness(null, true);
  assert.match(app.run(data).warnings, /too long for a share link/);
  assert.equal(app.hash(), '');
  const reloaded = appHarness({ data, tau2: 'pm' }, true);
  assert.deepEqual(reloaded.studies(), app.studies());
  assert.equal(reloaded.hash(), '');
  assert.match(reloaded.warnings(), /too long for a share link/);
});

test('P05 comma guidance distinguishes thousands from decimal notation without guessing', () => {
  const app = appHarness();
  const rejected = app.run('A\t1,200\t0.10\nB\t2,400\t0.10');
  assert.equal(rejected.info, null);
  // Demonstrate the factor-of-1000 error in the previous suggested correction.
  assert.equal(app.run('A\t1.200\t0.10\nB\t2.400\t0.10').info.sum.mu, 1.8);
  assert.equal(app.run('A\t1200\t0.10\nB\t2400\t0.10').info.sum.mu, 1800);
  assert.match(rejected.warnings, /ambiguous/i);
  assert.match(rejected.warnings, /thousands separators/i);
  assert.match(rejected.warnings, /decimal commas/i);
  assert.doesNotMatch(rejected.warnings, /write 1\.200|write 2\.400/);
});
