# FarmMate AI

A local-first, mobile-friendly digital farm journal and agronomy workspace built with **Next.js (App Router, TypeScript)**, **FastAPI**, **SQLAlchemy**, **ONNX Runtime**, and **Google Cloud / Maps / Weather / Gemini** integrations.

![Desktop dashboard with live weather and open tasks](docs/screenshots/dashboard-1440.png)

> See [RELEASE.md](RELEASE.md) for deployment & phone installation notes, [BUILD_STATUS.md](BUILD_STATUS.md) for test coverage limits, and [THIRD_PARTY.md](THIRD_PARTY.md) for open-source attributions.

---

## Key Features

- **Farm & Field Mapping (`My farms`, `Satellite`)**
  - Interactive **Google Maps** (Roadmap + Hybrid Satellite, Google Geocoding & reverse geocoding) when `GOOGLE_MAPS_API_KEY` is configured, with automatic fallback to **Leaflet + OpenStreetMap + Sentinel-2 cloudless mosaic**.
  - Draw field boundaries directly on the map, enter `Length × width` or known area, import/export GeoJSON, and compute geodesic area and perimeter (`pyproj` / `@turf/area`).
- **Crop Doctor (`/doctor`)**
  - Hybrid leaf screening combining **local CPU ONNX (`MobileNetV3` · 15 PlantVillage classes for tomato, potato, and bell pepper with 2-view TTA)** and **Google Gemini multimodal screening** (`gemini-3.5-flash-lite` via `google-genai`, covering any crop).
  - Returns identified disease/issue, cause category, confidence score, symptom breakdown, **step-by-step cure & treatment guidance**, prevention tips, and follow-up field checks, plus offline photo queuing and **Re-analyze** support.
- **Weather & Fieldwork Advisory (`/weather`)**
  - Primary **Google Maps Platform Weather API** (`weather.googleapis.com`) with **WeatherAPI.com** and **Open-Meteo** fallbacks, 24-hour & 7-day forecasts, location search, and a **Fieldwork advisory** (spray-wind drift check, rain/irrigation hold, and heat/UV timing).
- **AI Assistant (`/copilot`)**
  - Field-scoped assistant powered by **Google Gemini (`google-genai` Interactions API)** (or local **Ollama**), supporting English, Telugu, Hindi, and Tamil, voice input/readout, and attached crop observation photos, plus offline keyword lookup across the last 100 field records.
- **Full Farm Operations & Reports**
  - Track crop cycles, tasks/calendar, soil tests, irrigation calculator, harvests, mandi prices & net return calculator (`data.gov.in` AGMARKNET), finance, inventory, machinery, livestock, MQTT sensor readings, community/marketplace/expert boards, seasonal reports, CSV export, and print-to-PDF.

---

## Live Testing & UI Screenshots

Verified end-to-end across desktop, tablet, and mobile viewports (see [connected-run.txt](docs/connected-run.txt) and [records-run.txt](docs/records-run.txt) for test execution logs).

### Sign-In & Onboarding
![Welcome and sign-in screen](docs/screenshots/signin.png)

### Field Boundary Mapping & Satellite Views
| Draw Field Boundary (Satellite) | Satellite Overview |
| --- | --- |
| ![Draw field polygon on satellite map](docs/screenshots/boundary.png) | ![Satellite overview of mapped field](docs/screenshots/satellite.png) |

### Crop Doctor & Seasonal Reports
| Crop Doctor Leaf Intake | Seasonal Reports & CSV Export |
| --- | --- |
| ![Crop Doctor upload and analysis screen](docs/screenshots/crop.png) | ![Seasonal reports and CSV export](docs/screenshots/reports.png) |

### Responsive Breakpoints (`768px` Tablet · `390px` & `360px` Mobile)
| Tablet (`768px`) | Mobile (`390px`) | Compact Mobile (`360px`) |
| --- | --- | --- |
| ![Tablet dashboard at 768px](docs/screenshots/dashboard-768.png) | ![Mobile dashboard at 390px](docs/screenshots/dashboard-390.png) | ![Compact mobile dashboard at 360px](docs/screenshots/dashboard-360.png) |

---

## Quick Start (Windows / macOS / Linux)

1. Install **64-bit Python 3.12 or 3.13** with `pip`.
2. On Windows, **double-click `Start-FarmMate.cmd`**, or run from PowerShell inside the project folder (`FarmMate-AI`):

```powershell
python start.py
```

On systems with the Python launcher, `py -3.12 start.py` or `py -3.13 start.py` also works (add `--no-browser` to skip opening the browser automatically).

The launcher automatically:
- Creates `.venv` and installs pinned packages from [backend/requirements.txt](backend/requirements.txt)
- Applies SQLite migrations (`alembic upgrade head`)
- Starts FastAPI on [http://127.0.0.1:8000](http://127.0.0.1:8000) serving the compiled Next.js static export (`frontend/out`)
- Exposes local API docs at [http://127.0.0.1:8000/api/docs](http://127.0.0.1:8000/api/docs)

For manual startup after the environment is set up:

```powershell
Set-Location backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

---

## First Visit Guide

1. **Create an account** with an email and a password of 10+ characters. In local testing without SMTP, verification links are written to `backend/private/mailbox.txt`.
2. **Add a farm** (`My farms` → `Add farm`): search a village/PIN, enter coordinates (`13.63, 79.42`), click the map, or tap **Use my location**.
3. **Add a field** using `Length × width`, `Draw field` (polygon), or `Area only`, then select it in the top header selector.
4. **Screen a leaf** in **Crop Doctor**: choose Gallery or Camera, pick a crop and symptom tags, and click **Analyze crop** (or **Save photo note** offline).
5. **Check Weather & AI Assistant** for local forecasts, spray-wind advisories, and field-scoped advice.
6. **Enable offline drafts** (trusted devices only) in **Profile**; drafts sync automatically on reconnect.

---

## Configuration (`backend/.env`)

Copy [backend/.env.example](backend/.env.example) to `backend/.env` (kept out of Git) or run `python setup_apis.py` from the project root and restart the server. Check **Profile → Connections** to confirm active integrations.

```powershell
if (!(Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
python setup_apis.py
```

| Capability | Environment Variable(s) | Notes |
| --- | --- | --- |
| **Maps & Geocoding** | `GOOGLE_MAPS_API_KEY` | Enables Google Maps (Roadmap + Hybrid Satellite) and Google Geocoding on farm/field maps. Requires Billing + Maps JavaScript API + Geocoding API on Google Cloud; falls back to Leaflet/OSM & Nominatim when unavailable. |
| **Weather Forecast** | `GOOGLE_WEATHER_API_KEY`, `WEATHERAPI_KEY`, `OPEN_METEO_API_KEY` | Uses Google Weather (`weather.googleapis.com`) first, then WeatherAPI.com, with automatic Open-Meteo fallback. |
| **Weather Search** | `GOOGLE_GEOCODING_API_KEY` | Optional server-side Google Geocoding specifically for `/weather` searches; falls back to Nominatim/coordinates when unset. |
| **Crop Doctor & AI Assistant** | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_VISION_MODEL` | Uses `google-genai` Interactions API (`gemini-3.5-flash-lite` default, `store=False`) for multi-crop leaf screening + cure plans and `/copilot` chat. Falls back to local ONNX (tomato/potato/pepper) or `OLLAMA_URL` / `OLLAMA_MODEL`. |
| **Market Prices** | `DATA_GOV_API_KEY` | Enables in-app AGMARKNET daily mandi reports from `data.gov.in`. Without it, `/market` provides direct links to AGMARKNET / e-NAM plus the Net return calculator and Price alerts. |
| **Sentinel-2 Imagery** | `SENTINEL_HUB_CLIENT_ID`, `SENTINEL_HUB_CLIENT_SECRET` | Copernicus Data Space OAuth credentials for dated RGB, NDVI, EVI, NDWI, and NDMI overlays. |
| **Custom Tiles** | `PUBLIC_SATELLITE_TILES`, `SATELLITE_ATTRIBUTION`, `MAP_AGENT`, `SEARCH_URL`, `REVERSE_URL` | Optional public XYZ tile template and custom Nominatim endpoint/User-Agent. |
| **Mail & Auth** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASSWORD`, `WEB_URL`, `HTTPS_ONLY`, `GOOGLE_CLIENT_ID`, `TWILIO_ACCOUNT`, `TWILIO_TOKEN`, `TWILIO_SERVICE` | Optional STARTTLS mail delivery, Google Sign-In, and Twilio Phone OTP. |
| **Expert Review & Sensors** | `REVIEWERS`, `MQTT_HOST`, `MQTT_USER`, `MQTT_PASSWORD` | Comma-separated reviewer emails for `/expert`, and TLS MQTT (port 8883) for `/sensors`. |

---

## Development & Verification

Frontend source lives in `frontend/` (Next.js 16, React 19, TypeScript, Tailwind CSS v4, Vitest). After editing frontend files, rebuild `frontend/out` before restarting the Python server:

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Run the backend test suite from `backend/`:

```powershell
Set-Location backend
..\.venv\Scripts\python.exe -m pytest -q
```

Run the full automated verification harness (frontend checks + backend `pytest` + Playwright browser journeys) from the project root:

```powershell
python verify.py
```

For live connected browser tests (requires an authorized sample leaf photo):

```powershell
$env:LEAF_SAMPLE = 'C:\path\to\test-leaf.jpg'
python verify.py --live
```

---

## PostgreSQL & PostGIS (Optional)

Run the containerized setup from the project root with Docker Desktop:

```powershell
if (!(Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
$env:POSTGRES_PASSWORD = python -c "import secrets; print(secrets.token_urlsafe(32))"
$env:FARM_PASSWORD = python -c "import secrets; print(secrets.token_urlsafe(32))"
docker compose up --build
```

To use an existing PostgreSQL/PostGIS database, set `DATABASE_URL` in `backend/.env` using the `postgresql+psycopg://` driver.

---

## Storage, Privacy & Troubleshooting

- **Local storage:** SQLite lives at `backend/private/farm.db` with private binary photo columns (`items.photo`), Argon2 password hashes, hashed session tickets, and owner-scoped queries. Keep `backend/.env` and `backend/private/` out of version control.
- **Stale UI after updates:** Bump/reload after rebuilding `frontend/out`; FarmMate's service worker (`frontend/public/sw.js`) evicts old caches automatically on activation.
- **Windows PowerShell `npm` script error:** Use `npm.cmd` instead of `npm` if script execution policy blocks `npm.ps1`.
- **Google Maps / Geocoding `REQUEST_DENIED`:** Ensure Billing, Maps JavaScript API, and Geocoding API are enabled on the Google Cloud project for your `GOOGLE_MAPS_API_KEY`; otherwise FarmMate falls back to Leaflet/OSM and Nominatim automatically.

