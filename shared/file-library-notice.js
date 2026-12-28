/* Explain unavailable integrity-protected libraries in a local copy. */
(function () {
  'use strict';
  if (location.protocol !== 'file:') return;
  var globals = { jszip: 'JSZip', chart: 'Chart', d3: 'd3', plotly: 'Plotly',
    jspdf: 'jspdf', html2canvas: 'html2canvas', xlsx: 'XLSX', docx: 'docx' };
  function explain() {
    var missing = [];
    document.querySelectorAll('script[integrity][src]').forEach(function (script) {
      var url = new URL(script.getAttribute('src'), document.baseURI);
      if (url.protocol !== 'file:') return;
      var name = url.pathname.split('/').pop().split(/[-.]/)[0];
      if (globals[name] && typeof window[globals[name]] === 'undefined') missing.push(globals[name]);
    });
    if (!missing.length || document.getElementById('local-library-notice')) return;
    var note = document.createElement('aside');
    note.id = 'local-library-notice';
    note.setAttribute('role', 'note');
    note.style.cssText = 'padding:1rem;border:2px solid #b45309;background:#fffbeb;color:#451a03;position:relative;z-index:1000';
    note.textContent = 'Some libraries did not load from this local copy (file://): ' + missing.join(', ') +
      '. Browsers can block integrity-protected scripts on local files. Charts, ZIP import or exports that need these libraries are unavailable. Open the hosted page, or serve this folder over http (for example python -m http.server) and open it from localhost.';
    document.body.prepend(note);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', explain, { once: true });
  else explain();
})();
