"""tsa: optional alpha convention selector (total alpha over both sides = default; per side = RTSA / ldbounds / gsDesign).

Requirements: the default monitoring boundary, card and R script are exactly what the page showed before the selector;
"per-side" gives the RTSA 0.2.2 reference boundaries (tests/fixtures/sequential-ma-ld-oracle.json) and the documented
closed form (O'Brien-Fleming function of alpha/2 on each side); the results carry a label naming the convention; the
saved state keeps it (an older saved state, without it, is read as the default); the R script states it and recomputes it.
The page's scripts run in Node with a minimal stub document (as test_tsa_engine.py); Rscript tests skip without Rscript.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path
from statistics import NormalDist

import pytest

APP = Path(__file__).resolve().parents[1]
ROOT = APP.parent
FIX = json.loads((ROOT / "tests" / "fixtures" / "sequential-ma-ld-oracle.json").read_text(encoding="utf-8"))
OBF = FIX["efficacy"][0]
NODE, RSCRIPT = shutil.which("node"), shutil.which("Rscript")
HTML = (APP / "index.html").read_text(encoding="utf-8")
N = NormalDist()
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")

PAGE = r"""
const fs = require('fs'), path = require('path'), vm = require('vm');
const page = process.argv[1], html = fs.readFileSync(page, 'utf8'), state = JSON.parse(process.argv[2]);
const els = {};
const el = (id) => els[id] || (els[id] = { id, value: '', innerHTML: '', style: {}, classList: { add() {}, remove() {} },
  addEventListener() {}, appendChild() {}, removeChild() {}, setAttribute() {}, querySelector() { return null; } });
const doc = { readyState: 'complete', getElementById: el, querySelector: () => el('_q'), querySelectorAll: () => [],
  addEventListener() {}, createElement: () => el('_c'), body: el('_b') };
const ctx = { document: doc, console, Math, JSON, setTimeout() {},
  localStorage: { getItem() { return JSON.stringify(state); }, setItem() {} } };
ctx.window = ctx; vm.createContext(ctx);
for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  const src = (m[1].match(/src="([^"]+)"/) || [])[1];
  if (src) { if (src.endsWith('sequential-ma.js') || src.endsWith('ma-core.js')) vm.runInContext(fs.readFileSync(path.resolve(path.dirname(page), src), 'utf8'), ctx); }
  else if (m[2].includes('__almTsaCompute')) vm.runInContext(m[2], ctx);
}
const cards = {};
for (const c of els['stats-wrap'].innerHTML.matchAll(/<span class="k">([^<]*)<\/span><span class="v">([^<]*)<\/span>/g)) cards[c[1]] = c[2];
const rstate = ctx.__almTsaRState();
const C = require(path.resolve(path.dirname(page), 'r-check.js'));
console.log(JSON.stringify({ cards, rstate, script: rstate ? C.buildScript(rstate) : null, convValue: els['f-convention'] ? els['f-convention'].value : null,
  svg: (els['svg-host'].innerHTML || '') }));
"""

# four looks at information 20, 40, 60, 80 of a manual RIS of 100: t = .2 .4 .6 .8 (the fixture's grid; a boundary at a look
# does not depend on later looks), so the "now" boundary is fixture entry index 3
DATA = "\n".join(f"T{i}, -0.4, 0.22360679774997896" for i in range(1, 5))
BASE = {"data": DATA, "risMode": "manual", "delta": "0.5", "alpha": "0.05", "power": "0.8", "risManual": "100",
        "diversity": "1", "title": ""}


def _page(**extra):
    r = subprocess.run([NODE, "-e", PAGE, str(APP / "index.html"), json.dumps({**BASE, **extra})],
                       capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])


def _bnd(cards):
    return float(re.search(r"[0-9]+\.[0-9]+", cards["OF boundary (now)"]).group())


def test_selector_exists_with_total_first_and_is_part_of_the_saved_state():
    assert 'id="f-convention"' in HTML
    assert re.search(r'<option value="total">[^<]*</option>\s*<option value="per-side">', HTML)
    assert 'convention:"f-convention"' in HTML
    assert "'f-convention'" in HTML.split("appKey: 'tsa'")[1]       # older autosave drafts are read as the default


def test_default_boundary_unchanged_when_no_convention_is_saved_or_total():
    for extra in ({}, {"convention": "total"}):
        out = _page(**extra)
        assert _bnd(out["cards"]) == pytest.approx(round(OBF["total"][3], 2), abs=1e-9), out["cards"]
        assert out["cards"]["α convention"] == "Total α (Lan-DeMets)"
        assert out["rstate"]["convention"] == "total"


def test_per_side_boundary_card_is_the_rtsa_value_and_is_labelled():
    out = _page(convention="per-side")
    assert _bnd(out["cards"]) == pytest.approx(round(OBF["per_side"][3], 2), abs=1e-9), out["cards"]
    assert "per side" in out["cards"]["α convention"] and "RTSA" in out["cards"]["α convention"]
    assert out["rstate"]["convention"] == "per-side"
    assert _bnd(out["cards"]) != _bnd(_page()["cards"])


@pytest.mark.parametrize("conv,key", [("total", "total"), ("per-side", "per_side")])
def test_compute_hook_boundaries_match_fixture_and_closed_form(conv, key):
    js = """
const fs = require('fs'), path = require('path'), vm = require('vm');
const page = process.argv[1], html = fs.readFileSync(page, 'utf8');
const el = () => ({ value: '', innerHTML: '', style: {}, classList: { add() {}, remove() {} }, addEventListener() {}, appendChild() {}, removeChild() {}, setAttribute() {}, querySelector() { return null; } });
const doc = { readyState: 'complete', getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], addEventListener() {}, createElement: () => el(), body: el() };
const ctx = { document: doc, console, Math, JSON, localStorage: { getItem() { return null; }, setItem() {} }, setTimeout() {} };
ctx.window = ctx; vm.createContext(ctx);
for (const m of html.matchAll(/<script([^>]*)>([\\s\\S]*?)<\\/script>/g)) {
  const src = (m[1].match(/src="([^"]+)"/) || [])[1];
  if (src) { if (src.endsWith('sequential-ma.js') || src.endsWith('ma-core.js')) vm.runInContext(fs.readFileSync(path.resolve(path.dirname(page), src), 'utf8'), ctx); }
  else if (m[2].includes('__almTsaCompute')) vm.runInContext(m[2], ctx);
}
console.log(JSON.stringify(ctx.__almTsaCompute(JSON.parse(process.argv[2])).ob));
"""
    o = {"alpha": 0.05, "power": 0.8, "delta": 1, "D": 1, "studies": [], "tGrid": OBF["t"], "spendingConvention": conv}
    r = subprocess.run([NODE, "-e", js, str(APP / "index.html"), json.dumps(o)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    ob = json.loads(r.stdout)
    assert ob == pytest.approx(OBF[key], abs=1e-6)
    # closed form, independent of the engine, for the first look
    z = N.inv_cdf(1 - (0.05 / 4 if conv == "per-side" else 0.05 / 2))
    first_inc = (2 if conv == "per-side" else 1) * (1 - N.cdf(z / OBF["t"][0] ** 0.5))
    assert ob[0] == pytest.approx(N.inv_cdf(1 - first_inc), abs=1e-9)


def test_r_script_states_the_convention_and_defaults_to_total():
    d, s = _page(), _page(convention="per-side")
    assert 'convention <- "total"' in d["script"] and 'convention <- "per-side"' in s["script"]
    assert "qnorm(1 - alpha_b / 4)" in s["script"] and "qnorm(1 - alpha_b / 4)" in d["script"]   # both branches written, selected by `convention`
    assert 'cum_side <- if (convention == "per-side")' in d["script"]


@pytest.mark.skipif(RSCRIPT is None, reason="Rscript not installed")
@pytest.mark.parametrize("conv", ["total", "per-side"])
def test_r_script_matches_the_page_in_fresh_r(tmp_path, conv):
    f = tmp_path / "tsa.R"
    f.write_text(_page(convention=conv)["script"], encoding="utf-8")
    r = subprocess.run([RSCRIPT, "--vanilla", str(f)], capture_output=True, text=True, timeout=600)
    if "there is no package called" in r.stderr:
        pytest.skip("R package missing")
    assert r.returncode == 0, r.stderr
    assert re.search(r"^MATCH (\d+)/\1$", r.stdout.strip().splitlines()[-1]), r.stdout
