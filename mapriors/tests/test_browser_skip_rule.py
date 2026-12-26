"""Codex review of #784: only a browser that is not installed is skipped; any other launch failure must fail the test."""
import importlib.util
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("grid", Path(__file__).with_name("test_metrics_grid_browsers.py"))
grid = importlib.util.module_from_spec(spec)
spec.loader.exec_module(grid)


class FakePW:
    def __init__(self, msg):
        self.msg = msg
        self.chromium = self

    def sync_playwright(self):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def launch(self, **kw):
        raise RuntimeError(self.msg)


def outcome(msg):
    try:
        grid.test_metrics_grid_has_no_overlap("chrome", FakePW(msg), "http://127.0.0.1:1")
    except pytest.skip.Exception:
        return "skip"
    except RuntimeError:
        return "fail"


def test_only_a_missing_browser_is_skipped():
    assert outcome("BrowserType.launch: Chromium distribution 'chrome' is not found at C:/x/chrome.exe") == "skip"
    assert outcome("BrowserType.launch: Executable doesn't exist at /x/pw_run.sh") == "skip"
    assert outcome("EACCES: permission denied, mkdtemp 'C:/Temp/playwright'") == "fail"
