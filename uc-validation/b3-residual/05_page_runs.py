# Runs the allmeta page engines headlessly (Chromium via playwright, served from the repo root) and dumps raw JSON
# for the comparison scripts.  Usage: python 05_page_runs.py [target ...]   targets: registry pcurve lfk petpeese_loo limit_loo
import csv, json, sys
from pw_common import *
def rows(name): return list(csv.DictReader(open(name)))
def poll(pg, expr, tries=80, wait=1000):
    for _ in range(tries):
        pg.wait_for_timeout(wait)
        j = pg.evaluate("()=>{try{const v=(" + expr + ");return v==null?null:JSON.stringify(v)}catch(e){return null}}")
        if j and j != 'null': return json.loads(j)
    return None
def dump(name, obj): json.dump(obj, open('page_raw/' + name + '.json', 'w'), indent=1)
hack = rows('hackshaw1998.csv'); bcg = rows('bcg_logrr.csv')

def registry(P):
    out = {}
    for c in ('reg_case1', 'reg_case2', 'reg_case3'):
        fmt = lambda rs: "\n".join(f"{r['label']}, {r['est']}, {r['se']}" for r in rs)
        pg = P.open('registry-pubbias/index.html')
        set_field(pg, '#f-pub', fmt(rows(c + '_pub.csv'))); set_field(pg, '#f-ghost', fmt(rows(c + '_ghost.csv')))
        pg.click('#btn-run'); out[c] = poll(pg, 'window.__lastRPB')
    dump('registry', out)

def pcurve(P):
    sets = {'b3_seven': [0.04095091686237994, 0.011224069632053121, 0.02579018158403995, 0.005427927041133944, 0.02862716270539498, 0.021012049010361886, 0.011146955309697577],
            'page_default12': [0.001, 0.003, 0.002, 0.008, 0.012, 0.004, 0.006, 0.001, 0.017, 0.005, 0.009, 0.002],
            'boundaries': [0.01, 0.02, 0.03, 0.04, 0.0499, 0.0001, 0.015, 0.035]}
    json.dump(sets, open('pcurve_sets.json', 'w'))
    out = {}
    for n, ps in sets.items():
        pg = P.open('p-curve/index.html'); pg.select_option('#test', 'z'); set_field(pg, '#src', "\n".join(repr(p) for p in ps))
        pg.click('#btn-run'); out[n] = poll(pg, 'window._almLastPcurve()')
    dump('pcurve', out)

def lfk(P):
    out = {}
    for n, rs in (('hackshaw', hack), ('bcg_logrr', bcg), ('hackshaw_first12', hack[:12])):
        pg = P.open('funnel-plot/index.html')
        set_field(pg, '#f-data', "\n".join(f"{r['study']}, {r['yi']}, {r['sei']}" for r in rs))
        pg.click('#btn-run') if pg.query_selector('#btn-run') else None
        out[n] = {'lfk': poll(pg, 'window._almLastLFK()'), 'egger': poll(pg, 'window._almLastEgg()', tries=3)}
    dump('lfk', out)

def petpeese_loo(P):
    pg = P.open('pet-peese/index.html'); out = {}
    for drop in [None] + list(range(len(hack))):
        keep = [r for i, r in enumerate(hack) if i != drop]
        set_field(pg, '#src', "\n".join(f"{r['yi']}, {r['sei']}, {r['study']}" for r in keep))
        pg.evaluate("()=>{window._almLastPET=window._almLastPET;}")
        pg.click('#btn-run'); pg.wait_for_timeout(500)
        out['full' if drop is None else str(drop + 1)] = {'pet': poll(pg, 'window._almLastPET()', 20, 500), 'peese': poll(pg, 'window._almLastPEESE()', 20, 500), 'fe': poll(pg, 'window._almLastFE()', 20, 500), 'rows_k': poll(pg, 'window._almLastRows().length', 5, 200)}
    out['_has_leave_one_out_text'] = pg.evaluate("/leave.?one.?out/i.test(document.body.innerText)")
    dump('petpeese_loo', out)

def limit_loo(P):
    pg = P.open('limit-ma/index.html')
    set_field(pg, '#src', "\n".join(f"{r['yi']}, {r['sei']}, {r['study']}" for r in hack))
    pg.click('#btn-run'); main = poll(pg, 'window._almLastLimit()', 40, 1000)
    pg.click('#loo-run')
    res = None
    for _ in range(300):
        pg.wait_for_timeout(1000)
        j = pg.evaluate("()=>{try{const v=window._almLastLimit();return v&&v.leave_one_out?JSON.stringify(v.leave_one_out):null}catch(e){return null}}")
        if j: res = json.loads(j); break
    dump('limit_loo', {'main': main, 'loo': res})

if __name__ == '__main__':
    targets = sys.argv[1:] or ['registry', 'pcurve', 'lfk', 'petpeese_loo', 'limit_loo']
    with Page() as P:
        for t in targets:
            try: globals()[t](P); print('done', t, flush=True)
            except Exception as e: print('FAIL', t, repr(e)[:300], flush=True)
        print('page errors', P.errs[:5])
