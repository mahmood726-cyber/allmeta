import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Exercise the real browser-test callbacks without needing a browser process.
const specUrl = new URL('../../hub/shared/tests/proportion-ma-usability.spec.mjs', import.meta.url);
const source = readFileSync(specUrl, 'utf8')
  .replace(/^import .* from .*;\r?\n/gm, '')
  .replaceAll('import.meta.url', JSON.stringify(specUrl.href));
const callbacks = new Map();
const register = (name, callback) => callbacks.set(name, callback);
register.describe = (_name, callback) => callback();
register.describe.configure = () => {};
const expect = actual => ({
  toEqual: expected => assert.equal(JSON.stringify(actual), JSON.stringify(expected)),
  toContainText: async () => {},
  toHaveCount: async () => {},
});
expect.poll = callback => ({ toBe: async expected => assert.equal(await callback(), expected) });
const watch = vm.runInNewContext(source + '\nwatch;', { test: register, URL, expect });
const offlineTest = callbacks.get('1b zero install: file:// with the network offline');
assert.equal(typeof offlineTest, 'function');

// Port of the draft's startup regression, with error/warning injection added.
async function runOffline(browserName, events = []) {
  let offline = false;
  let navigations = 0;
  let reruns = 0;
  const routes = [];
  const socketRoutes = [];
  const listeners = new Map();
  const context = {
    setOffline: async value => { offline = value; },
    route: async (pattern, handler) => { routes.push({ pattern, handler }); },
    routeWebSocket: async (pattern, handler) => { socketRoutes.push({ pattern, handler }); },
  };
  async function probeNetwork() {
    for (const url of ['http://example.invalid/startup.js',
      'https://example.invalid/startup.js', 'http://127.0.0.1:8000/startup.js']) {
      let aborted = false;
      if (!offline) for (const { pattern, handler } of routes) {
        if (pattern.test(url)) await handler({ abort: async () => { aborted = true; } });
      }
      assert.ok(offline || aborted, `${browserName} allows network access: ${url}`);
    }
    for (const url of ['ws://example.invalid/startup', 'wss://example.invalid/startup']) {
      let closed = false;
      if (!offline) for (const { pattern, handler } of socketRoutes) {
        if (pattern.test(url)) await handler({ close: async () => { closed = true; } });
      }
      assert.ok(offline || closed, `${browserName} allows a WebSocket: ${url}`);
    }
  }
  const page = {
    on: (event, handler) => { listeners.set(event, handler); },
    locator: () => ({ click: async () => { reruns++; await probeNetwork(); } }),
    goto: async url => {
      navigations++;
      assert.match(url, /^file:\/\/\/.*\/proportion-ma\/index\.html$/);
      if (browserName === 'webkit') assert.equal(offline, false, 'WebKit needs online file navigation');
      // Probe at navigation entry, before loading any page scripts.
      await probeNetwork();
      for (const { pattern } of routes) assert.equal(pattern.test(url), false, 'file navigation remains available');
      for (const [event, payload] of events) listeners.get(event)?.(payload);
    },
  };
  await offlineTest({ page, context, browserName });
  assert.equal(navigations, 1);
  assert.equal(reruns, 1);
  assert.equal(offline, true, 'the analysis rerun retains native offline mode');
}

const refusal = {
  name: 'Fetch API cannot load file',
  message: '///C:/workspace%20copy/hub/shared/glossary.json due to access control checks.',
};
const warning = {
  type: () => 'warning',
  text: () => '[alm.tooltips] glossary fetch failed: TypeError: Load failed',
};
for (const browserName of ['chromium', 'firefox', 'webkit']) {
  test(`${browserName}: file startup and analysis block HTTP(S) and WebSockets`, () => runOffline(browserName));
  test(`${browserName}: handled glossary refusal is allowed only in WebKit`, async () => {
    const run = runOffline(browserName, [['pageerror', refusal], ['console', warning]]);
    if (browserName === 'webkit') await run;
    else await assert.rejects(run, assert.AssertionError);
  });
}

test('WebKit requires one catch warning per glossary refusal', async () => {
  await assert.rejects(runOffline('webkit', [['pageerror', refusal]]), assert.AssertionError);
  await assert.rejects(runOffline('webkit', [
    ['pageerror', refusal], ['pageerror', refusal], ['console', warning],
  ]), assert.AssertionError);
  await runOffline('webkit', [
    ['pageerror', refusal], ['pageerror', refusal], ['console', warning], ['console', warning],
  ]);
});

test('an unrelated warning or a console error does not prove the refusal was handled', async () => {
  for (const consoleMessage of [
    { ...warning, type: () => 'error' },
    { ...warning, text: () => 'unrelated warning' },
  ]) await assert.rejects(runOffline('webkit', [
    ['pageerror', refusal], ['console', consoleMessage],
  ]), assert.AssertionError);
});

test('other page errors still fail the WebKit offline test', async () => {
  for (const error of [
    { ...refusal, name: 'TypeError' },
    { ...refusal, name: 'Fetch API cannot load https' },
    { ...refusal, message: refusal.message.replace('glossary.json', 'required.json') },
    { ...refusal, message: refusal.message.replace('/hub/shared/', '/other/') },
    { ...refusal, message: refusal.message + ' Unexpected failure.' },
  ]) await assert.rejects(runOffline('webkit', [
    ['pageerror', error], ['console', warning],
  ]), assert.AssertionError);
});

test('ordinary page loads do not set aside glossary page errors', () => {
  const listeners = new Map();
  const observed = watch({ on: (event, handler) => listeners.set(event, handler) });
  listeners.get('pageerror')(refusal);
  assert.equal(observed.errors.length, 1);
  assert.equal(observed.glossaryRefusals, 0);
});

test('proportion FT spec accepts both meta-CSP warnings and preserves real CSP errors', () => {
  const ft = readFileSync(new URL('../../tests/playwright/proportion-ma-ft.spec.mjs', import.meta.url), 'utf8');
  const benign = vm.runInNewContext(ft.match(/^const BENIGN = (.*);$/m)[1]);
  for (const wording of ['a <meta>', 'an HTML meta']) {
    assert.ok(benign.test(`The Content Security Policy directive 'frame-ancestors' is ignored when delivered via ${wording} element.`));
  }
  for (const message of [
    "Refused to load a script because it violates the Content Security Policy directive 'script-src'.",
    "The Content Security Policy directive 'script-src' is ignored when delivered via an HTML meta element.",
    "frame-ancestors' is ignored when delivered via an HTTP header",
  ]) assert.equal(benign.test(message), false);
});
