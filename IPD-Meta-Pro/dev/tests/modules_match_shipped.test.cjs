'use strict';
// Requirement: dev/modules rebuilds the shipped ipd-meta-pro.html exactly (the page is edited directly in
// places, so the modules can silently fall behind). Renders the manifest the way dev/build.py does
// (blocks joined with a newline; .js blocks wrapped in <script>, with any script_attrs) and compares it with
// the page, line endings normalised. Also refuses a module that is in dev/modules but not in the manifest.
//   node dev/tests/modules_match_shipped.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const mods = path.join(root, 'dev', 'modules');
const lf = (s) => s.replace(/\r\n/g, '\n');
const read = (p) => lf(fs.readFileSync(p, 'utf8'));
const manifest = JSON.parse(read(path.join(mods, 'manifest.json')));
const page = read(path.join(root, 'ipd-meta-pro.html'));
function render(overrides) {
  const parts = manifest.order.map((f) => {
    const c = overrides && f in overrides ? overrides[f] : read(path.join(mods, f));
    return f.endsWith('.js') ? '<script' + ((manifest.script_attrs || {})[f] || '') + '>' + c + '</script>' : c;
  });
  parts.push(manifest.tail);
  return parts.join('\n');
}
let failed = 0;
function check(name, ok, detail) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  [' + String(detail).slice(0, 300) + ']' : '')); if (!ok) failed++; }
const built = render();
let where = '';
if (built !== page) { let i = 0; while (i < built.length && built[i] === page[i]) i++; where = 'first difference at line ' + (built.slice(0, i).split('\n').length) + ': modules ' + JSON.stringify(built.slice(i, i + 80)) + ' vs page ' + JSON.stringify(page.slice(i, i + 80)); }
check('rendering dev/modules reproduces ipd-meta-pro.html', built === page, where);
const onDisk = fs.readdirSync(mods).filter((f) => /\.(js|html)$/.test(f));
const orphans = onDisk.filter((f) => !manifest.order.includes(f));
check('every module file on disk is in the manifest', orphans.length === 0, orphans.join(', '));
check('every manifest entry exists', manifest.order.every((f) => fs.existsSync(path.join(mods, f))));
// the check can fail: a one-character change in a module must make the render differ from the page
const probe = manifest.order.find((f) => f.endsWith('.js') && /runtime-ready/.test(f));
check('negative control: a one-character change in a module is detected', render({ [probe]: read(path.join(mods, probe)) + ' ' }) !== page);
// the recent fixes live in the modules, not only in the page
for (const token of ['function ipdExportMeasure(', 'function ipdRiskScaleNote(', 'censoring flag']) {
  const hit = manifest.order.some((f) => read(path.join(mods, f)).includes(token));
  check('modules carry ' + token, hit);
}
console.log(failed ? failed + ' check(s) failed' : 'all checks passed');
process.exit(failed ? 1 : 0);
