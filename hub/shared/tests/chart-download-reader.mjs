// Offline decoder bridge for chart artifacts. Dependencies: Python, Pillow, PyMuPDF.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export async function validateChartDownload(page, svg, download, format) {
  // Read the displayed SVG independently of prepareSvg/serialize and download
  // bytes. The supplied SVG is an artifact to check, never the reference.
  const images = await page.evaluate(async ({ svg, format }) => {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('invalid downloaded SVG');
    const shown = document.getElementById(doc.documentElement.id);
    if (!shown || shown.localName !== 'svg' || !shown.getBoundingClientRect().width) {
      throw new Error('downloaded SVG has no displayed chart');
    }
    const reference = shown.cloneNode(true);
    const properties = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity',
      'fill-opacity', 'stroke-opacity', 'font-family', 'font-size', 'font-weight',
      'font-style', 'text-anchor', 'dominant-baseline', 'color'];
    const originals = [shown, ...shown.querySelectorAll('*')];
    const copies = [reference, ...reference.querySelectorAll('*')];
    originals.forEach((node, i) => {
      const style = getComputedStyle(node);
      for (const property of properties) copies[i].style.setProperty(property, style.getPropertyValue(property));
    });
    // Export contract: 12 SVG units of padding; 2x raster resolution (DPR for
    // PNG/JPG). Geometry, labels and styles above come only from the live DOM.
    const { x, y, width, height } = shown.viewBox.baseVal;
    reference.setAttribute('viewBox', `${x - 12} ${y - 12} ${width + 24} ${height + 24}`);
    reference.removeAttribute('width'); reference.removeAttribute('height');
    reference.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const scale = format === 'pdf' ? 2 : 2 * devicePixelRatio;
    async function render(element) {
      const [, , width, height] = element.getAttribute('viewBox').split(/[\s,]+/).map(Number);
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width * scale); canvas.height = Math.ceil(height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      const img = new Image();
      const text = new XMLSerializer().serializeToString(element);
      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(text)));
      await img.decode();
      ctx.drawImage(img, 0, 0, width * scale, height * scale);
      return canvas.toDataURL('image/png').split(',')[1];
    }
    return { reference: await render(reference), svg: await render(doc.documentElement) };
  }, { svg, format });
  const result = spawnSync(process.env.PYTHON || 'python', [
    fileURLToPath(new URL('./chart-download-reader.py', import.meta.url)),
  ], {
    input: JSON.stringify({ format, ...images, data: download.buf.toString('base64') }),
    encoding: 'utf8', timeout: 30_000, maxBuffer: 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`chart download ${download.name}: ${result.error || result.stderr || result.stdout}`);
  }
}
