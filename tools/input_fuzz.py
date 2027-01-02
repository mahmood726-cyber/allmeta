"""Input-fuzz driver: persona batteries against pages that read pasted text.
Per page: load example as baseline, apply each mutation, run, classify:
  SAME     numbers identical to baseline (fine for cosmetic mutations)
  REFUSED  page shows an error/notice and no results
  WARNED   results plus a warning/notice text
  SILENT   results differ from baseline and no new notice  <-- the bugs, when mutation is semantic
Usage: python tools/input_fuzz.py [page ...]   (pages default to PAGES)
"""
import re, sys, json, pathlib, io
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
# page: (textarea id, example button id or None, run button id or None)
PAGES = {
 'analyse-my-data': ('data', 'text=See the worked example', 'go'), 'mh-peto': ('src', None, 'btn-run'),
 'forest-plot': ('f-data', None, 'text=Parse pasted text'), 'funnel-plot': ('f-data', None, 'text=Parse pasted text'),
 'dose-response-ma': ('f-data', None, 'btn-run'), 'bayesian-nma': ('src', None, 'btn-run'),
 'dta-sroc': ('f-data', None, 'btn-run'), 'proportion-ma': ('src', None, 'btn-run'),
 'influence': ('src', None, 'btn-run'),
}
def lines(t): return t.replace('\r\n', '\n').split('\n')
def dec_comma(t): return re.sub(r'(\d)\.(\d)', r'\1,\2', t)
def tabs(t): return re.sub(r'[ ]*,[ ]*', '\t', t)
def semi(t): return re.sub(r'[ ]*,[ ]*', ';', t)
def nbsp(t): return t.replace(' ', '\u00a0')
def bom(t): return '\ufeff' + t
def crlf(t): return t.replace('\n', '\r\n')
def smartq(t): return t.replace('-', '\u2212')
def footn(t):
    L = lines(t); L[1] = re.sub(r'(\d)(?=\D|$)', r'\1*', L[1], 1); return '\n'.join(L)
def pct(t):
    L = lines(t); return '\n'.join(L[:1] + [re.sub(r'(\d+(\.\d+)?)', r'\1%', x, 1) for x in L[1:]])
def thou(t): return re.sub(r'\b(\d{4,})\b', lambda m: f'{int(m.group(1)):,}', t)
def dup_head(t): L = lines(t); return '\n'.join([L[0], L[0]] + L[1:])
def blank_mid(t): L = lines(t); L.insert(2, ''); return '\n'.join(L)
def one_row(t): L = lines(t); return '\n'.join(L[:2])
def empty(t): return ''
def head_only(t): return lines(t)[0]
def nan_row(t): L = lines(t); return t + '\n' + re.sub(r'[-\d.]+', 'NaN', L[1])
def inf_row(t): L = lines(t); return t + '\n' + re.sub(r'[-\d.]+', 'Inf', L[1], 2)
def na_row(t): L = lines(t); return t + '\n' + re.sub(r'[-\d.]+', 'NA', L[1], 2)
def formula(t): L = lines(t); return t + '\n' + ','.join(['=1+1'] * len(L[1].split(',')))
def huge(t): L = lines(t); return t + '\n' + re.sub(r'[-\d.]+', '1e300', L[1], 2)
def neg_se(t): L = lines(t); return t + '\n' + re.sub(r'(?<=,)\s*[\d.]+', ' -0.2', L[1], 1)
def zero_se(t): L = lines(t); return t + '\n' + re.sub(r'(?<=,)\s*[\d.]+', ' 0', L[1], 1)
def swap12(t):
    out = []
    for l in lines(t):
        p = l.split(',')
        if len(p) > 2: p[0], p[1] = p[1], p[0]
        out.append(','.join(p))
    return '\n'.join(out)
def dup_row(t): L = lines(t); return t + '\n' + L[1]
def quoted(t): return '\n'.join(','.join(f'"{c.strip()}"' for c in l.split(',')) for l in lines(t))
def trail_space(t): return '\n'.join(l + '   ' for l in lines(t))
def ascii_only(t): return t
# (name, fn, persona, expectation) expectation: same = numbers must not change; flag = must not be SILENT
BATTERY = [
 ('tabs (Excel paste)', tabs, 'a', 'same'), ('nbsp', nbsp, 'a', 'same'), ('footnote mark *', footn, 'a', 'flag'),
 ('unicode minus', smartq, 'a', 'same'), ('trailing spaces', trail_space, 'a', 'same'), ('quoted cells', quoted, 'a', 'same'),
 ('percent signs', pct, 'b', 'flag'), ('swap cols 1<->2', swap12, 'b', 'flag'), ('semicolon sep', semi, 'c', 'same'),
 ('decimal comma + semicolon', lambda t: dec_comma(semi(t)), 'c', 'same'), ('thousands sep', thou, 'c', 'same'),
 ('BOM', bom, 'c', 'same'), ('CRLF', crlf, 'c', 'same'),
 ('empty', empty, 'd', 'flag'), ('header only', head_only, 'd', 'flag'), ('one row', one_row, 'd', 'flag'),
 ('duplicate heading', dup_head, 'd', 'flag'), ('blank line mid', blank_mid, 'd', 'same'), ('NaN row', nan_row, 'd', 'flag'),
 ('Inf row', inf_row, 'd', 'flag'), ('NA row', na_row, 'd', 'flag'), ('formula =1+1 row', formula, 'd', 'flag'),
 ('1e300 row', huge, 'd', 'flag'), ('negative 2nd col', neg_se, 'd', 'flag'), ('zero 2nd col', zero_se, 'd', 'flag'),
 ('duplicate row', dup_row, 'd', 'flag'),
]
NOTICE = re.compile(r'warn|error|invalid|cannot|can.t|refus|skipp|ignor|excluded|check|problem|not (a )?number|missing|must|need|expected|unrecogni|no usable|at least|positive|duplicate|dropped|removed|assum', re.I)
def snapshot(page):
    return page.evaluate("""() => { const c = document.body.cloneNode(true);
      c.querySelectorAll('script,style,textarea,noscript,[data-fuzz-skip]').forEach(e => e.remove());
      return c.textContent.replace(/\\s+/g, ' ').trim(); }""")
def nums(s): return re.findall(r'-?\d+(?:\.\d+)?(?:e-?\d+)?', s)
def run_page(pw, name, cfg, out):
    ta, ex, run = cfg
    b = pw.chromium.launch(channel=__import__('os').environ.get('FUZZ_CH','msedge')); res = []
    def fresh():
        pg = b.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto((ROOT / name / 'index.html').as_uri()); pg.wait_for_timeout(300); return pg, errs
    def feed(pg, text):
        pg.fill('#' + ta, text)
        pg.dispatch_event('#' + ta, 'input'); pg.dispatch_event('#' + ta, 'change')
        if run: pg.click(run if run.startswith('text=') else '#' + run)
        pg.wait_for_timeout(500)
    pg, errs = fresh()
    if ex: pg.click(ex); pg.wait_for_timeout(300)
    base_in = pg.input_value('#' + ta)
    if not base_in.strip():
        out.append({'page': name, 'skip': 'no example text to mutate'}); b.close(); return
    feed(pg, base_in); base = snapshot(pg); base_n = nums(base); pg.close()
    for bname, fn, persona, expect in BATTERY:
        try: text = fn(base_in)
        except Exception as e: continue
        pg, errs = fresh()
        try:
            feed(pg, text); snap = snapshot(pg)
        except Exception as e:
            out.append({'page': name, 'case': bname, 'persona': persona, 'verdict': 'HARNESS', 'detail': str(e)[:120]}); pg.close(); continue
        n = nums(snap); same = n == base_n; note = bool(NOTICE.search(snap)) and not bool(NOTICE.search(base))
        note = note or (NOTICE.search(snap) is not None and len(snap) != len(base) and not same)
        if errs: v = 'JSERROR'
        elif same: v = 'SAME'
        elif not n or len(n) < len(base_n) // 3: v = 'REFUSED'
        elif note: v = 'WARNED'
        else: v = 'SILENT'
        bad = (v == 'SILENT' and expect in ('same', 'flag')) or v == 'JSERROR' or (expect == 'flag' and v == 'SAME' and bname not in ('blank line mid',))
        out.append({'page': name, 'case': bname, 'persona': persona, 'expect': expect, 'verdict': v, 'suspect': bad,
                    'text': text[:300], 'snap': snap[:300], 'errs': errs[:2]}); pg.close()
    b.close()
if __name__ == '__main__':
    sel = sys.argv[1:] or list(PAGES); out = []
    with sync_playwright() as pw:
        for p in sel: run_page(pw, p, PAGES[p], out)
    pathlib.Path(sys.argv[0]).with_name('input_fuzz_results.json').write_text(json.dumps(out, indent=1), encoding='utf-8')
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
    for r in out:
        if r.get('skip'): print(r['page'], 'SKIP', r['skip'])
        elif r['suspect']: print(f"{r['page']:18} {r['persona']} {r['case']:26} {r['verdict']:8} expect={r['expect']}")
    print('total', len(out), 'suspect', sum(1 for r in out if r.get('suspect')))
