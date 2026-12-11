const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
function page() {
  const html = fs.readFileSync(path.join(root, 'multiplicative-ma/index.html'), 'utf8');
  const elements = {};
  const el = id => elements[id] ||= { value: id === 'scale' ? 'linear' : '', innerHTML: '', textContent: '', addEventListener() {} };
  const ctx = { document: { getElementById: el, querySelector: el } };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of ['shared/ma-core.js', 'shared/uwls.js', 'multiplicative-ma/re-options.js']) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), ctx);
  vm.runInContext(html.match(/<script>\s*([\s\S]*?)<\/script>/)[1], ctx);
  return { html, el, ctx };
}
module.exports = { page };
