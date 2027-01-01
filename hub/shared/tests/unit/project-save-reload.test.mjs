import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';

const source = readFileSync(new URL('../../../../shared/project-save.js', import.meta.url), 'utf8');

// Exercise the installed handler with DOM/FileReader doubles; native picker behavior
// is covered by the input-value assertion in project-save.spec.mjs.
function fixture() {
  const entries = new Map();
  const elements = new Map();
  const host = { querySelector(selector) {
    if (!elements.has(selector)) elements.set(selector, {
      value: '', files: [], textContent: '',
      addEventListener(type, handler) { this[type] = handler; },
      querySelector: child => host.querySelector(selector + ' ' + child),
    });
    return elements.get(selector);
  } };
  const restored = [];
  const context = {
    document: {},
    localStorage: {
      get length() { return entries.size; },
      key: i => [...entries.keys()][i],
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, String(value)),
      removeItem: key => entries.delete(key),
    },
    FileReader: class {
      readAsText(file) {
        queueMicrotask(() => { this.result = file.text; this.onload(); });
      }
    },
  };
  runInNewContext(source, context);
  assert.equal(context.AlmProject.install({ target: host, onRestore: n => restored.push(n) }), true);
  const input = host.querySelector('.alm-proj-load input');
  const status = host.querySelector('.alm-proj-status');
  function select(file) {
    input.files = [file];
    input.value = 'C:\\fakepath\\p.json';
    input.change({ target: input });
  }
  return { entries, input, status, restored, select };
}

const projectFile = () => ({ text: JSON.stringify({ _schema: 'allmeta-project-v1', entries: { 'ma-studies-v1': '[1]' } }) });

test('the selection clears immediately and the same file restores later changes', async () => {
  const f = fixture(), file = projectFile();
  f.select(file);
  assert.equal(f.input.value, '');
  await setImmediate();
  assert.equal(f.entries.get('ma-studies-v1'), '[1]');
  assert.match(f.status.textContent, /Loaded 1 items/);
  f.entries.set('ma-studies-v1', '[2]');
  f.select(file);
  assert.equal(f.input.value, '');
  await setImmediate();
  assert.equal(f.entries.get('ma-studies-v1'), '[1]');
  assert.deepEqual(f.restored, [1, 1]);
});

test('a failed load clears the selection and allows a corrected file to load', async () => {
  const f = fixture();
  f.select({ text: '{' });
  assert.equal(f.input.value, '');
  await setImmediate();
  assert.match(f.status.textContent, /^Error:/);
  assert.equal(f.entries.size, 0);
  assert.deepEqual(f.restored, []);
  f.select(projectFile());
  await setImmediate();
  assert.equal(f.entries.get('ma-studies-v1'), '[1]');
  assert.deepEqual(f.restored, [1]);
});

test('an empty selection does not start a restore', async () => {
  const f = fixture();
  f.input.change({ target: f.input });
  await setImmediate();
  assert.equal(f.status.textContent, '');
  assert.equal(f.entries.size, 0);
  assert.deepEqual(f.restored, []);
});
