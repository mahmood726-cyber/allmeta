// Minimal DOM for running a page's own inline script plus the shared engine files in node (no browser). Statistics come from the page.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
function makePage(root, pageDir, only) {
  const html = fs.readFileSync(path.join(root, pageDir, 'index.html'), 'utf8');
  const els = {};
  const mk = () => ({ value: '', innerHTML: '', textContent: '', hidden: false, checked: false, style: {}, dataset: {}, listeners: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener(k, f) { (this.listeners[k] = this.listeners[k] || []).push(f); },
    fire(k) { (this.listeners[k] || []).forEach(f => f({ target: this })); },
    setAttribute() {}, appendChild() {}, remove() {}, querySelector() { return null; }, querySelectorAll() { return []; }, focus() {}, click() { this.fire('click'); } });
  const doc = { readyState: 'complete', getElementById: id => (els[id] = els[id] || mk()), createElement: () => mk(), addEventListener() {}, querySelector() { return mk(); }, querySelectorAll() { return []; }, body: mk(), documentElement: mk() };
  const ctx = { document: doc, console, Math, JSON, Number, Object, Array, String, Date, Map, Set, isFinite, parseFloat, parseInt, Infinity, NaN, Error, TypeError, RegExp,
    location: { href: 'http://localhost/' + pageDir + '/', protocol: 'http:' }, navigator: { userAgent: 'node' }, setTimeout: f => 0, clearTimeout() {}, requestAnimationFrame: () => 0, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), getComputedStyle: () => ({}),
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, Blob: function () {}, URL: { createObjectURL() { return ''; }, revokeObjectURL() {} } };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  const errs = [];
  for (const m of html.matchAll(/<script(?:\s+src="([^"]+)")?[^>]*>([\s\S]*?)<\/script>/g)) {
    let code;
    if (m[1]) { if (!only.test(m[1])) continue; code = fs.readFileSync(path.resolve(root, pageDir, m[1]), 'utf8'); } else code = m[2];
    try { vm.runInContext(code, ctx, { filename: m[1] || 'inline' }); } catch (e) { errs.push((m[1] || 'inline') + ': ' + e.message); }
  }
  return { ctx, els: new Proxy(els, { get: (t, k) => doc.getElementById(k) }), errs };
}
module.exports = { makePage };
