"""Repeatable checks for a checkout. Stop running local servers before use."""

import sys, os, shutil, subprocess
from start import bootstrap, ROOT, BACK

py = bootstrap()
front = ROOT / "frontend"


def run(*args, cwd=ROOT):
    print("Running", " ".join(map(str, args)), flush=True)
    subprocess.run(args, cwd=cwd, check=True)


live = "--live" in sys.argv
npm = shutil.which("npm")
if not live:
    if not npm:
        sys.exit("Install Node.js 24 and npm for verification.")
    run(npm, "ci", "--no-audit", "--no-fund", cwd=front)
    run(npm, "run", "lint", cwd=front)
    run(npm, "run", "typecheck", cwd=front)
    run(npm, "test", cwd=front)
    run(npm, "run", "build", cwd=front)
    run(py, "-m", "pytest", "-q", cwd=BACK)
run(py, "-m", "pip", "install", "playwright==1.62.0")
if not os.environ.get("BROWSER_BINARY"):
    run(py, "-m", "playwright", "install", "chromium")
if live:
    if not os.getenv("LEAF_SAMPLE"):
        sys.exit("Set LEAF_SAMPLE to an authorized test leaf image path.")
    run(py, "tests/browser.py", "--live")
else:
    run(py, "tests/browser.py", "--dev")
    run(py, "tests/browser.py")
    run(py, "tests/browser.py", "--records")
print("All requested checks passed.")
