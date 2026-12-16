// Offline decoder bridge for chart artifacts. Dependencies: Python, Pillow, PyMuPDF.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export async function validateChartDownload(page, svg, download, format) {
  // The SVG's labels and marks are checked by the caller. Render that reference
  // independently of chart-export-auto.js, with a white background for all formats.
  const reference = await page.evaluate(async ({ svg, format }) => {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('invalid reference SVG');
    const [, , width, height] = doc.documentElement.getAttribute('viewBox').split(/[\s,]+/).map(Number);
    const scale = format === 'pdf' ? 2 : 2 * devicePixelRatio;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale); canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    await img.decode();
    ctx.drawImage(img, 0, 0, width * scale, height * scale);
    return canvas.toDataURL('image/png').split(',')[1];
  }, { svg, format });
  const result = spawnSync(process.env.PYTHON || 'python', [
    fileURLToPath(new URL('./chart-download-reader.py', import.meta.url)),
  ], {
    input: JSON.stringify({ format, reference, data: download.buf.toString('base64') }),
    encoding: 'utf8', timeout: 30_000, maxBuffer: 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`chart download ${download.name}: ${result.error || result.stderr || result.stdout}`);
  }
}
