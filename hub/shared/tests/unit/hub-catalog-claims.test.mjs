// A hub summary may only describe features the linked page actually ships.
// Codex review of #806: the RoBMA card advertised the 36-model PSMA ensemble
// while robma/index.html still ran the four-model engine only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function catalog() {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'hub/projects.js'), 'utf8'), ctx);
  return ctx.window.HTML_APPS_PROJECTS;
}

test('RoBMA card advertises PSMA only when the page loads the PSMA engine', () => {
  const robma = catalog().find((p) => p.path === './robma/index.html');
  assert.ok(robma, 'robma entry present');
  const page = fs.readFileSync(path.join(ROOT, 'robma/index.html'), 'utf8');
  const claims = /PSMA/i.test(robma.summary + ' ' + (robma.tags || []).join(' '));
  const ships = /robma-psma\.js/.test(page);
  assert.ok(!claims || ships, 'hub claims RoBMA-PSMA but robma/index.html does not load shared/robma-psma.js');
});
