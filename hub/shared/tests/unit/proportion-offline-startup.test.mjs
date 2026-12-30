import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const specUrl = new URL('../proportion-ma-usability.spec.mjs', import.meta.url);
const source = readFileSync(specUrl, 'utf8')
  .replace(/^import .* from .*;\r?\n/gm, '')
  .replaceAll('import.meta.url', JSON.stringify(specUrl.href));
const callbacks = new Map();
const register = (name, callback) => callbacks.set(name, callback);
register.describe = (_name, callback) => callback();
register.describe.configure = () => {};
vm.runInNewContext(source, {
  test: register,
  URL,
  expect: actual => ({
    toEqual: expected => assert.equal(JSON.stringify(actual), JSON.stringify(expected)),
    toContainText: async () => {},
    toHaveCount: async () => {},
  }),
});
const offlineTest = callbacks.get('1b zero install: file:// with the network offline');
assert.equal(typeof offlineTest, 'function');

for (const browserName of ['chromium', 'firefox', 'webkit']) {
  test(`${browserName}: file startup blocks network before navigation and analysis`, async () => {
    let offline = false;
    let navigations = 0;
    let reruns = 0;
    const routes = [];
    const socketRoutes = [];
    const context = {
      setOffline: async value => { offline = value; },
      route: async (pattern, handler) => { routes.push({ pattern, handler }); },
      routeWebSocket: async (pattern, handler) => { socketRoutes.push({ pattern, handler }); },
      browser: () => ({ browserType: () => ({ name: () => browserName }) }),
    };
    const page = {
      on: () => {},
      context: () => context,
      locator: () => ({ click: async () => { reruns++; } }),
      goto: async url => {
        navigations++;
        assert.match(url, /^file:\/\/\/.*\/proportion-ma\/index\.html$/);
        // Probe startup requests at navigation entry, before load can resolve.
        for (const requestUrl of ['http://example.invalid/startup.js',
          'https://example.invalid/startup.js', 'http://127.0.0.1:8000/startup.js']) {
          let aborted = false;
          if (!offline) {
            for (const { pattern, handler } of routes) {
              if (pattern.test(requestUrl)) await handler({
                abort: async () => { aborted = true; },
              });
            }
          }
          assert.ok(offline || aborted, `${browserName} enters navigation with network access: ${requestUrl}`);
        }
        for (const socketUrl of ['ws://example.invalid/startup', 'wss://example.invalid/startup']) {
          let closed = false;
          if (!offline) for (const { pattern, handler } of socketRoutes) {
            if (pattern.test(socketUrl)) await handler({ close: async () => { closed = true; } });
          }
          assert.ok(offline || closed, `${browserName} allows a startup WebSocket: ${socketUrl}`);
        }
        if (!offline) for (const { pattern } of routes) {
          assert.equal(pattern.test(url), false, 'file navigation must remain available');
        }
      },
    };
    await offlineTest({ page, context, browserName });
    assert.equal(navigations, 1);
    assert.equal(reruns, 1);
    assert.equal(offline, true, 'the analysis rerun retains native offline mode');
  });
}
