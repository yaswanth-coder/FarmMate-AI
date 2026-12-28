"""Set optional API credentials for the local FarmMate server only."""
from getpass import getpass
from pathlib import Path
import os
import re
import sys
import tempfile

ENV = Path(__file__).resolve().parent / "backend" / ".env"
SERVICES = {
    "GOOGLE_MAPS_API_KEY": "Google Maps API (Maps JS & Geocoding)",
    "GOOGLE_WEATHER_API_KEY": "Google Weather API (weather.googleapis.com)",
    "WEATHERAPI_KEY": "WeatherAPI.com",
    "GOOGLE_GEOCODING_API_KEY": "Google Geocoding API (weather search only)",
    "GEMINI_API_KEY": "Google Gemini API (AI assistant)",
    "DATA_GOV_API_KEY": "Data.gov.in AGMARKNET (market prices)",
}


def save_keys(path, updates):
    if not updates:
        return
    text = path.read_text(encoding="utf-8-sig") if path.exists() else ""
    for name, value in updates.items():
        if name not in SERVICES or not re.fullmatch(r"[a-zA-Z0-9_.-]{8,200}", value):
            raise ValueError("Use just the key, without quotes, spaces, a URL or the variable name.")
        line = f"{name}={value}"
        pattern = rf"(?m)^[ \t]*(?:export[ \t]+)?{name}[ \t]*=.*$"
        if re.search(pattern, text):
            text = re.sub(pattern, line, text)
        else:
            text += ("" if not text or text.endswith("\n") else "\n") + line + "\n"
    output = tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, prefix=".env.", delete=False
    )
    tmp = Path(output.name)
    try:
        with output:
            output.write(text)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    if not sys.stdin.isatty():
        raise SystemExit("Run python setup_apis.py in an interactive terminal.")
    print("Local FarmMate only. Input is hidden. Press Enter to leave a key unchanged.")
    updates = {}
    for name, label in SERVICES.items():
        value = getpass(label + " key: ").strip()
        if value:
            updates[name] = value
    try:
        save_keys(ENV, updates)
    except ValueError as exc:
        raise SystemExit(str(exc)) from None
    if updates:
        print("Saved to backend/.env. Restart FarmMate, then check Settings > Connections.")
    else:
        print("No changes made.")


if __name__ == "__main__":
    main()
