'use strict';
// node --test km-reconstructor/tests/b5_rcheck_stale_verdict.test.cjs
// B5 follow-up to allmeta#762, Codex review round 1 of the cohort-0 refusal. After an R check ("Verify in R") has
// shown its verdict (e.g. MATCH 5/5) and its output, pressing Reconstruct with other inputs -- refused (a Guyot
// cohort of 0) or not -- left that verdict and output on screen beside a result it was not computed from; and a
// check still running when Reconstruct is pressed wrote its verdict over the new result when it finished.
// Requirements: every Reconstruct clears the shown verdict and hides the R output; a check whose inputs changed
// while it ran shows no verdict.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = path.join(__dirname, '..', 'index.html');
// A DOM stub in which the R-check panel mounts: any id resolves to an element; listeners are kept; click() fires them.
function load() {
  const html = fs.readFileSync(PAGE, 'utf8');
  const els = new Map();
  const el = (id) => {
    const h = {};
    const e = { id, value: '', innerHTML: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {},
      classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, getAttribute() { return null; },
      addEventListener(t, f) { (h[t] = h[t] || []).push(f); },
      fire(t) { return Promise.all((h[t] || []).map(f => f({ type: t, target: e }))); },
      click() { e.fire('click'); },
      appendChild() {}, remove() {}, querySelector() { return null; }, querySelectorAll() { return []; },
      parentNode: { insertBefore() {} }, nextSibling: null };
    e.nextElementSibling = id === '__panel' ? el('__results') : null;
    e.closest = () => (id === 'btn-export' ? el('__panel') : null);
    return e;
  };
  // rv-panel is absent until mount() inserts it (mount() returns early if it is already there)
  const get = (id) => { if (id === 'rv-panel') return null; if (!els.has(id)) els.set(id, el(id)); return els.get(id); };
  const document = { readyState: 'complete', body: el('body'), addEventListener() {}, createElement: () => el('__new'),
    querySelector() { return null; }, querySelectorAll() { return []; }, getElementById: get };
  const sb = { document, console, Math, JSON, Number, String, Array, Object, Set, Map, Promise, isFinite, parseFloat, parseInt,
    setTimeout() { return 0; }, navigator: {}, location: { href: 'http://127.0.0.1/km-reconstructor/index.html' },
    localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && (src.startsWith('../hub/') || src.endsWith('webr-runner.js'))) continue;   // UI helpers; WebR is stubbed
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  // the textareas' built-in example is not needed: every test sets its inputs
  get('curve-source').value = 'digitized';
  return { ctx, get };
}

const lines = (...rows) => rows.join('\n');
const CURVE = lines('0, 1', '1, 0.99', '2, 0.98', '3, 0.5', '4, 0.1', '5, 0.09', '6, 0.08', '7, 0.07', '8, 0.06');
const WEBR_OK = { ok: true, stdout: 'R check output\nMATCH 5/5\n', versions: { R: '4.6.0' } };

function setInputs(get, method, risk) {
  get('km-method').value = method; get('curve').value = CURVE; get('risk').value = risk; get('tot-events').value = '';
}

async function checkedMatch() {
  const page = load();
  page.ctx.AlmWebR = { runR: async () => WEBR_OK };
  setInputs(page.get, 'heuristic', '0, 100');
  await page.get('rv-run').fire('click');
  assert.match(page.get('rv-status').textContent, /^MATCH 5\/5/, 'precondition: the R check showed MATCH');
  assert.strictEqual(page.get('rv-out').hidden, false, 'precondition: the R output is shown');
  return page;
}

test('a refused reconstruction (Guyot, cohort 0) clears the previous R-check verdict and output', async () => {
  const { get } = await checkedMatch();
  setInputs(get, 'guyot', '0, 0');
  get('btn-run').click();
  assert.match(get('km-error').textContent, /^Not reconstructed: /);
  assert.doesNotMatch(get('rv-status').textContent, /MATCH|MISMATCH|NOT CHECKED/, 'stale verdict: ' + get('rv-status').textContent);
  assert.strictEqual(get('rv-out').hidden, true, 'stale R output still shown');
});

test('a new valid reconstruction also clears the previous R-check verdict and output', async () => {
  const { get } = await checkedMatch();
  setInputs(get, 'heuristic', '0, 90');
  get('btn-run').click();
  assert.doesNotMatch(get('rv-status').textContent, /MATCH|MISMATCH|NOT CHECKED/, 'stale verdict: ' + get('rv-status').textContent);
  assert.strictEqual(get('rv-out').hidden, true, 'stale R output still shown');
});

test('an R check that finishes after the inputs were reconstructed again shows no verdict', async () => {
  const { ctx, get } = load();
  let finish;
  ctx.AlmWebR = { runR: () => new Promise((r) => { finish = r; }) };
  setInputs(get, 'heuristic', '0, 100');
  const pending = get('rv-run').fire('click');
  await new Promise((r) => setImmediate(r));
  assert.ok(finish, 'the check started');
  setInputs(get, 'guyot', '0, 0');
  get('btn-run').click();
  finish(WEBR_OK);
  await pending;
  assert.doesNotMatch(get('rv-status').textContent, /MATCH/, 'a verdict for earlier inputs was shown: ' + get('rv-status').textContent);
  assert.strictEqual(get('rv-out').hidden, true, 'R output for earlier inputs was shown');
});

test('control: an R check with unchanged inputs still shows its verdict', async () => {
  await checkedMatch();
});
