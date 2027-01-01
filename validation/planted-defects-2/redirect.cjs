// Test-only source substitution. Never writes to the production engine.
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { syncBuiltinESMExports } = require('node:module');
const original = fs.readFileSync;
const target = path.resolve(process.env.PD2_TARGET);
const replacement = original(process.env.PD2_SOURCE);
function matches(p) {
  if (p instanceof URL) p = fileURLToPath(p);
  return typeof p === 'string' && path.resolve(p) === target;
}
fs.readFileSync = function (p, options) {
  if (!matches(p)) return original.apply(this, arguments);
  fs.appendFileSync(process.env.PD2_TRACE, `${process.pid}\n`);
  const encoding = typeof options === 'string' ? options : options?.encoding;
  return encoding ? replacement.toString(encoding) : Buffer.from(replacement);
};
// ESM named imports of fs must see the same replacement as CommonJS and VM loaders.
syncBuiltinESMExports();
const Module = require('node:module');
const js = Module._extensions['.js'];
Module._extensions['.js'] = function (mod, filename) {
  if (!matches(filename)) return js(mod, filename);
  fs.appendFileSync(process.env.PD2_TRACE, `${process.pid}\n`);
  mod._compile(replacement.toString('utf8'), filename);
};
