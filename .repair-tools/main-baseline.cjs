const fs = require('node:fs');
const path = require('node:path');
const {fileURLToPath} = require('node:url');
const original = fs.readFileSync;
const sources = JSON.parse(original(path.join(__dirname, 'main-sources.json'), 'utf8'));
fs.readFileSync = function(file, options) {
  if (typeof file === 'string' || file instanceof URL) {
    const key = path.resolve(file instanceof URL ? fileURLToPath(file) : file).toLowerCase();
    if (key in sources) return typeof options === 'string' || options?.encoding ? sources[key] : Buffer.from(sources[key]);
  }
  return original.apply(this, arguments);
};
require('node:module').syncBuiltinESMExports();
