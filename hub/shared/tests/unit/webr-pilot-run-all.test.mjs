// webr-pilot "Run all in order": each step must finish when the worker's reply for that step arrives.
// Found 2026-12-11 in Chromium (local server, 9-step sequence): every reply that succeeded was logged as
// "OK   <cmd>:" (tag "OK  " + space) but the waiter looked for "OK  <cmd>:", so each successful step
// (session, import, the final session) waited the full 90 s and logged "TIMEOUT waiting for <cmd>" although
// the worker had answered OK. The session button also stayed disabled until WebR.init() succeeded, which
// never happens in Chromium, so the second-tab session check the page asks for could not be run.
// The page script runs here with a stub SharedWorker that answers every command at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../webr-pilot/index.html', import.meta.url), 'utf8');
const script = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');

function load(delays = {}) {
  const els = {};
  const el = id => (els[id] ||= { id, textContent: id === 'log' ? 'start' : '', disabled: /^b-(init|math|vector|metafor|rma|plot|session)$/.test(id) && html.includes(`id="${id}" disabled`), scrollTop: 0, scrollHeight: 0, onclick: null });
  const replies = { session: { ok: true, sessionId: 'abc' }, import: { ok: true, ms: 1 }, init: { ok: false, error: 'ReferenceError: Worker is not defined' } };
  class SharedWorker {
    constructor() {
      const port = this.port = { onmessage: null, start() {},
        postMessage(cmd) { setTimeout(() => port.onmessage({ data: { cmd, ...(replies[cmd] || { ok: false, error: 'WebR not initialised' }) } }), delays[cmd] || 5); } };
    }
  }
  const ctx = { document: { getElementById: el }, console: { log() {} }, setTimeout, clearTimeout, setInterval, clearInterval, Date, JSON, Promise, SharedWorker };
  ctx.self = ctx; ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(script, ctx);
  return el;
}

test('webr-pilot: Run all finishes promptly and logs no TIMEOUT for steps the worker answered', async () => {
  const el = load();
  const t0 = Date.now();
  await el('b-all').onclick();
  const log = el('log').textContent;
  assert.ok(log.includes('--- run-all complete ---'), log);
  assert.ok(!/TIMEOUT/.test(log), 'false TIMEOUT lines:\n' + log);
  assert.ok(Date.now() - t0 < 20000, 'run-all took ' + (Date.now() - t0) + ' ms');
  assert.ok(/OK +import:/.test(log) && /FAIL init:/.test(log), log);
});

test('webr-pilot: the session probe can be sent without WebR (second-tab check)', () => {
  const el = load();
  assert.equal(el('b-session').disabled, false);
});

// Follow-up: a second "Run all" click while a run is in flight used to replace the shared waiter, so the
// first run's import step waited the full 90 s and logged a false TIMEOUT although the worker answered.
test('webr-pilot: a second Run all click during a run causes no TIMEOUT or 90 s stall', async () => {
  const el = load({ import: 300 });
  const t0 = Date.now();
  const first = el('b-all').onclick();
  await new Promise(r => setTimeout(r, 100));
  const second = el('b-all').onclick();
  const done = Promise.all([first, second]).then(() => 'done');
  const res = await Promise.race([done, new Promise(r => setTimeout(() => r('stalled'), 5000).unref())]);
  assert.equal(res, 'done', 'Run all stalled; log:\n' + el('log').textContent);
  assert.ok(!/TIMEOUT/.test(el('log').textContent), el('log').textContent);
  assert.ok(Date.now() - t0 < 5000);
});
