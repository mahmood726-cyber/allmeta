'use strict';
// Load named top-level functions of the page (HTML bundle or app.js) together with everything they reference
// (top-level functions and consts), with no DOM. The DOM-touching progress function is replaced by a no-op.
const fs = require('node:fs'), path = require('node:path');
const BUNDLE = process.env.PAIRWISE_BUNDLE || path.join(__dirname, '..', 'TruthCert-PairwisePro-v1.0-bundle.html');
const APP = process.env.PAIRWISE_APP || path.join(__dirname, '..', 'app.js');

function blockEnd(src, open) {
  let d = 0;
  for (let k = open; k < src.length; k++) {
    const ch = src[k];
    if (ch === '{') d++; else if (ch === '}' && --d === 0) return k + 1;
  }
  throw new Error('unbalanced block');
}
function index(src) {
  const defs = new Map();
  // a definition starts a line, or follows `;` / `}` (the minified variants hold many top-level functions on one line)
  const re = /(?:^|(?<=[;}]))function\s+([A-Za-z_$][\w$]*)\s*\(|^const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\(?\s*function|\{)/gm;
  let m;
  while ((m = re.exec(src))) {
    const name = m[1] || m[2];
    if (defs.has(name)) continue;          // first definition wins (later duplicates are other panels' helpers)
    const mm = /\)\s*\{/.exec(src.slice(m.index));
    const open = m[1] ? m.index + mm.index + mm[0].length - 1 : src.indexOf('{', m.index + m[0].length - 1);
    let end = blockEnd(src, open);
    if (m[2]) end = src.indexOf(';', end) + 1;   // const X = (function () { ... })();
    defs.set(name, src.slice(m.index, end));
  }
  return defs;
}
function closure(file, roots, stubs) {
  const src = fs.readFileSync(file, 'utf8'), defs = index(src), seen = new Set(), order = [], todo = roots.slice();
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || (stubs && n in stubs) || !defs.has(n)) continue;
    seen.add(n); order.push(n);
    const body = defs.get(n);
    for (const other of defs.keys()) if (!seen.has(other) && new RegExp('(?<![\\w$.])' + other.replace(/\$/g, '\\$') + '(?![\\w$])').test(body)) todo.push(other);
  }
  return order.map((n) => defs.get(n)).join('\n');
}
exports.BUNDLE = BUNDLE; exports.APP = APP;
exports.dump = (file, roots) => closure(file, roots, { updateRoBMAProgress: 1 });
// the embedded copy of shared/gsdesign.js (an anonymous IIFE that sets AlmGSDesign on the global object)
exports.embeddedEngine = (file) => {
  const src = fs.readFileSync(file, 'utf8'), a = src.indexOf('/* >>> begin embedded shared/gsdesign.js'), b = src.indexOf('/* <<< end embedded shared/gsdesign.js */');
  if (a < 0 || b < 0) return '';   // a page without the engine (the version before the fix)
  return src.slice(src.indexOf('\n', a) + 1, b).replace(/\n$/, '');
};
exports.loadFrom = (file, roots, exportNames) =>
  // AlmTail is the shared upper-tail engine the pages load with <script src="../shared/upper-tail.js">
  new Function('updateRoBMAProgress', 'AlmTail', exports.embeddedEngine(file) + '\n' + closure(file, roots, { updateRoBMAProgress: 1 }) + '\nreturn {' + exportNames.join(',') + '};')(() => {}, require('../../shared/upper-tail.js'));
exports.load = (roots, exportNames) => exports.loadFrom(BUNDLE, roots, exportNames);
