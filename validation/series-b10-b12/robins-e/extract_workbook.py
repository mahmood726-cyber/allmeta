"""Enumerate the ROBINS-E Excel implementation (24 March 2024) with LibreOffice: for every domain sheet follow the
workbook's own routing ("Go to question X") and record, for each path of answers, what the workbook shows in the
"Rating or next question" column. usage: python3 extract_workbook.py <workbook.xlsx> <out.json>
The workbook is CC BY-NC-ND 4.0 and is not in this repository; only answer codes and rating names are written out."""
import sys, json, re, time, subprocess, os, uno
from com.sun.star.beans import PropertyValue
src, out = os.path.abspath(sys.argv[1]), sys.argv[2]
p = subprocess.Popen(['soffice', '--headless', '--invisible', '--norestore', '--accept=socket,host=localhost,port=2002;urp;'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
ctx = None
for _ in range(90):
    try:
        local = uno.getComponentContext(); res = local.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver', local)
        ctx = res.resolve('uno:socket,host=localhost,port=2002;urp;StarOffice.ComponentContext'); break
    except Exception: time.sleep(1)
desktop = ctx.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop', ctx)
pv = PropertyValue(); pv.Name = 'Hidden'; pv.Value = True
doc = desktop.loadComponentFromURL('file://' + src, '_blank', 0, (pv,))
doc.enableAutomaticCalculation(False)
sheets = doc.Sheets; dv = sheets.getByName('Data Validation')
COL = {'Domain 1 vA': 5, 'Domain 1 vB': 11, 'Domain 2 vA': 17, 'Domain 2 vB': 23, 'Domain 2 vC': 29, 'Domain 3': 35, 'Domain 4': 48, 'Domain 5': 54, 'Domain 6': 60, 'Domain 7': 66}
SHEET = {k: k for k in COL}
CODE = re.compile(r'^(SY|WY|SN|WN|NA|NI|PY|PN|Y|N)\b')
code = lambda s: (CODE.match(s.strip()).group(1) if CODE.match(s.strip()) else s.strip())
norm = lambda v: '5.10' if str(v) == '5.101' else str(v)
def options(c0):
    d = {}; r = 2
    while dv.getCellByPosition(c0, r).String.strip():
        d.setdefault(norm(dv.getCellByPosition(c0, r).String.strip()), []).append(dv.getCellByPosition(c0 + 1, r).String.strip()); r += 1
    return d
RATING = re.compile(r'(very high risk|high risk|some concerns|low risk)', re.I)
def level(s):
    s = s.lower()
    if 'very high' in s: return 'very high'
    if 'except for concerns' in s: return 'low except confounding'
    for k in ('high', 'some concerns', 'low'):
        if k in s: return 'some' if k == 'some concerns' else k
    return None
res = {}
ONLY = sys.argv[3].split(',') if len(sys.argv) > 3 else list(COL)
for name, c0 in COL.items():
    if name not in ONLY: continue
    sh = sheets.getByName(name); opts = options(c0)
    rows = {}
    for r in range(5, 45):
        v = sh.getCellByPosition(2, r).String.strip()
        if re.fullmatch(r'\d\.\d+', v): rows[norm(v)] = r
    ids = sorted(rows, key=lambda x: rows[x])
    def clear():
        for i in ids: sh.getCellByPosition(6, rows[i]).String = ''
    def kcell(i): return sh.getCellByPosition(10, rows[i]).String.strip()
    out_name = {}
    paths = []
    def walk(item, answers):
        for full in opts[item]:
            a = dict(answers); a[item] = full
            clear()
            for i, f in a.items(): sh.getCellByPosition(6, rows[i]).String = f
            doc.calculate()
            k = kcell(item)
            m = re.search(r'question\s+(\d\.\d+)', k, re.I) or re.search(r'quesiton\s+(\d\.\d+)', k, re.I)
            if m:
                nxt = m.group(1)
                if nxt in rows: walk(nxt, a); continue
            paths.append({'answers': {i: code(f) for i, f in a.items()}, 'last': item, 'shown': k, 'level': level(k)})
    walk(ids[0], {})
    res[name] = {'items': ids, 'paths': paths}
    print(name, len(paths), 'paths', time.strftime('%X'), file=sys.stderr, flush=True)
json.dump(res, open(out, 'w'))
doc.close(True); p.terminate()
