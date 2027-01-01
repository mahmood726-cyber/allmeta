'use strict';
// Pull named top-level functions (and constants) out of the bundle and evaluate them together, no DOM needed.
const fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'TruthCert-PairwisePro-v1.0-bundle.html'), 'utf8');
function grab(name) {
  const a = html.indexOf('function ' + name + '(');
  if (a < 0) throw new Error('not found: ' + name);
  let d = 0; const mm = /\)\s*\{/.exec(html.slice(a)); let j = a + mm.index + mm[0].length - 1;
  for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) { return html.slice(a, k + 1); } }
  throw new Error('unbalanced: ' + name);
}
exports.load = (names, exportNames, pre = '') =>
  new Function(pre + '\n' + names.map(grab).join('\n') + '\nreturn {' + exportNames.join(',') + '};')();
exports.grab = grab;
