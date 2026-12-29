// RMST pooling pins on simulated studies. Runs the page's own parser and run()
// in Node with DOM stubs, as the existing rmst-ma-r-validation tests do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
const PAGE = fileURLToPath(new URL('../index.html', import.meta.url));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

function loadPage() {
  const html = readFileSync(PAGE, 'utf8');
  const els = new Map();
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', hidden: false, style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, removeAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'loading', body: el('body'), addEventListener() {}, createElement: el,
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementById(id) { if (!els.has(id)) els.set(id, el(id)); return els.get(id); } };
  const sb = { document, console, setTimeout() { return 0; }, matchMedia() { return { matches: false }; }, navigator: {}, location: { search: '', hash: '' },
    localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && (src.startsWith('../hub/') || /webr-runner|r-check|build-info/.test(src))) continue;   // UI-only helpers
    let code = src ? readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2];
    if (!src) code = code.replace(/\}\)\(\);\s*$/, 'window.__run = run; })();');   // expose the page's run()
    vm.runInContext(code, ctx);
  }
  assert.equal(typeof sb.__run, 'function', 'could not reach the page run()');
  return { sb, document };
}

async function pool(t, text, method = 'REML') {
  const { sb, document } = loadPage();
  document.getElementById('f-method').value = method;
  document.getElementById('f-data').value = text;
  sb.__run();
  return { last: JSON.parse(JSON.stringify(sb._almLastRMST())), headline: document.getElementById('headline').textContent };
}
const ROWS = [['Trial one', 1.8, 0.6], ['Trial two', 0.4, 0.5], ['Trial three', 2.6, 0.9], ['Trial four', 1.1, 0.4], ['Trial five', -0.3, 0.7]];
const text = (rows, k = 1) => rows.map(r => `${r[0]}, ${r[1] * k}, ${r[2] * k}`).join('\n');

for (const method of ['REML', 'DL', 'PM']) {
  test(`rmst-ma ${method}: months or years, the pooled RMST difference is the same quantity (BUGSnet B07, B08; pcnetmeta P01)`, async t => {
    const m = (await pool(t, text(ROWS), method)).last;
    assert.equal(m.k, 5);
    for (const k of [1 / 12, 30.44, 1000]) {
      const y = (await pool(t, text(ROWS, k), method)).last;
      for (const f of ['mu', 'se', 'ciLo', 'ciHi', 'piLo', 'piHi']) close(y[f] / k, m[f], 1e-7 * Math.max(1, Math.abs(m[f])), `x${k} ${f}`);
      close(y.tau2 / (k * k), m.tau2, 1e-6 * Math.max(1, m.tau2), `x${k} tau2`);
      close(y.I2, m.I2, 1e-5, `x${k} I2`);
    }
  });
  test(`rmst-ma ${method}: row order does not matter, and reversing every sign reverses the pooled difference (BUGSnet B01)`, async t => {
    const m = (await pool(t, text(ROWS), method)).last;
    const r = (await pool(t, text(ROWS.slice().reverse()), method)).last;
    const n = (await pool(t, text(ROWS.map(x => [x[0], -x[1], x[2]])), method)).last;
    for (const f of ['mu', 'se', 'tau2']) close(r[f], m[f], 1e-9, `reversed ${f}`);
    close(n.mu, -m.mu, 1e-9, 'sign'); close(n.ciLo, -m.ciHi, 1e-9, 'CI'); close(n.tau2, m.tau2, 1e-9, 'tau2');
  });
}

test('rmst-ma: labels with ":" "[" "]" quotes and shared prefixes are kept as typed, one row each (BUGSnet B03; multinma 13)', async t => {
  const labels = ['Drug A', 'Drug AB', 'A:B [1]', '"Smith, 2019"', 'I'];
  const m = (await pool(t, ROWS.map((r, i) => `${labels[i]}, ${r[1]}, ${r[2]}`).join('\n'))).last;
  const base = (await pool(t, text(ROWS))).last;
  assert.equal(m.k, 5);
  close(m.mu, base.mu, 1e-12, 'mu');
  assert.deepEqual(m.studies.map(s => s.label), ['Drug A', 'Drug AB', 'A:B [1]', 'Smith, 2019', 'I']);
});

test('rmst-ma: a non-finite or non-positive SE is refused and named, not pooled (multinma 88)', async t => {
  const r = await pool(t, text(ROWS) + '\nBad one, 1.0, 0\nBad two, Inf, 0.5\nBad three, 1.0, -0.2');
  assert.equal(r.last.k, 5);
  close(r.last.mu, (await pool(t, text(ROWS))).last.mu, 1e-12, 'mu from the five valid rows');
});

