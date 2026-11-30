const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
function page() {
  const html = fs.readFileSync(path.join(root, 'reverse-bayes/index.html'), 'utf8');
  const nodes = {};
  for (const match of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const tag = match[0];
    nodes[match[1]] = {value: /value="([^"]*)"/.exec(tag)?.[1] || '', textContent: '', innerHTML: '', hidden: /\bhidden\b/.test(tag), handlers: {},
      addEventListener(event, handler) {this.handlers[event] = handler;},
      setAttribute(name, value) {this[name] = value;}, focus() {}, click() {return this.handlers.click?.();}};
  }
  nodes.scale.value = 'ratio';
  const context = vm.createContext({console, TextEncoder, crypto: require('node:crypto').webcrypto,
    Blob, URL, setTimeout, document: {getElementById: id => nodes[id], createElement: () => ({click(){}}), body: {appendChild(){}, removeChild(){}}}});
  context.window = context;
  for (const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = /src="([^"]+)"/.exec(script[1]);
    if (src && src[1].includes('webr-runner')) continue;
    vm.runInContext(src ? fs.readFileSync(path.resolve(root, 'reverse-bayes', src[1]), 'utf8') : script[2], context);
  }
  return {context, nodes, html};
}
module.exports = {page};
