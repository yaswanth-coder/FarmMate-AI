"""Local launcher. No system-wide Python packages or Node installation needed."""

from pathlib import Path
import hashlib
import os
import subprocess
import sys
import time
import webbrowser
import venv
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
BACK = ROOT / "backend"
ENV = ROOT / ".venv"
PY = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
SITE = "http://127.0.0.1:8000"


def bootstrap():
    if sys.version_info[:2] not in [(3, 12), (3, 13)]:
        raise SystemExit("Install 64-bit Python 3.12 or 3.13 and retry.")
    if not PY.exists():
        print("Setting up the FarmMate Python environment...", flush=True)
        venv.create(ENV, with_pip=True)
    req = BACK / "requirements.txt"
    sig = hashlib.sha256(req.read_bytes()).hexdigest()
    stamp = ENV / "farmmate-deps"
    if not stamp.exists() or stamp.read_text() != sig:
        print("Installing packages. This needs internet on first use.", flush=True)
        subprocess.run([str(PY), "-m", "pip", "install", "-r", str(req)], check=True)
        stamp.write_text(sig)
    return str(PY)


def launch():
    py = bootstrap()
    if not (ROOT / "frontend/out/index.html").is_file():
        raise SystemExit(
            "Missing built frontend. Run npm ci and npm run build in frontend."
        )
    subprocess.run([py, "-m", "alembic", "upgrade", "head"], cwd=BACK, check=True)
    print(
        "Open "
        + SITE
        + " in your browser. Keep this window open. Press Ctrl+C to stop.",
        flush=True,
    )
    server = subprocess.Popen(
        [py, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000"],
        cwd=BACK,
    )
    try:
        for _ in range(90):
            if server.poll() is not None:
                raise SystemExit(server.returncode)
            try:
                with urlopen(SITE + "/api/config", timeout=1) as response:
                    if response.status == 200:
                        if "--no-browser" not in sys.argv:
                            webbrowser.open(SITE)
                        break
            except OSError:
                time.sleep(0.5)
        raise SystemExit(server.wait())
    except KeyboardInterrupt:
        print("Closing FarmMate...")
    finally:
        if server.poll() is None:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    launch()
