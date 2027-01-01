// Node-only regressions for PR 541. No browser, network or clinical data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const tick = () => new Promise(resolve => setImmediate(resolve));
function node(tag = 'div') {
  return { tag, style: {}, children: [], attrs: {}, handlers: {}, textContent: '',
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.append(child); },
    prepend(child) { this.children.unshift(child); },
    after(child) { this.afterNode = child; },
    replaceChildren(...children) { this.children = children; },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(k, f) { this.handlers[k] = f; },
    contains() { return false; },
    cloneNode() { return node(tag); }
  };
}

test('missing local libraries get an explanation without changing integrity checks; HTTP stays unchanged', () => {
  for (const protocol of ['file:', 'http:', 'https:']) {
    const body = node(), tags = ['vendor/jszip-3.10.1.min.js', 'https://example.invalid/chart-4.js', 'vendor/plotly-2.js'].map(src => ({
      getAttribute(k) { assert.equal(k, 'src'); return src; }
    }));
    const ctx = { window: { Plotly: {} }, location: { protocol }, URL, document: {
      readyState: 'complete', body, createElement: node,
      getElementById: id => body.children.find(n => n.id === id),
      baseURI: 'file:///copy/page/index.html', querySelectorAll: () => tags
    }};
    const source = read('shared/file-library-notice.js');
    vm.runInNewContext(source, ctx);
    vm.runInNewContext(source, ctx);
    assert.equal(body.children.length, protocol === 'file:' ? 1 : 0);
    if (protocol === 'file:') {
      assert.match(body.children[0].textContent, /file:\/\/.*JSZip.*localhost/);
      assert.doesNotMatch(body.children[0].textContent, /\b(Plotly|Chart)\b/);
      body.replaceChildren(); ctx.window.JSZip = {};
      vm.runInNewContext(source, ctx);
      assert.equal(body.children.length, 0, 'loaded libraries need no warning');
    }
  }
  for (const file of ['HTA/index.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html',
    'Truthcert1/TruthCert-PairwisePro-v1.0-production.html', 'nma-dose-response-app/index.html',
    'nma-pro-v2/nma-pro-v8.0.html', 'revman-importer/index.html']) {
    const html = read(file), notice = html.indexOf('<script src="../shared/file-library-notice.js">');
    assert.ok(notice > 0, file);
    for (const match of html.matchAll(/<script[^>]+integrity=[^>]*>/g)) assert.ok(match.index < notice, file);
  }
});

test('Finder loads its script copy only on file URLs and rejects missing copies', async () => {
  const html = read('finder/index.html');
  const source = html.slice(html.indexOf('function fetchTree()'), html.indexOf('\n      function ', html.indexOf('function fetchTree()') + 1));
  for (const protocol of ['file:', 'https:']) {
    let requested, script;
    const ctx = { window: {}, location: { protocol }, document: {
      createElement: () => ({}), head: { appendChild(s) { script = s; } }
    }, fetch: async url => { requested = url; return { ok: true, json: async () => ({ start: 'network fixture' }) }; } };
    vm.runInNewContext(source, ctx);
    const pending = ctx.fetchTree();
    if (protocol === 'file:') {
      assert.equal(requested, undefined);
      assert.equal(script.src, './decision-tree-data.js');
      ctx.window.ALM_FINDER_TREE = { start: 'local fixture' };
      script.onload();
      assert.equal((await pending).start, 'local fixture');
      delete ctx.window.ALM_FINDER_TREE;
      const missing = ctx.fetchTree(); script.onerror();
      await assert.rejects(missing, /cannot load decision-tree-data/);
    } else {
      assert.equal((await pending).start, 'network fixture');
      assert.equal(requested, './decision-tree.json');
      assert.equal(script, undefined);
    }
  }
});

test('glossary local copy supplies language variants without fetch; HTTP errors reject', async () => {
  const source = read('hub/shared/tooltips.js');
  // Exercise the actual loading functions without needing a layout engine.
  const loaders = source.slice(source.indexOf('let _fileData'), source.indexOf('  function _loadAndRefresh'));
  let appends = 0;
  const ctx = { window: {}, location: { protocol: 'file:' }, URL,
    fetch() { throw new Error('file branch must not fetch'); }, document: {
      baseURI: 'file:///copy/influence/index.html', createElement: () => ({}), head: { appendChild(s) {
        appends++;
        assert.equal(s.src, 'file:///copy/hub/shared/glossary-data.js');
        vm.runInContext(read('hub/shared/glossary-data.js'), ctx);
        s.onload();
      } }
    } };
  vm.createContext(ctx); vm.runInContext(loaders, ctx);
  for (const name of ['glossary.json', 'glossary.es.json', 'glossary.ar.json', 'glossary.zh.json']) {
    const got = await ctx._getJSON('../hub/shared/' + name);
    assert.deepEqual(JSON.parse(JSON.stringify(got)), JSON.parse(read('hub/shared/' + name)));
  }
  assert.equal(appends, 1);
  await assert.rejects(ctx._getJSON('../hub/shared/glossary.xx.json'), /not in glossary-data/);
  // The same loader still fetches over HTTP, including status validation.
  ctx.location.protocol = 'https:';
  ctx.fetch = async () => ({ ok: true, json: async () => ({ marker: 'http' }) });
  assert.equal((await ctx._getJSON('glossary.json')).marker, 'http');
  ctx.fetch = async () => ({ ok: false, status: 404 });
  await assert.rejects(ctx._getJSON('glossary.json'), /HTTP 404/);
});

test('GOSH mounts with an unreadable stylesheet and refuses its style check', () => {
  const panel = node(), plot = node(), buttons = [{ textContent: 'Replay published corpus (stored references)' }];
  const ctx = { window: { AlmGoshPlusManifest: { checks: 1, files: [] } }, AlmGoshPlus: {},
    document: { styleSheets: [{ href: 'file:///copy/style.css', get cssRules() { throw new Error('SecurityError'); } }],
      getElementById: id => id === 'plus-plot' ? plot : panel, querySelectorAll: () => buttons, createElement: node },
    AlmValidate: { mount(el, adapter) { assert.equal(el, panel); return { adapter }; } }
  };
  // Expose the closure's style check solely to test fail-closed behavior.
  vm.runInNewContext(read('gosh/validate/adapter-plus.js').replace('  const adapter=', '  window.checkStyle=styleContract;\n  const adapter='), ctx);
  assert.ok(ctx.window.AlmGoshPlusValidation);
  assert.equal(buttons[0].textContent, 'Re-run extras validation');
  assert.match(panel.children[0].textContent, /file:\/\/.*localhost/);
  assert.throws(() => ctx.window.checkStyle(), /Unreadable: copy\/style.css/);
});

test('shared validator refuses live R visibly on file URLs but runs the HTTP path', async () => {
  for (const protocol of ['file:', 'http:']) {
    const host = node(); let runs = 0;
    const ctx = { location: { protocol }, structuredClone, setInterval() {}, clearInterval() {},
      MutationObserver: class { observe() {} disconnect() {} },
      document: { createElement: node, querySelectorAll: () => [], addEventListener() {}, body: node() },
      AlmWebR: { async runR() { runs++; return { ok: true, stdout: 'ALMJSON:{"x":1}', versions: {} }; } }
    };
    ctx.window = ctx;
    vm.runInNewContext(read('shared/alm-validate.js'), ctx);
    const api = ctx.AlmValidate.mount(host, { paper: {}, corpus: { files: [] }, live: {
      currentState: () => ({}), appValues: () => [{ key: 'x', value: 1 }], buildScript: () => 'synthetic',
      compare: { tolerance: { default: 0 } }
    } });
    const status = host.children.find(n => n.attrs?.role === 'status');
    if (protocol === 'file:') {
      await assert.rejects(api.runLive(), /file:\/\//);
      assert.match(status.textContent, /Validation refused: .*localhost/);
      assert.equal(runs, 0);
    } else {
      assert.equal((await api.runLive()).rows[0].pass, true);
      assert.equal(runs, 1);
    }
  }
});

test('PDF module loads lazily and local refusal offers pasted text', async () => {
  const html = read('rct-extractor/index.html');
  assert.doesNotMatch(html, /import \* as pdfjsLib/);
  const start = html.indexOf('let pdfjsLib = null;'), end = html.indexOf('    const apiUrlEl', start);
  let imports = 0;
  const ctx = { location: { protocol: 'file:' }, moduleFixture: { GlobalWorkerOptions: {}, getDocument() {} },
    importPdf: async () => { imports++; return ctx.moduleFixture; } };
  vm.runInNewContext(html.slice(start, end).replace('import("./vendor/pdf.min.mjs")', 'importPdf()'), ctx);
  await assert.rejects(ctx.loadPdfJs(), /file:\/\/.*Paste the text instead/);
  assert.equal(imports, 0);
  ctx.location.protocol = 'https:';
  await ctx.loadPdfJs(); await ctx.loadPdfJs();
  assert.equal(imports, 1);
  assert.equal(ctx.moduleFixture.GlobalWorkerOptions.workerSrc, './vendor/pdf.worker.min.mjs');
});

test('standalone WebR validator points to paste-back without starting R on file URLs', async () => {
  const html = read('webr-validator/index.html'), start = html.indexOf('async function onRunWebR()');
  const end = html.indexOf('\n    function ', start);
  const logs = []; let status;
  const ctx = { document: { getElementById: () => ({ checked: true }) },
    readState: () => ({ data: 'synthetic' }), parseStudies: () => ({ studies: [{}] }),
    location: { protocol: 'file:' }, clearLog() {}, setStatus: (kind, text) => { status = [kind, text]; }, log: s => logs.push(s) };
  vm.runInNewContext(html.slice(start, end), ctx);
  await ctx.onRunWebR();
  assert.deepEqual(status, ['error', 'WebR unavailable on file://']);
  assert.match(logs.join(' '), /paste-back.*Export R script/);
});

test('EvidenceOS local picker imports synthetic JSON, reports errors, and preserves HTTP topic selection', async () => {
  const report = { schema: 'evidenceos.report.v0.1', summary: { verdict: 'Synthetic report' },
    truthcert: {}, topic: {}, trials: [], publications: [], hardcode_disclosure: [] };
  for (const protocol of ['file:', 'https:']) {
    const nodes = {}, requests = [];
    const ctx = { URLSearchParams, Node: class {}, console, location: { protocol, search: '?report=test-topic' },
      document: { getElementById: id => nodes[id] ||= node(), createElement: node },
      fetch: async url => { requests.push(url); return { ok: true, json: async () => report }; } };
    ctx.window = ctx; vm.createContext(ctx); vm.runInContext(read('evidenceos/app.js'), ctx);
    await tick();
    if (protocol === 'file:') {
      assert.equal(requests.length, 0);
      assert.match(nodes['verdict-detail'].textContent, /file:\/\//);
      const label = nodes['verdict-detail'].afterNode, input = label.children[0];
      assert.match(label.textContent, /report-test-topic.json/);
      // Controls are safe while waiting for the first selected report.
      nodes['trial-filter'].handlers.change({ target: { value: 'all' } });
      input.files = [{ text: async () => JSON.stringify(report) }];
      await input.handlers.change();
      assert.equal(nodes.verdict.textContent, 'Synthetic report');
      input.files = [{ text: async () => '{bad JSON' }]; await input.handlers.change();
      assert.equal(nodes.verdict.textContent, 'Report load failed');
      input.files = [{ text: async () => '{"schema":"wrong"}' }]; await input.handlers.change();
      assert.match(nodes['verdict-detail'].textContent, /Unsupported report schema/);
    } else {
      assert.deepEqual(requests, ['./data/report-test-topic.json']);
      assert.equal(nodes.verdict.textContent, 'Synthetic report');
      assert.equal(nodes['verdict-detail'].afterNode, undefined);
    }
  }
});
