import os, subprocess, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
root = Path(__file__).resolve().parents[2]
os.chdir(root)
os.environ.update(TEMP=str(root/'.codex-scratch/fxA/tmp'), TMP=str(root/'.codex-scratch/fxA/tmp'), ALM_BASE_URL='http://127.0.0.1:8765')
log=root/'.codex-scratch/fxA'/sys.argv[1]
with log.open('w',encoding='utf-8') as f:
    result = subprocess.run(sys.argv[2:], stdout=f, stderr=subprocess.STDOUT)
print(log.read_text(encoding='utf-8',errors='replace')[-5000:])
sys.exit(result.returncode)
