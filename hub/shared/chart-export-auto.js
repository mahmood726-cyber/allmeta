/* hub/shared/chart-export-auto.js — zero-config chart export.
 *
 * Include this ONE script in an app and every chart (SVG or <canvas>) gets a
 * compact "⬇ SVG · PNG · TIFF · EPS · PDF · JPG" download bar automatically,
 * with a size choice: screen (default) or journal column width (85 mm / 170 mm, 300 dpi). Re-scans on DOM
 * mutation so dynamically-rendered plots are covered too.
 *
 * Formats:
 *   - SVG : true vector (SVG sources only; computed styles inlined, viewBox padded)
 *   - PNG / JPG / TIFF : 300 dpi raster on white at the chosen printed width,
 *           with the dpi written into the file (pHYs / JFIF / TIFF tags)
 *   - EPS : the same raster wrapped as Encapsulated PostScript (Flate+ASCII85)
 *   - PDF : page sized to the chosen printed width (300 dpi raster) (jsPDF is lazy-loaded from hub/shared/vendor/
 *           jspdf.min.js, resolved relative to this script, on the first PDF click)
 *
 * Skips: Plotly plots (they ship their own modebar download), inline icons
 * (anything < 200×120), elements marked data-alm-noexport, and anything already
 * wired. Opt a specific chart's filename via data-alm-export="my-name".
 *
 * Self-contained (no dependency on chart-download.js).
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined" || window.__almChartExportAuto) return;           // singleton
  window.__almChartExportAuto = true;
  // Page scripts are also run in small stand-in documents by the Node tests. The bar needs a real browser.
  if (typeof location === 'undefined' || typeof MutationObserver === 'undefined' ||
      typeof document.getElementsByTagName !== 'function') return;

  // Resolve this script's own URL so we can lazy-load the vendored jsPDF
  // (hub/shared/vendor/jspdf.min.js) relative to it — no per-app <script> tag.
  var SELF_NO_SCAN = !!(document.currentScript && document.currentScript.hasAttribute && document.currentScript.hasAttribute('data-no-scan'));
  var SELF_SRC = (document.currentScript && document.currentScript.src) || (function () {
    try {
      var ss = document.getElementsByTagName('script');
      for (var i = ss.length - 1; i >= 0; i--) if (/chart-export-auto\.js(\?|$)/.test(ss[i].src)) return ss[i].src;
    } catch (e) { /* stub DOM */ }
    return '';
  })();
  var _pdfState = 0; // 0 = not requested, 1 = loading, 2 = ready, -1 = failed
  var _pdfCbs = [];
  function loadJsPdf(cb) {
    if ((window.jspdf && window.jspdf.jsPDF) || window.jsPDF) { _pdfState = 2; return cb(true); }
    _pdfCbs.push(cb);
    if (_pdfState === 1) return;
    _pdfState = 1;
    var url = SELF_SRC ? SELF_SRC.replace(/chart-export-auto\.js(\?.*)?$/, 'vendor/jspdf.min.js') : '';
    if (!url) { _pdfState = -1; _pdfCbs.splice(0).forEach(function (f) { f(false); }); return; }
    var s = document.createElement('script');
    s.src = url;
    s.onload = function () { _pdfState = 2; _pdfCbs.splice(0).forEach(function (f) { f(true); }); };
    s.onerror = function () { _pdfState = -1; console.warn('[alm.chartExport] could not load jsPDF from ' + url); _pdfCbs.splice(0).forEach(function (f) { f(false); }); };
    document.head.appendChild(s);
  }

  var PAD = 12, MIN_W = 200, MIN_H = 120;
  var SVG_PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity',
    'fill-opacity', 'stroke-opacity', 'font-family', 'font-size', 'font-weight',
    'font-style', 'text-anchor', 'dominant-baseline', 'color'];

  var styleInjected = false;
  function ensureStyle() {
    if (styleInjected) return; styleInjected = true;
    var s = document.createElement('style');
    s.textContent =
      '.alm-xbar{display:block;text-align:right;margin:2px 0 5px;' +
      'font:600 11px/18px system-ui,-apple-system,"Segoe UI",sans-serif}' +
      '.alm-xbar__lbl{color:var(--muted,#5c6470);font-weight:600;letter-spacing:.03em;margin-right:.2rem}' +
      '.alm-xbar button{padding:3px .5rem;margin-left:.3rem;border:1px solid var(--border,#cbd5e1);' +
      'border-radius:5px;background:var(--panel,#fff);color:var(--ink,#15181d);cursor:pointer;' +
      'font:inherit;display:inline-block}.alm-xbar button:hover{filter:brightness(.95)}' +
      '@media (prefers-color-scheme:dark){.alm-xbar button{background:var(--panel,#23272c);color:var(--ink,#e7e4dc);border-color:var(--border,#3a4048)}}' +
      '.alm-xbar--below{box-sizing:border-box;height:30px;margin:0;padding:4px 0 0;white-space:nowrap}' +
      '@media (max-width:700px){.alm-xbar--below{height:auto;white-space:normal}}' +
      '@media print{.alm-xbar{display:none}}';
    document.head.appendChild(s);
  }

  function inlineStyles(srcRoot, dstRoot) {
    var src = srcRoot.querySelectorAll('*'), dst = dstRoot.querySelectorAll('*');
    for (var i = 0; i < src.length; i++) {
      var cs = window.getComputedStyle(src[i]), decl = [];
      for (var j = 0; j < SVG_PROPS.length; j++) {
        var v = cs.getPropertyValue(SVG_PROPS[j]);
        if (v && v !== 'auto' && v !== 'normal') decl.push(SVG_PROPS[j] + ':' + v);
      }
      if (decl.length) {
        var ex = dst[i].getAttribute('style') || '';
        dst[i].setAttribute('style', ex + (ex ? ';' : '') + decl.join(';'));
      }
    }
  }

  // The file has a white background, so read the colours of the page's light theme, also when
  // the reader's screen is dark: pale dark-theme text is hard to read on white paper.
  function withLightTheme(fn) {
    var undo = [];
    [document.documentElement, document.body].forEach(function (el) {
      var t = el && el.getAttribute('data-theme');
      if (t && /dark/i.test(t)) { el.setAttribute('data-theme', 'light'); undo.push(function () { el.setAttribute('data-theme', t); }); }
    });
    function walk(rules) {
      for (var i = 0; rules && i < rules.length; i++) {
        var m = rules[i].media;
        if (m && /prefers-color-scheme:\s*dark/i.test(m.mediaText)) (function (m, old) {
          m.mediaText = 'not all'; undo.push(function () { m.mediaText = old; });
        })(m, m.mediaText);
        else if (rules[i].cssRules) walk(rules[i].cssRules);
      }
    }
    for (var i = 0; i < document.styleSheets.length; i++) {
      try { walk(document.styleSheets[i].cssRules); } catch (e) { /* a sheet from another site cannot be read */ }
    }
    try { fn(); } finally { undo.forEach(function (f) { f(); }); }
  }

  function prepareSvg(src) {
    var clone = src.cloneNode(true);
    withLightTheme(function () { inlineStyles(src, clone); });
    var vb = src.getAttribute('viewBox'), x, y, w, h;
    if (vb) { var p = vb.split(/[\s,]+/).map(Number); x = p[0]; y = p[1]; w = p[2]; h = p[3]; }
    else { var r = src.getBoundingClientRect(); x = 0; y = 0; w = r.width; h = r.height; }
    clone.setAttribute('viewBox', (x - PAD) + ' ' + (y - PAD) + ' ' + (w + 2 * PAD) + ' ' + (h + 2 * PAD));
    clone.removeAttribute('width'); clone.removeAttribute('height');
    if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return { svg: clone, w: w + 2 * PAD, h: h + 2 * PAD };
  }

  function serialize(svg) { return new XMLSerializer().serializeToString(svg); }

  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
  }

  // ---- journal-grade raster pipeline -------------------------------------
  var DPI = 300;

  function loadSvgImage(prep) {
    // A data: URL (not a blob: URL) so that pages whose security policy allows only data: images still export.
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('SVG could not be rasterized')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialize(prep.svg));
    });
  }

  // "Screen size" (default, the original behaviour): 2x device-pixel raster at the
  // chart's on-screen size; PDF page is the chart size in points.
  function makeScreenCanvas(src, fmt) {
    var p = src.prep, srcW = p ? p.w : src.canvas.width, srcH = p ? p.h : src.canvas.height;
    var scale = fmt === 'pdf' ? 2 : (window.devicePixelRatio || 1) * 2;
    if (!p) scale = 1;
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(srcW * scale)); c.height = Math.max(1, Math.ceil(srcH * scale));
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
    if (p) return loadSvgImage(p).then(function (img) { ctx.drawImage(img, 0, 0, srcW * scale, srcH * scale); return { c: c, w: srcW, h: srcH }; });
    ctx.drawImage(src.canvas, 0, 0);
    return Promise.resolve({ c: c, w: srcW, h: srcH });
  }

  // Draw the source onto a white canvas whose pixel width = widthMm / 25.4 * dpi.
  function makeCanvas(src, widthMm) {
    var srcW, srcH;
    var p = src.prep;
    if (p) { srcW = p.w; srcH = p.h; } else { srcW = src.canvas.width; srcH = src.canvas.height; }
    var W = Math.max(1, Math.round(widthMm / 25.4 * DPI));
    var H = Math.max(1, Math.round(W * srcH / srcW));
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d', { alpha: false });
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    if (p) return loadSvgImage(p).then(function (img) { ctx.drawImage(img, 0, 0, W, H); return c; });
    ctx.drawImage(src.canvas, 0, 0, W, H);
    return Promise.resolve(c);
  }

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (var b = 0; b < 8; b++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function pngWithDpi(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf), view = new DataView(buf);
      var chunk = new Uint8Array(21), cv = new DataView(chunk.buffer);
      cv.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4);
      cv.setUint32(8, Math.round(DPI / 0.0254)); cv.setUint32(12, Math.round(DPI / 0.0254));
      chunk[16] = 1; cv.setUint32(17, crc32(chunk.subarray(4, 17)));
      var parts = [bytes.subarray(0, 8)], done = false;
      for (var pos = 8; pos < bytes.length;) {
        var end = pos + view.getUint32(pos) + 12;
        var type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
        if (type === 'IDAT' && !done) { parts.push(chunk); done = true; }
        if (type !== 'pHYs') parts.push(bytes.subarray(pos, end));
        pos = end;
      }
      return new Blob(parts, { type: 'image/png' });
    });
  }

  function jpegWithDpi(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf);
      // JFIF APP0: FFD8 FFE0 len(2) 'JFIF\0' ver(2) units(1) Xd(2) Yd(2)
      if (b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a && b[7] === 0x46) {
        b[13] = 1; b[14] = DPI >> 8; b[15] = DPI & 255; b[16] = DPI >> 8; b[17] = DPI & 255;
      }
      return new Blob([b], { type: 'image/jpeg' });
    });
  }

  // TIFF: uncompressed-safe LZW (MSB-first, early change), RGB, dpi tags.
  function lzw(bytes) {
    var out = [], buffer = 0, count = 0, bits = 9, next = 258, dict = new Map();
    function emit(code) {
      buffer = (buffer << bits) | code; count += bits;
      while (count >= 8) { count -= 8; out.push((buffer >>> count) & 255); }
      buffer &= (1 << count) - 1;
    }
    emit(256);
    if (bytes.length) {
      var prefix = bytes[0];
      for (var i = 1; i < bytes.length; i++) {
        var byte = bytes[i], key = prefix * 256 + byte;
        if (dict.has(key)) { prefix = dict.get(key); continue; }
        emit(prefix);
        dict.set(key, next++);
        if (next === (1 << bits) && bits < 12) bits++;
        if (next === 4096) { emit(256); dict = new Map(); next = 258; bits = 9; }
        prefix = byte;
      }
      emit(prefix);
      if (next === (1 << bits) - 1 && bits < 12) bits++;
    }
    emit(257);
    if (count) out.push((buffer << (8 - count)) & 255);
    return new Uint8Array(out);
  }

  function rgbOf(canvas) {
    var rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    var rgb = new Uint8Array(canvas.width * canvas.height * 3);
    for (var i = 0, j = 0; i < rgba.length; i += 4) { rgb[j++] = rgba[i]; rgb[j++] = rgba[i + 1]; rgb[j++] = rgba[i + 2]; }
    return rgb;
  }

  function tiffBlob(canvas) {
    var width = canvas.width, height = canvas.height, comp = lzw(rgbOf(canvas));
    var entries = 15, extra = 8 + 2 + entries * 12 + 4;
    var bitsOff = extra, xRes = extra + 6, yRes = extra + 14, soft = extra + 22, strip = extra + 30;
    var bytes = new Uint8Array(strip + comp.length), view = new DataView(bytes.buffer), pos = 10;
    bytes.set([73, 73, 42, 0]); view.setUint32(4, 8, true); view.setUint16(8, entries, true);
    function tag(id, type, n, value) {
      view.setUint16(pos, id, true); view.setUint16(pos + 2, type, true); view.setUint32(pos + 4, n, true);
      if (type === 3 && n === 1) view.setUint16(pos + 8, value, true); else view.setUint32(pos + 8, value, true);
      pos += 12;
    }
    tag(256, 4, 1, width); tag(257, 4, 1, height); tag(258, 3, 3, bitsOff);
    tag(259, 3, 1, 5); tag(262, 3, 1, 2); tag(273, 4, 1, strip);
    tag(277, 3, 1, 3); tag(278, 4, 1, height); tag(279, 4, 1, comp.length);
    tag(282, 5, 1, xRes); tag(283, 5, 1, yRes); tag(284, 3, 1, 1);
    tag(296, 3, 1, 2); tag(305, 2, 8, soft); tag(317, 3, 1, 1);
    [0, 2, 4].forEach(function (o) { view.setUint16(bitsOff + o, 8, true); });
    [xRes, yRes].forEach(function (o) { view.setUint32(o, DPI, true); view.setUint32(o + 4, 1, true); });
    bytes.set([97, 108, 109, 101, 116, 97, 0, 0], soft); // "alm eta"
    bytes.set(comp, strip);
    return new Blob([bytes], { type: 'image/tiff' });
  }

  function ascii85(bytes) {
    var out = [], i, n, v, c;
    for (i = 0; i + 4 <= bytes.length; i += 4) {
      v = ((bytes[i] << 24) >>> 0) + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3];
      if (v === 0) { out.push('z'); continue; }
      c = [0, 0, 0, 0, 0];
      for (n = 4; n >= 0; n--) { c[n] = v % 85; v = Math.floor(v / 85); }
      out.push(String.fromCharCode(c[0] + 33, c[1] + 33, c[2] + 33, c[3] + 33, c[4] + 33));
    }
    var rem = bytes.length - i;
    if (rem) {
      v = 0;
      for (n = 0; n < 4; n++) v = v * 256 + (n < rem ? bytes[i + n] : 0);
      c = [0, 0, 0, 0, 0];
      for (n = 4; n >= 0; n--) { c[n] = v % 85; v = Math.floor(v / 85); }
      out.push(String.fromCharCode(c[0] + 33, c[1] + 33, c[2] + 33, c[3] + 33, c[4] + 33).slice(0, rem + 1));
    }
    var s = out.join(''), lines = [];
    for (var k = 0; k < s.length; k += 76) {
      var line = s.slice(k, k + 76);
      // A line that starts with % looks like a comment to programs that scan the file (%%...). Spaces are ignored by the decoder.
      lines.push(line.charAt(0) === '%' ? ' ' + line : line);
    }
    return lines.join('\n') + '~>';
  }

  function deflate(bytes) {
    if (typeof CompressionStream !== 'function') return Promise.resolve(null);
    var cs = new CompressionStream('deflate'); // zlib wrapper = PostScript FlateDecode
    var w = cs.writable.getWriter(); w.write(bytes); w.close();
    return new Response(cs.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  function epsBlob(canvas, widthMm) {
    var W = canvas.width, H = canvas.height;
    var wPt = Math.round(widthMm / 25.4 * 72 * 100) / 100, hPt = Math.round(wPt * H / W * 100) / 100;
    var rgb = rgbOf(canvas);
    return deflate(rgb).then(function (z) {
      var filt = z ? '/ASCII85Decode filter /FlateDecode filter' : '/ASCII85Decode filter';
      var body = ascii85(z || rgb);
      var head = '%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 ' + Math.ceil(wPt) + ' ' + Math.ceil(hPt) +
        '\n%%HiResBoundingBox: 0 0 ' + wPt + ' ' + hPt + '\n%%Creator: allmeta\n%%LanguageLevel: 3\n%%EndComments\n' +
        'gsave\n' + wPt + ' ' + hPt + ' scale\n/DeviceRGB setcolorspace\n' +
        '<< /ImageType 1 /Width ' + W + ' /Height ' + H + ' /BitsPerComponent 8\n' +
        '/Decode [0 1 0 1 0 1] /ImageMatrix [' + W + ' 0 0 -' + H + ' 0 ' + H + ']\n' +
        '/DataSource currentfile ' + filt + ' >> image\n';
      return new Blob([head, body, '\ngrestore\nshowpage\n%%EOF\n'], { type: 'application/postscript' });
    });
  }

  function pdfBlob(canvas, widthMm) {
    return new Promise(function (resolve, reject) {
      loadJsPdf(function (ok) {
        if (!ok) return reject(new Error('jsPDF not available'));
        var JsPDF = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
        var hMm = widthMm * canvas.height / canvas.width;
        var pdf = new JsPDF({ orientation: widthMm > hMm ? 'l' : 'p', unit: 'mm', format: [widthMm, hMm] });
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, widthMm, hMm);
        resolve(pdf.output('blob'));
      });
    });
  }

  function pdfScreenBlob(canvas, w, h) {
    return new Promise(function (resolve, reject) {
      loadJsPdf(function (ok) {
        if (!ok) return reject(new Error('jsPDF not available'));
        var JsPDF = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
        var pdf = new JsPDF({ orientation: w > h ? 'l' : 'p', unit: 'pt', format: [w, h] });
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, w, h);
        resolve(pdf.output('blob'));
      });
    });
  }

  function canvasBlob(canvas, mime) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error('Image encoding failed')); }, mime, 0.95);
    });
  }

  // fmt: png | jpg | tiff | eps | pdf. src = {prep} or {canvas}.
  // mode: 'screen' (legacy, default for png/jpg/pdf) or a printed width in mm
  // ('170' / '85', 300 dpi). TIFF and EPS are print formats, so 'screen' means 170 mm.
  function rasterExport(src, fmt, mode) {
    var mm = mode === 'screen' ? 170 : Number(mode) || 170;
    if (mode === 'screen' && (fmt === 'png' || fmt === 'jpg' || fmt === 'pdf')) {
      return makeScreenCanvas(src, fmt).then(function (r) {
        if (fmt === 'png') return canvasBlob(r.c, 'image/png');
        if (fmt === 'jpg') return canvasBlob(r.c, 'image/jpeg');
        return pdfScreenBlob(r.c, r.w, r.h);
      });
    }
    return makeCanvas(src, mm).then(function (c) {
      if (fmt === 'png') return canvasBlob(c, 'image/png').then(pngWithDpi);
      if (fmt === 'jpg') return canvasBlob(c, 'image/jpeg').then(jpegWithDpi);
      if (fmt === 'tiff') return tiffBlob(c);
      if (fmt === 'eps') return epsBlob(c, mm);
      if (fmt === 'pdf') return pdfBlob(c, mm);
      throw new Error('Unknown format ' + fmt);
    });
  }

  var hasPdf = function () { return !!((window.jspdf && window.jspdf.jsPDF) || window.jsPDF); };

  function makeBar(basename, isSvg, getSvgEl, getCanvasEl) {
    var bar = document.createElement('div');
    bar.className = 'alm-xbar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Download chart');
    var fmts = isSvg ? ['SVG', 'PNG', 'TIFF', 'EPS', 'PDF', 'JPG'] : ['PNG', 'TIFF', 'EPS', 'PDF', 'JPG'];
    // A page with this script pasted inline (one self-contained file) has no jsPDF beside it, so do not offer a PDF there.
    if (!SELF_SRC && !hasPdf()) fmts = fmts.filter(function (f) { return f !== 'PDF'; });
    var html = '<span class="alm-xbar__lbl" aria-hidden="true">⬇</span>' +
      '<select class="alm-xbar__w" aria-label="Size: screen, or journal print width at 300 dpi (TIFF and EPS always print at 300 dpi)">' +
      '<option value="screen">Screen size</option><option value="170">170 mm, 300 dpi</option><option value="85">85 mm, 300 dpi</option></select>';
    for (var i = 0; i < fmts.length; i++) {
      html += '<button type="button" data-xfmt="' + fmts[i].toLowerCase() +
        '" aria-label="Download chart as ' + fmts[i] + '">' + fmts[i] + '</button>';
    }
    bar.innerHTML = html;
    var sel = bar.querySelector('select');
    sel.style.cssText = 'width:auto;min-width:0;max-width:none;display:inline-block;font:inherit;height:26px;box-sizing:border-box;padding:0 .3rem;margin-left:.2rem;border:1px solid var(--border,#cbd5e1);border-radius:5px;background:var(--panel,#fff);color:var(--ink,#15181d)';
    var note = document.createElement('span'); note.setAttribute('aria-live', 'polite'); note.style.cssText = 'margin-left:.4rem;font-weight:400';
    bar.appendChild(note);

    bar.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-xfmt]'); if (!btn) return;
      var fmt = btn.getAttribute('data-xfmt'), mm = sel.value, src;
      if (isSvg) {
        var el = getSvgEl(); if (!el) return;
        var prep = prepareSvg(el);
        if (fmt === 'svg') { download(new Blob([serialize(prep.svg)], { type: 'image/svg+xml' }), basename + '.svg'); return; }
        src = { prep: prep };
      } else {
        var cv2 = getCanvasEl(); if (!cv2) return;
        src = { canvas: cv2 };
      }
      note.textContent = 'Preparing ' + fmt.toUpperCase() + '…';
      rasterExport(src, fmt, mm).then(function (blob) {
        download(blob, basename + '.' + (fmt === 'tiff' ? 'tif' : fmt));
        note.textContent = '';
      }).catch(function (err) { note.textContent = 'Export failed: ' + err.message; });
    });
    return bar;
  }

  function appName() {
    var segs = (typeof location !== 'undefined' && location.pathname ? location.pathname : '').split('/').filter(Boolean);
    var i = segs.length - 1;
    if (/\.html?$/i.test(segs[i] || '')) i--;          // drop index.html
    return (segs[i] || 'chart').replace(/[^a-z0-9_-]/gi, '') || 'chart';
  }

  function eligible(el) {
    if (el.__almExported) return false;
    if (el.hasAttribute('data-alm-noexport')) return false;
    if (el.closest('.js-plotly-plot, .alm-xbar, .alm-dl, button, a')) return false;
    var r = el.getBoundingClientRect();
    var w = r.width || parseFloat(el.getAttribute('width')) || 0;
    var h = r.height || parseFloat(el.getAttribute('height')) || 0;
    if (el.tagName.toLowerCase() === 'svg' && !w) {
      var vb = el.getAttribute('viewBox');
      if (vb) { var p = vb.split(/[\s,]+/).map(Number); w = p[2]; h = p[3]; }
    }
    // On a phone a wide plot is drawn less than MIN_H high; go by the size it was drawn for.
    if (h && h < MIN_H && el.viewBox && el.viewBox.baseVal) h = Math.max(h, el.viewBox.baseVal.height || 0);
    return w >= MIN_W && h >= MIN_H;
  }

  function basenameFor(el, n) {
    var attr = el.getAttribute('data-alm-export');
    if (attr) return attr;
    var id = el.id ? '-' + el.id.replace(/[^a-z0-9_-]/gi, '') : (n ? '-' + n : '');
    return appName() + id;
  }

  function wire(el, idx) {
    if (!eligible(el)) return;
    el.__almExported = true;
    var isSvg = el.tagName.toLowerCase() === 'svg';
    var base = basenameFor(el, idx);
    var bar = makeBar(base, isSvg,
      function () { return el.isConnected ? el : null; },
      function () { return el.isConnected ? el : null; });
    // Insert the bar as a sibling immediately before the chart — does NOT re-parent
    // the chart, so grid/flex/positioned layouts are preserved.
    // Inside a host marked data-alm-bar-after the bar goes BELOW the chart in a box of exactly 30 px, so the chart
    // itself does not move at all (pages with frozen pixel references) and what follows moves by a whole 30 px.
    // On narrow screens the box grows instead, so that no button is cut off.
    // The bar goes after the HOST element, not inside it, because some pages read the host's innerHTML
    // as the chart (multivariate-ma downloads it as SVG/PNG). One bar per host; a redraw replaces it.
    var host = el.closest && el.closest('[data-alm-bar-after]');
    if (host && host.parentNode) {
      if (host.__almBar && host.__almBar.parentNode) host.__almBar.parentNode.removeChild(host.__almBar);
      bar.className += ' alm-xbar--below';
      host.parentNode.insertBefore(bar, host.nextSibling);
      host.__almBar = bar;
      return;
    }
    if (el.parentNode) el.parentNode.insertBefore(bar, el);
  }

  var scanScheduled = false;
  function scan() {
    scanScheduled = false;
    if (!document.querySelectorAll || !document.head) return;
    ensureStyle();
    // A host whose chart has gone (cleared or being redrawn) must not keep a bar for it.
    document.querySelectorAll('[data-alm-bar-after]').forEach(function (h) {
      if (h.__almBar && !h.querySelector('svg, canvas')) { if (h.__almBar.parentNode) h.__almBar.parentNode.removeChild(h.__almBar); h.__almBar = null; }
    });
    var els = document.querySelectorAll('svg:not([data-alm-exported-done]), canvas:not([data-alm-exported-done])');
    var n = 0;
    els.forEach(function (el) {
      if (el.__almExported) return;
      try { wire(el, n++); } catch (e) { /* export bar is optional; never break the page */ }
    });
  }
  function scheduleScan() {
    if (scanScheduled) return; scanScheduled = true;
    (window.requestAnimationFrame || window.setTimeout)(scan, 0);
  }

  function start() {
    // Other shared exporters (chart-download.js, plot-export.js) load this file only for its
    // TIFF/EPS encoders; they set this flag so no extra bars appear on their pages.
    if (window.__almChartExportNoScan || SELF_NO_SCAN) return;
    try {
      scan();
      if (typeof MutationObserver === 'function' && document.body) {
        var obs = new MutationObserver(function () { scheduleScan(); });
        obs.observe(document.body, { childList: true, subtree: true });
      }
      // also rescan shortly after load for async-rendered charts
      setTimeout(function () { try { scan(); } catch (e) { /* optional */ } }, 600);
      setTimeout(function () { try { scan(); } catch (e) { /* optional */ } }, 1800);
    } catch (e) { /* the export bar is optional; never break the host page (or a headless test DOM) */ }
  }

  if (document.readyState === 'loading' && document.addEventListener) document.addEventListener('DOMContentLoaded', start);
  else start();

  window.alm = window.alm || {};
  window.alm.chartExportAuto = {
    scan: scan, _export: rasterExport, _lzw: lzw,
    // For the older download panels: export one live <svg> in any format ('screen' = 170 mm for TIFF/EPS).
    exportSvg: function (svgEl, fmt, mode) {
      if (fmt === 'svg') return Promise.resolve(new Blob([serialize(prepareSvg(svgEl).svg)], { type: 'image/svg+xml' }));
      return rasterExport({ prep: prepareSvg(svgEl) }, fmt, mode || 'screen');
    },
    // Same, for SVG markup (pages that build the chart as a string, e.g. forest-plot).
    exportSvgText: function (text, fmt, mode) {
      var doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      if (doc.querySelector('parsererror')) return Promise.reject(new Error('Invalid SVG'));
      return window.alm.chartExportAuto.exportSvg(document.importNode(doc.documentElement, true), fmt, mode);
    },
    eps: epsBlob, download: download
  };
})();
