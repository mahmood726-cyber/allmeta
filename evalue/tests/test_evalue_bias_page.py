"""The batch 1 panels of the E-value page (P22 parity addendum, sections 3 and 5), on a
minimal document that throws on unknown ids and selectors. No R."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[1]
HTML = (APP / "index.html").read_text(encoding="utf-8")
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")

# panel: (input id suffixes, result keys, an accepted input, a change that must be refused)
PANELS = {
    "sel": (["measure", "est", "lo", "hi", "rare", "true", "sel-pop", "s-eq-u", "risk-inc", "risk-dec"],
            ["rr", "rr_lo", "rr_hi", "s_point", "s_ci", "params"],
            {"measure": "RR", "est": "2", "lo": "1.5", "hi": "2.7"}, {"est": "-2"}),
    "rdopt": (["n11", "n10", "n01", "n00", "true", "alpha", "grid"],
              ["e_point", "e_lower", "rd", "rd_lo", "rd_hi", "bf", "alpha", "grid"],
              {"n11": "30", "n10": "70", "n01": "10", "n00": "90", "alpha": "0.1", "grid": "0.001"}, {"alpha": "1"}),
    "rr22": (["n11", "n10", "n01", "n00", "alpha"], ["rr", "lo", "hi"],
             {"n11": "30", "n10": "70", "n01": "10", "n00": "90"}, {"n01": "0"}),
    "biasplot": (["rr", "xmax"], ["rr_used", "e", "x", "y"], {"rr": "0.5", "xmax": "20"}, {"rr": "1"}),
}
# (panel, inputs) run only for their displayed text, after everything else
EXTRA = [
    ("sel", {"measure": "RR", "est": "2", "lo": "", "hi": "", "true": ""}),
    ("sel", {"measure": "RR", "est": "1", "lo": "0.00001", "hi": "1234567", "true": "1"}),
    ("rdopt", {"n11": "12", "n10": "88", "n01": "10", "n00": "90", "true": "", "alpha": "", "grid": ""}),
    ("rdopt", {"n11": "30", "n10": "70", "n01": "10", "n00": "90", "true": "", "alpha": "0.05", "grid": "0.00005"}),
    ("rdopt", {"n11": "30", "n10": "70", "n01": "10", "n00": "90", "true": "0.19", "alpha": "0.999999", "grid": "5"}),
    ("rr22", {"n11": "5", "n10": "0", "n01": "7", "n00": "0", "alpha": ""}),
    ("biasplot", {"rr": "1.125", "xmax": "20"}),
    ("biasplot", {"rr": "2000000", "xmax": "10000000"}),
]
FMT = [1e-5, 0, 1, 0.05, 2.5, 1 / 3, -0.5, -1, 100, 1e-4, 1234567, 1e6, -1e-7, 999999, 0.00012345, -2500000, None]
FIXED = ["1.000e-5", "0.0000", "1.0000", "0.0500", "2.5000", "0.3333", "-0.5000", "-1.0000", "100.0000", "0.0001", "1.235e+6", "1.000e+6",
         "-1.000e-7", "999999.0000", "0.0001", "-2.500e+6", "\u2014"]
PAGE = r"""
const fs=require('fs'),path=require('path'),vm=require('vm');
const job=JSON.parse(fs.readFileSync(0,'utf8')),page=job.page,html=fs.readFileSync(page,'utf8'),els=new Map(),touched=[];
function element(id){return {id,value:'',checked:false,hidden:false,disabled:false,validity:{badInput:false},innerHTML:'',textContent:'',dataset:{},style:{},listeners:{},children:[],
 addEventListener(e,f){(this.listeners[e]=this.listeners[e]||[]).push(f);},replaceChildren(){this.innerHTML='';},setAttribute(k,v){(this.attrs=this.attrs||{})[k]=v;},removeAttribute(){},closest(){return null;},appendChild(e){this.children.push(e);},insertBefore(){},parentNode:{insertBefore(){}}};}
for(const m of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)){const e=element(m[1]);const v=m[0].match(/\bvalue="([^"]*)"/);e.value=v?v[1]:'';e.disabled=/\sdisabled/.test(m[0]);els.set(e.id,e);}
els.get('measure').value='RR';
const document={readyState:'complete',getElementById(id){if(!els.has(id))throw Error('Unknown DOM id '+id);touched.push(id);return els.get(id);},
 querySelectorAll(s){if(s!=='.footer-note')throw Error('Unknown selector '+s);return [];},createElement:element,addEventListener(){}};
const ctx={document,console};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map(m=>({src:(m[1].match(/\bsrc="([^"]+)"/i)||[])[1],code:m[2],defer:/\sdefer\b/.test(m[1])}));
if(job.browserOrder)scripts.sort((a,b)=>a.defer-b.defer);
for(const s of scripts){const f=s.src?path.resolve(path.dirname(page),s.src):page;vm.runInContext(s.src?fs.readFileSync(f,'utf8'):s.code,ctx,{filename:f});}
const P=job.panels,out={},old=()=>JSON.stringify([ctx.__almLastEValue(),['tbody','interp','refusal-status','plot'].map(i=>els.get(i).innerHTML+'|'+els.get(i).textContent)]);
out.oldBefore=old();out.load={};
for(const p of Object.keys(P))out.load[p]={acc:ctx.__almLastEValueBias(p),tbody:els.get(p+'-tbody').innerHTML,ref:els.get(p+'-refusal').textContent,json:els.get(p+'-json').disabled};
const oldInputs=()=>JSON.stringify(['measure','point','lo','hi','rare','se','sd','delta','truev','n11','n10','n01','n00'].map(i=>[els.get(i).value,els.get(i).checked]));
out.inBefore=oldInputs();out.unknown=ctx.__almLastEValueBias('nope');out.runs={};
for(const [p,[ids,keys,good,bad]] of Object.entries(P)){
 const put=o=>{for(const [k,v] of Object.entries(o))els.get(p+'-'+k).value=v;};const click=()=>{touched.length=0;els.get(p+'-run').listeners.click.forEach(f=>f());return [...new Set(touched)];};
 const st=()=>({acc:ctx.__almLastEValueBias(p),tbody:els.get(p+'-tbody').innerHTML,ref:els.get(p+'-refusal').textContent,json:els.get(p+'-json').disabled,plot:els.has(p+'-plot')?els.get(p+'-plot').innerHTML:null});
 put(good);const t=click();out.runs[p]={good:st(),touched:t,handlers:els.get(p+'-run').listeners.click.length};put(bad);click();out.runs[p].bad=st();}
out.oldAfter=old();out.inAfter=oldInputs();out.fmt=job.fmt.map(x=>[ctx.fmt(x),ctx.AlmEValueBias.fmt(x)]);
out.extra=job.extra.map(([p,o])=>{for(const [k,v] of Object.entries(o))els.get(p+'-'+k).value=v;els.get(p+'-run').listeners.click.forEach(f=>f());
 return {acc:ctx.__almLastEValueBias(p),tbody:els.get(p+'-tbody').innerHTML,ref:els.get(p+'-refusal').textContent,plot:els.has(p+'-plot')?els.get(p+'-plot').innerHTML:null};});
out.review={};
{const R=out.review,ev=(id,t)=>(els.get(id).listeners[t]||[]).forEach(f=>f()),put=(id,v)=>{els.get(id).value=v;ev(id,'input');ev(id,'change');},run=p=>els.get(p+'-run').listeners.click.forEach(f=>f());
 let saved=null;ctx.Blob=function(parts){saved=parts.join('');};ctx.URL={createObjectURL:()=>'x',revokeObjectURL(){}};ctx.setTimeout=()=>0;
 document.body={appendChild(){}};document.createElement=()=>({click(){},remove(){}});
 for(const [p,[ids,keys,good,bad]] of Object.entries(P)){const S=()=>els.has(p+'-status')?els.get(p+'-status').textContent:null;for(const [k,v] of Object.entries(good))els.get(p+'-'+k).value=v;
  if(p==='sel')els.get('sel-true').value='';run(p);const r=R[p]={ok:S()};
  const a=ctx.__almLastEValueBias(p),k0=keys[0],before=a[k0];a[k0]=-99;if(a.x)a.x[0]=-99;if(a.params)a.params.push('z');const b=ctx.__almLastEValueBias(p);
  r.copy=b[k0]===before&&(!b.x||b.x[0]!==-99)&&(!b.params||!b.params.includes('z'));
  const id=p+'-'+Object.keys(good).pop(),old=els.get(id).value;put(id,old+'1');r.stale=S();r.staleAcc=ctx.__almLastEValueBias(p)!==null;put(id,old);r.back=S();
  if(p==='sel'){els.get('sel-rare').checked=true;ev('sel-rare','change');r.flag=S();els.get('sel-rare').checked=false;ev('sel-rare','change');}
  for(const [k,v] of Object.entries(bad))put(p+'-'+k,v);run(p);r.refused=S();}
 for(const p of ['rr22','rdopt']){for(const [k,v] of Object.entries(P[p][2]))els.get(p+'-'+k).value=v;els.get(p+'-alpha').value='';run(p);els.get(p+'-json').listeners.click.forEach(f=>f());R[p+'Json']=JSON.parse(saved);}
 const plot=els.get('biasplot-plot'),bp=(rr,x)=>{els.get('biasplot-rr').value=rr;els.get('biasplot-xmax').value=x;run('biasplot');return {svg:plot.innerHTML,label:(plot.attrs||{})['aria-label']||''};};
 R.in=bp('2','20');R.out=bp('2','3');R.edge=bp('2','3.5');R.empty=bp('1','20');}
process.stdout.write(JSON.stringify(out));
"""


def load(browser_order):
    r = subprocess.run([NODE, "-e", PAGE], input=json.dumps({"page": str(APP / "index.html"), "panels": PANELS, "extra": EXTRA, "fmt": FMT, "browserOrder": browser_order}),
                       capture_output=True, text=True, encoding="utf-8", timeout=300)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


@pytest.fixture(scope="module", params=[False, True], ids=["document-order", "deferred-order"])
def page(request):
    return load(request.param)


def cells(tbody):
    return dict(re.findall(r"data-key='(\w+)'>([^<]*)<", tbody))


def test_dom_contract_ids_exist_once():
    for p, (ids, *_rest) in PANELS.items():
        for i in [f"panel-{p}", f"{p}-run", f"{p}-tbody", f"{p}-refusal", f"{p}-json"] + [f"{p}-{x}" for x in ids]:
            assert HTML.count(f'id="{i}"') == 1, i
        assert re.search(rf'<p id="{p}-refusal" role="status"', HTML)
    assert HTML.count('id="biasplot-plot"') == 1
    assert HTML.index("../shared/evalue.js") < HTML.index('src="evalue-bias.js"')
    assert HTML.count('src="evalue-bias.js"') == 1


def test_nothing_runs_at_load(page):
    for p, s in page["load"].items():
        assert s == {"acc": None, "tbody": "", "ref": "", "json": True}, p
    assert page["unknown"] is None


def test_accept_then_refuse(page):
    for p, (_ids, keys, *_r) in PANELS.items():
        run = page["runs"][p]
        assert run["handlers"] == 1
        assert sorted(run["good"]["acc"]) == sorted(keys), p
        assert run["good"]["ref"] == "" and run["good"]["json"] is False
        assert all(t.startswith(p + "-") for t in run["touched"]), run["touched"]
        assert run["bad"]["acc"] is None and run["bad"]["tbody"] == "" and run["bad"]["json"] is True
        assert run["bad"]["ref"].startswith("Analysis refused: ")
    curve = page["runs"]["biasplot"]
    assert "<polyline" in curve["good"]["plot"] and "NaN" not in curve["good"]["plot"] and curve["bad"]["plot"] == ""


def test_displayed_text(page):
    for p, (_ids, keys, *_r) in PANELS.items():
        assert sorted(cells(page["runs"][p]["good"]["tbody"])) == sorted(k for k in keys if k not in ("x", "y")), p
    assert cells(page["runs"]["biasplot"]["good"]["tbody"]) == {"rr_used": "2.0000", "e": "3.4142"}
    assert cells(page["runs"]["sel"]["good"]["tbody"])["s_point"] == "2.1796"  # sqrt(2) + sqrt(2 - sqrt(2)) = 2.179580


def shown(v):
    """The frozen display rule, section 3: 4 decimals in [1e-4, 1e6) and at 0, else 4 significant digits, dash for null."""
    if v is None:
        return "\u2014"
    if isinstance(v, list):
        return ", ".join(v)
    if v == 0 or 1e-4 <= abs(v) < 1e6:
        return f"{v:.4f}"
    m, e = f"{v:.3e}".split("e")
    return f"{m}e{int(e):+d}"


def test_fixed_four_decimals_rule(page):
    assert [b for _a, b in page["fmt"]] == FIXED
    # the old form's own rule is unchanged: it still drops trailing zeros inside the range
    assert [a for a, _b in page["fmt"]][:5] == ["1e-5", "0", "1", "0.05", "2.5"]


def test_every_cell_and_e_label_show_four_decimals(page):
    runs = [(p, page["runs"][p]["good"]) for p in PANELS] + [(p, r) for (p, _i), r in zip(EXTRA, page["extra"])]
    checked = 0
    for p, r in runs:
        assert r["ref"] == "", (p, r["ref"])
        got = cells(r["tbody"])
        assert got, p
        for k, text in got.items():
            want = shown(r["acc"][k])
            if want is not None:
                assert text == want, (p, k, r["acc"][k])
                checked += 1
        if p == "biasplot" and shown(r["acc"]["e"]) is not None:
            assert re.findall(r">E = ([^<]*)<", r["plot"]) == [shown(r["acc"]["e"])]
            checked += 1
    assert checked >= 50


def test_display_literals(page):
    x = [cells(r["tbody"]) for r in page["extra"]]
    assert x[0]["rr"] == "2.0000" and x[0]["rr_lo"] == x[0]["rr_hi"] == x[0]["s_ci"] == "\u2014"
    assert (x[1]["rr_lo"], x[1]["rr_hi"], x[1]["s_point"], x[1]["s_ci"]) == ("1.000e-5", "1.235e+6", "1.0000", "1.0000")
    assert x[2]["rd"] == "0.0200" and x[2]["rd_lo"].startswith("-0.") and x[2]["e_lower"] == "1.0000"
    assert x[2]["alpha"] == "0.0500" and x[2]["grid"] == "0.0001"
    assert x[3]["grid"] == "5.000e-5"
    assert x[4]["e_lower"] == "\u2014" and x[4]["grid"] == "5.0000"
    assert x[5] == {"rr": "1.0000", "lo": "1.0000", "hi": "1.0000"}
    assert x[6] == {"rr_used": "1.1250", "e": "1.5000"}
    assert ">E = 1.5000<" in page["extra"][6]["plot"]
    assert x[7] == {"rr_used": "2.000e+6", "e": "4.000e+6"} and ">E = 4.000e+6<" in page["extra"][7]["plot"]


def test_axis_ticks_and_accessor_are_not_padded(page):
    r = page["extra"][6]
    ticks = re.findall(r"font-size='11'[^>]*>([^<]*)<", r["plot"])
    assert ticks[0] == ticks[1] == "1" and ticks[8] == "20" and len(ticks) == 10
    assert r["acc"]["rr_used"] == 1.125 and r["acc"]["e"] == 1.5


def test_status_line_success_and_out_of_date(page):
    for p in PANELS:
        r = page["review"][p]
        assert r["ok"] == "Result updated.", p
        assert r["stale"].startswith("Out of date:") and r["staleAcc"] is True, p    # section 3.4: the last accepted result is kept
        assert r["back"] == "" and r["refused"] == "", p
    assert page["review"]["sel"]["flag"].startswith("Out of date:")
    for p in PANELS:
        assert re.search(rf'<p id="{p}-status" role="status"', HTML) and HTML.count(f'id="{p}-status"') == 1


def test_accessor_returns_a_copy(page):
    assert all(page["review"][p]["copy"] for p in PANELS)


def test_json_records_the_alpha_used(page):
    for p in ("rr22", "rdopt"):
        j = page["review"][p + "Json"]
        assert j["inputs"]["alpha"] == 0.05
        assert sorted(j["inputs"]) == sorted(PANELS[p][0]) and sorted(j["results"]) == sorted(PANELS[p][1])


def test_plot_label_and_e_outside_the_range(page):
    r = page["review"]
    assert re.search(r'<svg id="biasplot-plot"[^>]*aria-label="No plot drawn yet"', HTML)
    assert "E-value 3.4142" in r["in"]["label"] and "<circle" in r["in"]["svg"]
    assert "<circle" not in r["out"]["svg"] and "E = 3.4142 is beyond the largest x plotted" in r["out"]["svg"]
    assert "beyond the largest x" in r["out"]["label"]
    assert re.search(r"text-anchor='end'[^>]*>E = 3\.4142<", r["edge"]["svg"])      # not cut off at the right edge
    assert r["empty"] == {"svg": "", "label": "No plot drawn yet"}


def test_old_form_untouched(page):
    assert page["oldBefore"] == page["oldAfter"]
    assert page["inBefore"] == page["inAfter"]


def test_scored_code_is_independent_of_shared_engine():
    src = (APP / "evalue-bias.js").read_text(encoding="utf-8")
    assert not re.search(r"AlmEValue(?!Bias)", src)
    assert not re.search(r"__almLastEValue(?!Bias)", src)
    assert "querySelector" not in src


def test_pu_validation_hooks(tmp_path):
    """The PU rows use the old form unchanged: its accessor must expose every key to be scored."""
    ci = {"point": 2, "lo": 1.5, "hi": 2.7, "truev": 1.2}
    rr = ["rr.true", "rr.lo", "rr.hi"]
    cells_ = {"measure": "RD", "n11": 30, "n10": 70, "n01": 10, "n00": 90}
    rd = ["rd", "rdLo", "rdHi", "biasFactor"]
    cases = [
        ({"measure": "RR", **ci}, rr), ({"measure": "OR", **ci}, rr), ({"measure": "HR", **ci}, rr),   # U01-U03
        ({"measure": "SMD", "point": 0.5, "se": 0.1, "truev": 0.1}, rr),                               # U04
        ({"measure": "SMD", "point": 0.5, "se": 0.1}, rr[1:]),                                         # U05
        ({"measure": "OLS", "point": 5, "sd": 10}, ["d"]),                                             # U06
        ({"measure": "OLS", "point": 5, "se": 1, "sd": 10}, ["d", "seD"] + rr[1:]),                    # U07, U10
        ({"measure": "OLS", "point": 5, "se": 1, "sd": 10, "delta": 2, "truev": 0.1}, ["d", "seD"] + rr),  # U08, U09
        (cells_, rd), ({**cells_, "truev": 0.01}, rd),                                                 # U11-U13
    ]
    f = tmp_path / "cases.json"
    f.write_text(json.dumps([c for c, _ in cases]), encoding="utf-8")
    r = subprocess.run([NODE, str(APP / "tests/page_driver.cjs"), str(f)], capture_output=True, text=True, encoding="utf-8", timeout=300)
    assert r.returncode == 0, r.stderr
    rows = json.loads(r.stdout)
    assert len(rows) == len(cases)
    for (c, keys), row in zip(cases, rows):
        assert row["accepted"], c
        assert "ci" in row["result"]
        for k in ["point", "rr.point"] + keys:
            v = row["result"]
            for part in k.split("."):
                v = v[part]
            assert isinstance(v, (int, float)), (c, k)
