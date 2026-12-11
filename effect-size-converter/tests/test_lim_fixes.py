"""LIM-P20 limitation fixes (lane lim1, Nov 2026): each test states the requirement.

Runs the real page in headless Chrome served from this checkout on a private port.
Skips (never passes) when no Chromium is available.
"""
import csv
import functools
import http.server
import io
import json
import socket
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
APP = "effect-size-converter"
sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright


def _free_port():
    for port in range(18300, 18400):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise RuntimeError("no free port")


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def _wait(pg, expr, timeout=20.0):
    # Page.wait_for_function polls with eval, which these pages' CSP (no 'unsafe-eval') can block;
    # page.evaluate is not affected. Poll from the test instead.
    import time
    end = time.time() + timeout
    while time.time() < end:
        if pg.evaluate(expr):
            return
        pg.wait_for_timeout(100)
    raise AssertionError("timed out waiting for " + expr)


@pytest.fixture(scope="module")
def browser_ctx():
    port = _free_port()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(_Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        try:
            br = p.chromium.launch(channel="chrome", headless=True)
        except Exception:
            try:
                br = p.chromium.launch(headless=True)
            except Exception as e:  # no browser: skip, never pass
                pytest.skip(f"no Chromium available: {e}")
        yield br, f"http://127.0.0.1:{port}/{APP}/"
        br.close()
    srv.shutdown()


@pytest.fixture
def page(browser_ctx):
    br, url = browser_ctx
    ctx = br.new_context()
    pg = ctx.new_page()
    pg.goto(url)
    pg.wait_for_selector("#results-body tr")
    yield pg
    ctx.close()


def _rows(page):
    return page.evaluate("(window.__almResultRows || []).map(r => r.scale)")


def _warn(page):
    return page.inner_text("#warn-slot")


def _set(page, **vals):
    for k, v in vals.items():
        page.evaluate("([id, v]) => { document.getElementById(id).value = v; }", [k, v])


# ---- A01: invalid optional context / group sizes must refuse, not vanish -----------------

@pytest.mark.parametrize("n1,n2", [("2.5", "30"), ("1", "30"), ("30", ""), ("", "30"), ("-4", "30")])
def test_a01_invalid_smd_group_sizes_are_refused_not_ignored(page, n1, n2):
    # Requirement: an ENTERED group size that cannot be used must not silently drop the
    # Hedges/MD rows while the table looks complete.
    _set(page, **{"in-type": "SMD", "in-smd-kind": "d", "in-est": "0.5", "in-se": "0.1",
                  "der-n1": n1, "der-n2": n2})
    page.click("#btn-convert")
    assert _rows(page) == [], _rows(page)
    assert "group size" in _warn(page).lower()


def test_a01_valid_or_blank_group_sizes_still_convert(page):
    _set(page, **{"in-type": "SMD", "in-smd-kind": "d", "in-est": "0.5", "in-se": "0.1",
                  "der-n1": "30", "der-n2": "30"})
    page.click("#btn-convert")
    assert "SMD (Hedges' g)" in _rows(page)
    _set(page, **{"der-n1": "", "der-n2": ""})
    page.click("#btn-convert")
    assert _rows(page) == ["SMD (Cohen's d)", "OR (logit approximation)"]


@pytest.mark.parametrize("field", ["ctx-p0", "ctx-sd"])
def test_a01_unparseable_context_is_refused_not_treated_as_blank(page, field):
    _set(page, **{"in-type": "OR", "in-est": "0.75", "in-se": "0.12", field: ""})
    page.locator("#" + field).press_sequentially("1e")   # browser badInput: value reads as ""
    assert page.evaluate("id => document.getElementById(id).validity.badInput", field)
    page.click("#btn-convert")
    assert _rows(page) == []
    assert "not a number" in _warn(page).lower()


@pytest.mark.parametrize("blank", ["m1", "sd2", "n1"])
def test_a01_csv_blank_cell_is_rejected_not_read_as_zero(page, blank):
    _wait(page, "typeof window.__almLoadCSV === 'function'")
    row = {"m1": "52.5", "sd1": "8.2", "n1": "30", "m2": "47.1", "sd2": "7.9", "n2": "30"}
    row[blank] = ""
    page.evaluate("row => window.__almLoadCSV([row])", row)
    assert _rows(page) == []
    assert "csv rejected" in _warn(page).lower()


# ---- B24 (KNOWN_BUGS; draft PRs #442, #345): regression guards ------------------------------
# Number('') and Number(null) are 0, so a blank, whitespace or absent mean used to become a mean
# of zero and produce a confident g. Every such cell must refuse, and nothing may be exported.
_CSV_OK = {"m1": "52.5", "sd1": "8.2", "n1": "30", "m2": "47.1", "sd2": "7.9", "n2": "30"}


@pytest.mark.parametrize("field", ["m1", "m2"])
@pytest.mark.parametrize("bad", ["", "   ", "abc", "NaN", "Infinity", "1e400", None, "null"])
def test_b24_csv_invalid_or_missing_mean_is_refused_not_zero(page, field, bad):
    _wait(page, "typeof window.__almLoadCSV === 'function'")
    row = dict(_CSV_OK)
    if bad is None:
        del row[field]                      # column absent from the file
    elif bad == "null":
        row[field] = None                   # what the page's CSV parser returns for a blank or unreadable cell
    else:
        row[field] = bad
    page.evaluate("row => window.__almLoadCSV([row])", row)
    assert _rows(page) == []
    assert "csv rejected" in _warn(page).lower()
    res = page.evaluate("window.__almResults()")
    assert res["rows"] == [] and res["input_estimate"] is None, res


@pytest.mark.parametrize("field", ["m1", "m2"])
@pytest.mark.parametrize("bad", ["", "   ", "abc"])
def test_b24_parsed_csv_file_with_invalid_mean_is_refused(page, field, bad):
    # The whole upload path: file text through the shared CSV parser, then the loader.
    _wait(page, "typeof window.__almLoadCSV === 'function' && !!(window.alm && window.alm.csvUpload)")
    row = dict(_CSV_OK, **{field: bad})
    text = ",".join(row) + "\n" + ",".join(row.values()) + "\n"
    parsed = page.evaluate("""text => {
        const cols = ['m1','sd1','n1','m2','sd2','n2'].map(name => ({ name, required: true, type: 'float' }));
        const p = window.alm.csvUpload.parse(text, cols);
        window.__almLoadCSV(p.rows);
        return p.rows;
    }""", text)
    assert len(parsed) == 1 and parsed[0][field] is None, parsed
    assert _rows(page) == []
    assert "csv rejected" in _warn(page).lower()
    res = page.evaluate("window.__almResults()")
    assert res["rows"] == [] and res["input_estimate"] is None, res


def test_b24_control_csv_zero_mean_is_a_real_value(page):
    # A typed 0 is a valid mean; only blank/absent/non-numeric cells are refused.
    _wait(page, "typeof window.__almLoadCSV === 'function'")
    row = dict(_CSV_OK, m2="0")
    page.evaluate("row => window.__almLoadCSV([row])", row)
    assert "SMD" in " ".join(_rows(page))
    assert page.evaluate("window.__almResults()")["input_estimate"] > 0


def _export_cells(txt):
    # The CSV export is one "name,value" line per result field; arrays are JSON in the value cell.
    cells = {r[0]: (r[1] if len(r) > 1 else "") for r in csv.reader(io.StringIO(txt.lstrip("\ufeff"))) if r}
    assert "rows" in cells and "input_estimate" in cells, txt
    return cells


def test_b24_control_export_reader_sees_stale_rows():
    stale = _export_cells('input_estimate,\nrows,"[{""scale"":""OR"",""point"":0.75}]"\n')
    assert json.loads(stale["rows"]) and stale["input_estimate"] == ""


@pytest.mark.parametrize("lo,hi", [("3", "1.5"), ("-1", "3"), ("2.5", "3")])
def test_b24_rejected_derive_is_not_revived_by_export(page, lo, hi):
    # #345: export used to re-run the conversion, reviving the table a rejected Derive had cleared.
    _wait(page, "typeof window.__almResults === 'function'")
    assert _rows(page)                                   # a valid conversion is on screen
    _set(page, **{"in-type": "OR", "in-est": "2", "der-lo": lo, "der-hi": hi, "der-scale": "log"})
    page.click("#btn-derive")
    assert _rows(page) == []
    assert "error" in _warn(page).lower()
    res = page.evaluate("window.__almResults()")
    assert res["rows"] == [] and res["input_estimate"] is None, res
    with page.expect_download() as d:
        page.click('#alm-export-mount [data-action="csv"]')
    txt = open(d.value.path(), encoding="utf-8").read()
    cells = _export_cells(txt)
    assert json.loads(cells["rows"]) == [] and cells["input_estimate"] == "", txt


def test_b24_control_successful_derive_exports_its_conversion(page):
    _wait(page, "typeof window.__almResults === 'function'")
    _set(page, **{"in-type": "OR", "in-est": "2", "der-lo": "1.5", "der-hi": "3", "der-scale": "log"})
    page.click("#btn-derive")
    res = page.evaluate("window.__almResults()")
    assert res["input_estimate"] == 2 and res["rows"], res


# ---- A07: an R verdict covers exactly what is shown, and only while it is shown ------------
# MOCK: WebR is replaced by a stub answering a fixed verdict; what is tested is the page.

def _mock_webr(page, stdout):
    page.route("**/manifest.json", lambda route: route.fulfill(
        status=200, content_type="application/json",
        body='{"packages":[{"package":"metafor"},{"package":"EValue"}]}'))
    page.evaluate("out => { window.AlmWebR = { runR: () => Promise.resolve({ ok: true, stdout: out, versions: {} }) }; }",
                  stdout)


def _verify(page):
    page.click("#btn-verify-r")
    _wait(page, "!document.getElementById('rcheck-verdict').hidden")


def test_a07_verdict_cleared_after_a_new_conversion(page):
    _mock_webr(page, "MATCH 15/15\n")
    _verify(page)
    _set(page, **{"in-est": "0.8"})
    page.click("#btn-convert")
    assert page.locator("#rcheck-verdict").is_hidden()
    assert "changed" in page.inner_text("#rcheck-status").lower()


def test_a07_verdict_cleared_after_an_e_value_edit(page):
    _mock_webr(page, "MATCH 15/15\n")
    _verify(page)
    page.fill("#ev-point", "2.2")
    page.wait_for_timeout(200)
    assert page.locator("#rcheck-verdict").is_hidden()


def test_a07_control_verdict_kept_while_nothing_changes(page):
    _mock_webr(page, "MATCH 15/15\n")
    _verify(page)
    page.click("#btn-download-r")
    assert page.inner_text("#rcheck-verdict") == "MATCH 15/15"
    assert "ok" in page.get_attribute("#rcheck-verdict", "class").split()


def test_a07_partial_match_is_not_coloured_as_success(page):
    _mock_webr(page, "MATCH 13/13 (2 more NOT CHECKED: see above)\n")
    _verify(page)
    assert "ok" not in page.get_attribute("#rcheck-verdict", "class").split()


def test_a07_refused_e_value_panel_is_reported_not_checked(page):
    page.fill("#ev-point", "")
    page.wait_for_timeout(200)
    script = page.evaluate("window.__escRScript()")
    assert 'not_checked("E-value widget"' in script


def test_a07_refused_conversion_table_is_reported_not_checked(page):
    _set(page, **{"in-se": ""})
    page.click("#btn-convert")
    script = page.evaluate("window.__escRScript()")
    assert 'not_checked("conversion table"' in script


# ---- A03: a ratio row whose point underflowed must not get a difference-scale CI -----------

def test_a03_underflowed_or_gets_no_negative_ci(page):
    _set(page, **{"in-type": "SMD", "in-smd-kind": "d", "in-est": "-500", "in-se": "0.1",
                  "der-n1": "", "der-n2": ""})
    page.click("#btn-convert")
    rows = page.evaluate("window.__almResultRows")
    orr = [r for r in rows if r["scale"].startswith("OR")][0]
    assert not (isinstance(orr.get("lo"), (int, float)) and orr["lo"] < 0), orr
    assert "range" in _warn(page).lower()


def test_a03_r_twin_agrees_on_the_underflowed_row(page):
    _set(page, **{"in-type": "SMD", "in-smd-kind": "d", "in-est": "-500", "in-se": "0.1",
                  "der-n1": "", "der-n2": ""})
    page.click("#btn-convert")
    script = page.evaluate("window.__escRScript()")
    # The R twin must apply the same rule (no CI for an under/overflowed ratio row), or the
    # R check reports a spurious difference; the fresh-R run is in the lane's user-path check.
    assert "ratio_scale" in script and "!(ratio_scale & !ratio)" in script


# ---- A05: export what is displayed, not a recomputation of unsubmitted fields ---------------

def test_a05_export_ignores_unsubmitted_edits(page):
    _wait(page, "typeof window.__almResults === 'function'")
    _set(page, **{"in-est": "0.9"})          # typed, Convert not pressed
    res = page.evaluate("window.__almResults()")
    assert res["input_estimate"] == 0.75
    assert res["rows"][0]["point"] == 0.75
    assert page.evaluate("window.__almResultRows[0].point") == 0.75


def test_a05_rejected_csv_is_not_revived_by_export(page):
    _wait(page, "typeof window.__almLoadCSV === 'function'")
    page.evaluate("window.__almLoadCSV([{m1:'52.5',sd1:'-1',n1:'30',m2:'47.1',sd2:'7.9',n2:'30'}])")
    assert _rows(page) == []
    assert page.evaluate("window.__almResults()")["rows"] == []


def test_a05_export_includes_the_e_value_widget(page):
    _wait(page, "typeof window.__almResults === 'function'")
    ev = page.evaluate("window.__almResults()")["e_value"]
    assert ev["measure"] == "RR" and abs(ev["e_point"] - 3.414214) < 1e-6


# A4 (KNOWN_BUGS): the exported CI E-value is NA (null) when the CI limit nearest the null is
# missing, as in EValue; it was exported as 1, which means "the CI crosses the null".
@pytest.mark.parametrize("lo,hi", [("", ""), ("", "2.7")])
def test_a4_export_missing_near_null_limit_is_null_not_one(page, lo, hi):
    _wait(page, "typeof window.__almResults === 'function'")
    page.fill("#ev-point", "2")
    page.fill("#ev-lo", lo)
    page.fill("#ev-hi", hi)
    ev = page.evaluate("window.__almResults()")["e_value"]
    assert ev is not None and abs(ev["e_point"] - 3.414214) < 1e-6
    assert ev["e_ci"] is None, ev
    assert "not available" in page.inner_text("#ev-out")


def test_a4_control_export_crossing_ci_is_one(page):
    _wait(page, "typeof window.__almResults === 'function'")
    page.fill("#ev-point", "2")
    page.fill("#ev-lo", "0.8")
    page.fill("#ev-hi", "2.7")
    assert page.evaluate("window.__almResults()")["e_value"]["e_ci"] == 1


# ---- A09: notes say what was done; omitted conversions are explained ------------------------

def test_a09_large_df_correction_not_called_exact(page):
    _set(page, **{"in-type": "SMD", "in-smd-kind": "d", "in-est": "0.5", "in-se": "0.01",
                  "der-n1": "60000", "der-n2": "60000"})
    page.click("#btn-convert")
    notes = page.evaluate("window.__almResultRows.map(r => r.note).join(' | ')")
    assert "approximation" in notes and "exact small-sample" not in notes, notes


def test_a09_omitted_implied_ratios_are_explained(page):
    _set(page, **{"in-type": "RD", "in-est": "0.5", "in-se": "0.1", "ctx-p0": "0.7"})
    page.click("#btn-convert")
    assert _rows(page) == ["RD"]
    assert "outside (0,1)" in _warn(page)


# ---- A11: the E-value widget does not depend on the optional hub modules --------------------

def test_a11_e_value_widget_works_without_hub_modules(browser_ctx):
    br, url = browser_ctx
    ctx = br.new_context()
    pg = ctx.new_page()
    pg.route("**/hub/shared/*.js", lambda route: route.abort())
    pg.goto(url)
    pg.wait_for_selector("#results-body tr")
    pg.wait_for_timeout(500)
    assert pg.evaluate("!window.alm")
    assert "E-value (point) =" in pg.inner_text("#ev-out")
    ctx.close()


# ---- A04: an extraction must not inherit the previous effect's context or identity ----------
# MOCK: shared/localllm.js is replaced by a stub that hands the page's onResult callback to the
# test (no Ollama is contacted); what is tested is the page's handling of the extracted object.

@pytest.fixture
def xpage(browser_ctx):
    br, url = browser_ctx
    ctx = br.new_context()
    pg = ctx.new_page()
    pg.route("**/shared/localllm.js", lambda route: route.fulfill(
        status=200, content_type="application/javascript",
        body="window.LocalLLM = { attachPanel: function (host, o) { window.__onResult = o.onResult; } };"))
    pg.goto(url)
    pg.wait_for_selector("#results-body tr")
    _wait(pg, "typeof window.__onResult === 'function'")
    yield pg
    ctx.close()


def test_a04_previous_context_is_cleared(xpage):
    _set(xpage, **{"ctx-p0": "0.2", "ctx-sd": "10"})
    xpage.evaluate("window.__onResult({type: 'OR', estimate: 0.6, se: 0.1})")
    assert xpage.input_value("#ctx-p0") == "" and xpage.input_value("#ctx-sd") == ""
    assert _rows(xpage) == ["OR", "ln(OR)", "SMD (logit method)"]


def test_a04_partially_numeric_string_is_refused(xpage):
    xpage.evaluate("window.__onResult({type: 'OR', estimate: '0.6 (adjusted)', se: '0.1'})")
    assert xpage.input_value("#in-est") == "0.75"
    assert "finite point estimate" in _warn(xpage).lower()


def test_a04_smd_without_identity_is_refused(xpage):
    _set(xpage, **{"in-type": "SMD", "in-smd-kind": "g"})
    xpage.evaluate("window.__onResult({type: 'SMD', estimate: 0.4, se: 0.1})")
    assert "cohen" in _warn(xpage).lower()


def test_a04_smd_identity_is_taken_from_the_extraction(xpage):
    _set(xpage, **{"in-type": "SMD", "in-smd-kind": "g"})
    xpage.evaluate("window.__onResult({type: 'SMD', estimate: 0.4, se: 0.1, smd_kind: 'd'})")
    assert xpage.input_value("#in-smd-kind") == "d"
    assert _rows(xpage)[0] == "SMD (Cohen's d)"


def test_a04_intro_does_not_claim_everything_runs_in_the_browser():
    html = (ROOT / APP / "index.html").read_text(encoding="utf-8")
    assert "Everything runs in your browser." not in html


# ---- A08: plot description, result announcement, reachable skip link -----------------------

def test_a08_plot_label_describes_the_values(page):
    label = page.get_attribute("#forest-plot", "aria-label")
    assert "SMD (logit method)" in label and "-0.159" in label, label


def test_a08_results_are_announced(page):
    _set(page, **{"in-est": "0.8"})
    page.click("#btn-convert")
    st = page.locator("#results-status")
    assert st.get_attribute("aria-live") == "polite"
    assert "converted values shown" in st.inner_text() or "converted values shown" in st.text_content()
    _set(page, **{"in-se": ""})
    page.click("#btn-convert")
    assert "no conversions" in st.text_content().lower()


def test_a08_focused_skip_link_is_above_the_hub_link(page):
    page.focus(".skip-link")
    z = page.evaluate("[getComputedStyle(document.querySelector('.skip-link')).zIndex, getComputedStyle(document.getElementById('hub-back')).zIndex].map(Number)")
    assert z[0] > z[1], z


# ---- C12 (KNOWN_BUGS; draft PRs #342, #447, #445): share link and Clear all follow the screen -----
def _shared(page):
    return page.evaluate("(() => { const h = location.hash.replace(/^#/, ''); "
                         "return h ? JSON.parse(decodeURIComponent(escape(atob(h)))) : null; })()")


def _derive(page, **vals):
    _set(page, **vals)
    page.click("#btn-derive")


def test_c12_ci_derive_updates_the_share_link(page):
    _wait(page, "typeof window.__almCommitShare === 'function' || !!(window.alm && window.alm.urlState)")
    _derive(page, **{"in-type": "OR", "in-est": "2", "der-lo": "1.5", "der-hi": "3", "der-scale": "log"})
    se = page.input_value("#in-se")
    assert _rows(page) and se not in ("", "0.12")
    s = _shared(page)
    assert s["in-est"] == "2" and s["in-se"] == se, s


def test_c12_t_derive_updates_the_share_link(page):
    _derive(page, **{"in-type": "SMD", "der-t": "2.3", "der-n1": "25", "der-n2": "30",
                     "der-lo": "", "der-hi": "", "der-scale": "raw"})
    assert _rows(page)
    s = _shared(page)
    assert s["in-type"] == "SMD" and s["in-smd-kind"] == "g", s
    assert s["in-est"] == page.input_value("#in-est") and s["in-se"] == page.input_value("#in-se"), s


def test_c12_type_change_updates_the_share_link(page):
    page.select_option("#in-type", "RR")
    assert _shared(page)["in-type"] == "RR"


def test_c12_control_rejected_derive_leaves_no_new_estimate_in_the_link(page):
    _derive(page, **{"in-type": "OR", "in-est": "2", "der-lo": "3", "der-hi": "1.5", "der-scale": "log"})
    assert _rows(page) == []
    assert _shared(page)["in-se"] == "0.12"            # the SE was never replaced


def _clear_all(page):
    page.evaluate("window.alm.resetUndo.clear()")


def test_c12_clear_all_empties_results_e_value_and_share_link(page):
    _wait(page, "!!(window.alm && window.alm.resetUndo && window.alm.resetUndo.clear)")
    assert page.evaluate("window.__almLastEValue()") is not None
    _clear_all(page)
    assert _rows(page) == []
    assert page.input_value("#in-est") == "" and page.input_value("#ev-point") == ""
    res = page.evaluate("window.__almResults()")
    assert res["rows"] == [] and res["input_estimate"] is None and res["e_value"] is None, res
    assert "E-value (point) =" not in page.inner_text("#ev-out")
    s = _shared(page)
    assert s["in-est"] == "" and s["in-se"] == "", s


def test_c12_cleared_share_link_reloads_empty(browser_ctx):
    br, url = browser_ctx
    ctx = br.new_context()
    pg = ctx.new_page()
    pg.goto(url)
    _wait(pg, "!!(window.alm && window.alm.resetUndo && window.alm.resetUndo.clear)")
    pg.evaluate("window.alm.resetUndo.clear()")
    link = pg.url
    pg2 = ctx.new_page()
    pg2.goto(link)
    _wait(pg2, "!!(window.alm && window.alm.urlState)")
    assert _rows(pg2) == []
    assert pg2.input_value("#in-est") == "" and pg2.input_value("#in-se") == ""
    assert pg2.evaluate("window.__almResults()")["input_estimate"] is None
    ctx.close()


def test_c12_control_undo_after_clear_restores_both_calculations(page):
    _wait(page, "!!(window.alm && window.alm.resetUndo && window.alm.resetUndo.clear)")
    page.fill("#ev-point", "2.5")          # inside the default CI [1.5, 2.7]
    page.check("#ev-rare")
    _clear_all(page)
    page.evaluate("window.alm.resetUndo.undo()")
    assert _rows(page)
    assert page.input_value("#in-est") == "0.75" and page.input_value("#ev-point") == "2.5"
    assert page.is_checked("#ev-rare")
    assert abs(page.evaluate("window.__almResults()")["e_value"]["e_point"] - (2.5 + (2.5 * 1.5) ** 0.5)) < 1e-9


def test_c12_control_share_link_leaves_the_e_value_widget_at_its_defaults(browser_ctx):
    import base64, json as _json
    br, url = browser_ctx
    ctx = br.new_context()
    pg = ctx.new_page()
    state = {"v": 1, "in-type": "RR", "in-smd-kind": "d", "in-est": "1.4", "in-se": "0.2"}
    pg.goto(url + "#" + base64.b64encode(_json.dumps(state).encode()).decode())
    _wait(pg, "typeof window.__almResults === 'function'")
    res = pg.evaluate("window.__almResults()")
    assert res["input_estimate"] == 1.4 and res["type"] == "RR"
    assert res["e_value"]["point"] == 2 and res["e_value"]["ci_lower"] == 1.5   # page defaults
    ctx.close()


def test_c12_control_downloads_carry_the_displayed_e_value(page):
    # #445: already fixed on main by LIM-P20 A05; guarded here.
    _wait(page, "!!document.querySelector('#alm-export-mount [data-action=\"csv\"]')")
    with page.expect_download() as d:
        page.click('#alm-export-mount [data-action="csv"]')
    txt = open(d.value.path(), encoding="utf-8").read()
    assert "e_value.e_point,3.414213562373095" in txt and "e_value.e_ci,2.3660254037844384" in txt, txt


# ---- Codex second opinion on b0b23a33: reopen the link, do not just read it --------------------
def _reopen(page):
    pg2 = page.context.new_page()
    pg2.goto(page.url)
    _wait(pg2, "!!(window.alm && window.alm.urlState && window.alm.resetUndo && window.alm.resetUndo.clear)")
    return pg2


def test_c12_cleared_share_link_keeps_the_e_value_empty(page):
    _wait(page, "!!(window.alm && window.alm.resetUndo && window.alm.resetUndo.clear)")
    _clear_all(page)
    pg2 = _reopen(page)
    assert pg2.input_value("#ev-point") == ""
    assert pg2.evaluate("window.__almResults()")["e_value"] is None
    assert _rows(pg2) == []


def test_c12_share_link_follows_an_e_value_edit(page):
    _wait(page, "typeof window.__almCommitShare === 'function'")
    page.fill("#ev-point", "2.5")
    res = _reopen(page).evaluate("window.__almResults()")
    assert res["e_value"]["point"] == 2.5


def test_c12_rejected_derive_link_reopens_without_a_result(page):
    _wait(page, "typeof window.__almCommitShare === 'function'")
    _derive(page, **{"in-type": "OR", "in-est": "2", "der-lo": "3", "der-hi": "1.5", "der-scale": "log"})
    assert _rows(page) == []
    pg2 = _reopen(page)
    res = pg2.evaluate("window.__almResults()")
    assert _rows(pg2) == [] and res["rows"] == [] and res["input_estimate"] is None, res
    assert "refused" in _warn(pg2).lower()
    pg2.fill("#in-se", "0.2")                          # and a correction still works
    pg2.click("#btn-convert")
    assert _rows(pg2)


def test_c12_rejected_csv_link_reopens_without_a_result(page):
    _wait(page, "typeof window.__almCommitShare === 'function'")
    page.evaluate("window.__almLoadCSV([{m1:'',sd1:'1',n1:'20',m2:'1',sd2:'1',n2:'20'}])")
    assert _rows(page) == []
    assert _rows(_reopen(page)) == []
