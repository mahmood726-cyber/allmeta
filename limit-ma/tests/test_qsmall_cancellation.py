"""Q.small rounding guard (P12 D6): runs the actual page engine and unchanged plus.js."""
import subprocess
from pathlib import Path


def test_qsmall_rounding_guard():
    script = Path(__file__).resolve().parent / 'qsmall-cancellation.cjs'
    result = subprocess.run(['node', str(script)], capture_output=True, text=True,
                            encoding='utf-8', timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr
    assert '5/5 checks passed' in result.stdout
