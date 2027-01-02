/* shared/methods-panel.js - one "Methods and results" panel for any analysis page.
 *
 * The page supplies getSpec(): a settings object for AlmMethodsText.write (shared/methods-text.js), built only from
 * what the page actually computed and used (estimator, interval, k, exclusions, result). The panel shows the methods
 * paragraph and the results sentence, lists what is still missing, and offers Copy and Download (.txt, .md).
 * It computes nothing statistical and writes no sentence of its own beyond the headings: a method the page did not use
 * is never named, and a number is only echoed from spec.result.
 * Browser: AlmMethodsPanel.mount({container, getSpec, page, filename}). Node: compose(), build() for tests.
 */
(function (global) {
  'use strict';
  function writer() { return global.AlmMethodsText || (typeof require !== 'undefined' ? require('./methods-text.js') : null); }

  // Plain-text pieces: { methods, results, references[], missing[], warnings[] } -> { text, markdown }
  function compose(r, title) {
    var t = title || 'Methods and results';
    var refs = (r.references || []).map(function (x, i) { return (i + 1) + '. ' + x.text; });
    var text = ['Methods', r.paragraph || '', '', 'Results', r.results || '(no pooled result to report yet)', ''].concat(refs.length ? ['References'].concat(refs) : []).join('\n').replace(/\n+$/, '') + '\n';
    var md = ['## ' + t, '', '### Methods', '', r.paragraph || '', '', '### Results', '', r.results || '_No pooled result to report yet._', ''].concat(refs.length ? ['### References', ''].concat(refs, ['']) : []).join('\n');
    return { text: text, markdown: md };
  }

  // spec -> { r, text, markdown }; r.missing / r.warnings are shown on the page but not put in the copied text
  function build(spec, title) {
    var W = writer(), r = W.write(spec);
    // Page-supplied sentences for things the shared writer has no wording for (a moderator, a slope). They are the page's own
    // facts about what it did, so they are appended after the writer's sentences; resultsText replaces the pooled-effect sentence.
    if (spec.extraMethods && spec.extraMethods.length) r.paragraph = (r.paragraph ? r.paragraph + ' ' : '') + spec.extraMethods.join(' ');
    if (spec.resultsText) r.results = spec.resultsText;
    if (spec.coveredByExtra) r.missing = r.missing.filter(function (m) { return !spec.coveredByExtra.some(function (c) { return m.indexOf(c) >= 0; }); });
    var c = compose(r, title);
    return { r: r, text: c.text, markdown: c.markdown };
  }

  function softwareName(pageName) {
    var bi = global.AlmBuildInfo, o = { name: 'the Ahmadmeta "' + pageName + '" page' };
    if (bi && bi.version) o.version = bi.version + (bi.sha && !/^0+$/.test(bi.sha) ? ' (commit ' + bi.sha.slice(0, 7) + ')' : '');
    return o;
  }

  function mount(o) {
    var doc = global.document, host = typeof o.container === 'string' ? doc.querySelector(o.container) : o.container;
    if (!host) return null;
    var last = null;
    function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
    function download(name, mime, body) {
      var a = doc.createElement('a'), u = global.URL.createObjectURL(new global.Blob([body], { type: mime + ';charset=utf-8' }));
      a.href = u; a.download = name; doc.body.appendChild(a); a.click(); doc.body.removeChild(a);
      setTimeout(function () { global.URL.revokeObjectURL(u); }, 1000);
    }
    function flash(btn, msg) { var t = btn.getAttribute('data-label') || btn.textContent; btn.setAttribute('data-label', t); btn.textContent = msg; setTimeout(function () { btn.textContent = t; }, 1400); }
    function refresh() {
      while (host.firstChild) host.removeChild(host.firstChild);
      var spec = null;
      try { spec = o.getSpec(); } catch (e) { spec = null; }
      host.setAttribute('data-alm-methods-panel', '1');
      host.appendChild(el('h2', null, 'Methods and results text'));
      if (spec && spec.blocked) { var bl = el('p', 'hint', spec.blocked); bl.id = 'alm-mp-blocked'; host.appendChild(bl); last = null; return; }
      if (!spec) { host.appendChild(el('p', 'hint', 'Run an analysis first. The text is written from the settings and numbers the page used.')); last = null; return; }
      spec.software = spec.software || softwareName(o.page || 'this');
      last = build(spec, o.title);
      if (spec.assumption) { var as = el('p', 'hint', 'Assumed by this text: ' + spec.assumption); as.id = 'alm-mp-assumption'; host.appendChild(as); }
      host.appendChild(el('p', 'hint', 'Written from what this page computed, in PRISMA 2020 / MOOSE wording. Check it against your protocol before you paste it.'));
      var m = el('p', null, last.r.paragraph); m.id = 'alm-mp-methods'; host.appendChild(el('h3', null, 'Methods')); host.appendChild(m);
      var rs = el('p', null, last.r.results || 'No pooled result to report yet.'); rs.id = 'alm-mp-results'; host.appendChild(el('h3', null, 'Results')); host.appendChild(rs);
      var row = el('div', 'row');
      var cp = el('button', null, 'Copy methods and results'); cp.type = 'button'; cp.id = 'alm-mp-copy';
      cp.addEventListener('click', function () {
        if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) global.navigator.clipboard.writeText(last.text).then(function () { flash(cp, 'Copied'); }, function () { flash(cp, 'Copy blocked: use Download'); });
        else flash(cp, 'Copy blocked: use Download');
      });
      var dt = el('button', null, 'Download .txt'); dt.type = 'button'; dt.id = 'alm-mp-txt';
      dt.addEventListener('click', function () { download((o.filename || 'methods-and-results') + '.txt', 'text/plain', last.text); });
      var dm = el('button', null, 'Download .md'); dm.type = 'button'; dm.id = 'alm-mp-md';
      dm.addEventListener('click', function () { download((o.filename || 'methods-and-results') + '.md', 'text/markdown', last.markdown); });
      [cp, dt, dm].forEach(function (b) { b.style.minHeight = '24px'; });
      row.appendChild(cp); row.appendChild(dt); row.appendChild(dm); host.appendChild(row);
      var todo = last.r.missing.filter(function (x) { return !/software/.test(x); });
      if (todo.length) { var n = el('p', 'hint', 'Still to add before you reuse this (the page did not do these, so the text does not claim them): ' + todo.join('; ') + '.'); n.id = 'alm-mp-missing'; host.appendChild(n); }
      last.r.warnings.forEach(function (w) { host.appendChild(el('p', 'hint', w)); });
      if (last.r.references.length) { var d = el('details'); d.appendChild(el('summary', null, 'References for the methods named')); last.r.references.forEach(function (x) { d.appendChild(el('p', 'hint', x.text)); }); host.appendChild(d); }
    }
    refresh();
    return { refresh: refresh, current: function () { return last; } };
  }
  var api = { compose: compose, build: build, mount: mount, softwareName: softwareName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmMethodsPanel = api;
})(typeof window !== 'undefined' ? window : globalThis);
