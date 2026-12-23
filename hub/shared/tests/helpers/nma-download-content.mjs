// Download read-back shared by the browser workflow and its corruption regression tests.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

export function assertDocxContent(buf, expectedRows) {
  // Python's standard library checks ZIP integrity and parses XML, rather than trusting a PK prefix.
  const script = `import io, json, sys, zipfile, xml.etree.ElementTree as ET
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    assert z.testzip() is None, 'DOCX ZIP CRC failure'
    types = ET.fromstring(z.read('[Content_Types].xml'))
    assert any(e.get('PartName') == '/word/document.xml' and e.get('ContentType') == 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml' for e in types)
    rels = ET.fromstring(z.read('_rels/.rels'))
    assert any(e.get('Type', '').endswith('/officeDocument') and e.get('Target', '').lstrip('/') == 'word/document.xml' for e in rels)
    doc = ET.fromstring(z.read('word/document.xml'))
    ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
    assert doc.tag == '{' + ns['w'] + '}document'
    for name in z.namelist():
        if name.endswith(('.xml', '.rels')): ET.fromstring(z.read(name))
    rows = [[''.join(c.itertext()) for c in r.findall('w:tc', ns)] for r in doc.findall('.//w:tbl/w:tr', ns)]
    print(json.dumps({'text': ''.join(doc.itertext()), 'rows': rows}))
`;
  let report;
  try {
    report = JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-c', script], { input: buf, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }));
  } catch (error) {
    throw new Error('Invalid DOCX archive/XML: ' + String(error.stderr || error.message));
  }
  assert.match(report.text, /NMA Dose-Response Analysis Results/);
  assert.deepEqual(report.rows, [
    ['Treatment', 'Model', 'Emax / slope', 'ED50', 'AICc', 'SUCRA', 'P(best)'],
    ...expectedRows
  ], 'DOCX report table must match the current analysis');
}

export async function assertPngContent(page, buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG signature');
  const decoded = await page.evaluate(async base64 => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + base64;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) ink++;
    return { width: canvas.width, height: canvas.height, ink };
  }, buf.toString('base64'));
  assert.ok(decoded.width > 0 && decoded.height > 0 && decoded.ink > 500, 'PNG must decode to a nonempty chart');
}

export function assertPrismaContent(buf) {
  const lines = buf.toString('utf8').trim().split(/\r?\n/);
  assert.equal(lines[0], '# PRISMA-NMA Checklist');
  assert.equal(lines[2], '| Section | Item | Reported | Page |');
  assert.equal(lines[3], '|---------|------|----------|------|');
  const rows = lines.slice(4).map(line => line.split('|').slice(1, -1).map(s => s.trim()));
  assert.equal(rows.length, 30, 'complete checklist template');
  for (const row of rows) {
    assert.equal(row.length, 4);
    assert.match(row[0], /^(Title|Abstract|Introduction|Methods|Results|Discussion|Funding)$/);
    assert.ok(row[1].length > 20);
    assert.match(row[2], /^[\u2713\u2717]$/u);
  }
  assert.equal(new Set(rows.map(row => row[1])).size, 30);
  assert.deepEqual(rows[12].slice(0, 3), ['Methods', 'State the principal summary measures (e.g., risk ratio, mean difference)', '\u2713']);
  assert.deepEqual(rows[22].slice(0, 3), ['Results', 'Present results of each meta-analysis done including confidence/credible intervals and measures of consistency', '\u2713']);
  assert.equal(rows[29][1], 'Describe sources of funding for the systematic review');
}
