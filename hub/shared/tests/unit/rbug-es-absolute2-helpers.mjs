// Lane absolute2 (effectsize register check): run a shipped page's own inline code, with its own script files, in
// the node:vm page harness. Timers are queued and drained so that pages which defer their run still execute.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadPage, text } from './helpers/page-vm.mjs';

const ROOT = new URL('../../../../', import.meta.url);
const SKIP = /a11y|build-info|parity|webr|truthcert|app-flow|export|bus/i;

export function page(pg, values = {}) {
  const html = readFileSync(new URL(pg + '/index.html', ROOT), 'utf8');
  const srcs = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map(m => path.posix.normalize(pg + '/' + m[1].split('?')[0])).filter(s => !SKIP.test(s));
  const q = [];
  const p = loadPage(pg + '/index.html', { shared: srcs, globals: { setTimeout: fn => { q.push(fn); return q.length; }, requestAnimationFrame: fn => { q.push(fn); return q.length; } } });
  const drain = () => { let n = 0; while (q.length && n++ < 50) { const f = q.shift(); if (typeof f === 'function') f(); } };
  drain();
  const set = vals => { for (const [k, v] of Object.entries(vals)) { if (typeof v === 'boolean') p.el(k).checked = v; else p.el(k).value = String(v); } };
  set(values);
  return {
    p, set,
    run: (btn = 'btn-run') => { p.fire(btn); drain(); },
    out: id => text(p.el(id).innerHTML) || String(p.el(id).textContent || ''),
  };
}
