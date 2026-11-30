// Offline DOM contract harness: executes the actual page scripts and engine.
// It does not substitute for visual/browser accessibility testing.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '../..');
class Element {
  constructor(tag = 'div') { this.tagName = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.value = ''; this._text = ''; }
  get childNodes() { return this.children; }
  get firstChild() { return this.children[0]; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  set innerHTML(v) { this.textContent = v; }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) { this.children.splice(this.children.indexOf(c), 1); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(k, f) { (this.listeners[k] ||= []).push(f); }
  async fire(k) { for (const f of this.listeners[k] || []) await f({ target: this }); }
  click() { return this.fire('click'); }
  focus() { this.focused = true; }
}
function open() {
  const html = fs.readFileSync(path.join(ROOT, 'gsdesign/index.html'), 'utf8');
  const els = {};
  for (const m of html.matchAll(/<([\w-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const e = els[m[3]] = new Element(m[1]);
    for (const a of m[2].matchAll(/([\w-]+)="([^"]*)"/g)) { e.setAttribute(a[1], a[2]); e[a[1]] = a[2]; }
    if (m[1] === 'select') {
      const body = html.slice(m.index + m[0].length).split('</select>')[0];
      const opts = [...body.matchAll(/<option value="([^"]+)"([^>]*)>/g)];
      e.value = (opts.find(x => /selected/.test(x[2])) || opts[0])[1];
    }
    if (m[1] === 'p') e.textContent = html.slice(m.index + m[0].length).split('</p>')[0].replace(/<[^>]*>/g, '');
  }
  const context = { console, Blob, TextEncoder, crypto: require('node:crypto').webcrypto,
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, setTimeout: f => f(),
    location: { hash: '' }, history: { replaceState() {} },
    document: { getElementById: id => els[id] || null, createElement: tag => new Element(tag),
      createElementNS: (_, tag) => new Element(tag), body: new Element('body') } };
  context.window = context; vm.createContext(context);
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = /src="([^"]+)"/.exec(m[1]);
    if (src && /webr-runner/.test(src[1])) continue; // never fetch a runtime
    const code = src ? fs.readFileSync(path.resolve(ROOT, 'gsdesign', src[1]), 'utf8') : m[2];
    vm.runInContext(code, context, { filename: src ? src[1] : 'index.html' });
  }
  return { els, context, async set(id, value) { els[id].value = value; await els[id].fire('input'); await els[id].fire('change'); } };
}
function snapshot(p) {
  const tree = e => ({ tag: e.tagName, text: e._text, attrs: e.attrs, children: e.children.map(tree) });
  return { inputs: Object.fromEntries(Object.entries(p.els).filter(([,e]) => ['input','select'].includes(e.tagName) && e.id !== 'settings-file').map(([id,e]) => [id,e.value])),
    outputs: Object.fromEntries(['summary','tb','plot','note','simth','simtb','simnote'].map(id => [id,tree(p.els[id])])) };
}
module.exports = { open, snapshot, ROOT };
