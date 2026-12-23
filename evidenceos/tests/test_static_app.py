"""Static app checks for EvidenceOS."""

from pathlib import Path


APP_DIR = Path(__file__).resolve().parents[1]
INDEX = APP_DIR / "index.html"
APP_JS = APP_DIR / "app.js"
STYLES = APP_DIR / "styles.css"
REPORT = APP_DIR / "data" / "report.json"


def test_app_files_exist():
    assert INDEX.is_file()
    assert APP_JS.is_file()
    assert STYLES.is_file()
    assert REPORT.is_file()


def test_index_has_security_and_dashboard_hooks():
    html = INDEX.read_text(encoding="utf-8")
    assert 'http-equiv="Content-Security-Policy"' in html
    assert 'id="workspace"' in html
    assert "./data/report.json" in html
    assert "./app.js" in html
    assert "<template" in html


def test_dashboard_has_update_gate_and_receipt_surface():
    html = INDEX.read_text(encoding="utf-8")
    assert "Update gate" in html
    assert "TruthCert draft receipt" in html
    assert "Static vs dynamic disclosure" in html
    assert "Trial view" in html
    assert "Publication view" in html


def test_every_report_has_an_equal_script_copy():
    """file:// cannot fetch() the JSON reports; app.js reads data/<name>-data.js there instead.

    scripts/build_report.py writes each copy, and every copy must equal its JSON report.
    """
    import json

    reports = sorted((APP_DIR / "data").glob("report*.json"))
    assert REPORT in reports and len(reports) >= 2, "expected the demo report and at least one topic report"
    prefix = "window.EVIDENCEOS_REPORT = "
    for report in reports:
        copy = report.with_name(report.stem + "-data.js")
        assert copy.is_file(), f"{copy.name} is missing"
        text = copy.read_text(encoding="utf-8")
        body = text[text.index(prefix) + len(prefix):].rstrip().rstrip(";")
        assert json.loads(body) == json.loads(report.read_text(encoding="utf-8")), f"{copy.name} drifted from {report.name}"


def test_file_page_opens_the_named_report_not_always_the_demo():
    js = APP_JS.read_text(encoding="utf-8")
    assert 'location.protocol === "file:"' in js
    assert 'loadReportScript(slug ? `report-${slug}` : "report")' in js
