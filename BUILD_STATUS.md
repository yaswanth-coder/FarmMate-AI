# FarmMate AI | 19 December 2026

**Local build with verified core workflows.** This is a standalone project. The workspace contained the prompt but no existing app checkout. No remote project, account, production database or deployment was changed. No diagnosis of the unavailable Lovable source is claimed.

## Start and verify

Run `py -3.12 start.py` or double-click Start-FarmMate.cmd on Windows. The local URL is [http://127.0.0.1:8000](http://127.0.0.1:8000) while the launcher runs. Use [README.md](README.md) for PowerShell, migrations, optional integrations and storage. Read [THIRD_PARTY.md](THIRD_PARTY.md) for data sources.

The build machine ran Linux, Python 3.12, Node 24, npm 11 and headless Chromium. Verification used disposable identities, synthetic permissions and a public test leaf. Screenshots are examples and do not show an actual farmer's private records. **PASS** is limited to the check in that row. **BLOCKED** identifies a missing dependency. **NOT TESTED** includes incomplete scope and untested behavior. **FAIL** means a reproduced issue remains.

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Clean frontend install | PASS | npm ci from package-lock.json, then npm run lint and npm run typecheck. npm emitted a proxy setting warning and an ESLint 9 deprecation notice. |
| Frontend tests and build | PASS | npm test ran 7 Vitest tests. npm run build generated 25 Next pages including the app's 23 destinations and framework pages. |
| Python setup | PASS | Fresh virtual environment, pip install -r requirements.txt, Alembic upgrade head on SQLite, then python -m pytest -q. 15 tests passed. One Starlette HTTP test-client deprecation warning remains. |
| Development | PASS | python tests/browser.py --dev. Registered, created farm, used dimensions, drew and reopened a field and saved a task through the Next dev server on 3000. |
| Built application | PASS | python verify.py with BROWSER_BINARY pointing at a compatible Chromium. The production harness uses 8000. It checks every listed route, verifies offline creation and signs in as two users. In fixture mode the weather response is deliberately HTTP 503 to exercise the outage state. The image tile fixtures are confined to tests. |
| Live services | PASS | [Connected-run log](docs/connected-run.txt). Actual searches, actual map and satellite tiles, two Open-Meteo coordinates and a real ONNX inference. The environment's Chromium build could not independently trust its proxy certificate. A separate verification run used the test harness to return the real tile bytes fetched with system TLS checks. The delivered app uses ordinary browser requests. No TLS exception ships. |
| PostgreSQL | PASS | Fresh PostgreSQL 17.12 with PostGIS 3.5, SQL role initialization, migration and tests/postgis.py with FARMMATE_DISPOSABLE_DB=1. Separate accounts saw two rows each through the API and unfiltered SQL. The unscoped app role saw zero. PostGIS independently returned 6154.5360 m² for the test triangle. The accepted pyproj area tolerance was 0.1 m². |
| Desktop launcher | PASS | Local start.py --no-browser, migration and HTTP 200 for home, config and doctor. [Clean extraction test](docs/package-check.txt) also registered a disposable account and ran an ONNX scan from the extracted application. A pip download check resolved Windows CPython 3.12 x64 wheels for the requirements. |
| Windows, phone, Compose and CI runners | NOT TESTED | Execute Start-FarmMate.cmd in a clean Windows user profile, open on a real mobile device over HTTPS and run Docker Compose and hosted CI under authorized conditions. PowerShell, Docker and physical phones were absent here. The Compose image uses PostgreSQL 16. |
| Browser widths | PASS | Dashboard at [360](docs/screenshots/dashboard-360.png), [390](docs/screenshots/dashboard-390.png), [768](docs/screenshots/dashboard-768.png) and [1440](docs/screenshots/dashboard-1440.png) CSS pixels without horizontal overflow. This does not certify all dialogs or operating systems. |

## Journey and coverage

| Surface | Status | Demonstrated behavior or next step |
| --- | --- | --- |
| Sign-in, recovery and account switching | PASS | [Account screen](docs/screenshots/signin.png). Two registrations, login, logout, verification and password recovery in private mailbox. Old session rejected after reset. Foreign read, change, delete, attachment and analysis attempts rejected. |
| Settings /settings | PASS | Save, cancel, empty name rejection, persistence after reload, offline preference and language value. |
| Additional settings | NOT TESTED | Exercise every theme, profile photo, accessibility setting, session revocation and account removal on each supported browser. Retention is manual deletion. A custom retention interval and full third-party-account deletion UI remain incomplete. |
| Location /farms | PASS | Search Tirupati and Sangareddy in the same form. One marker and updated address each time. Search coordinates and save. Playwright granted and denied one-time GPS permission. |
| Field drawing /farms and /satellite | PASS | [Drawing](docs/screenshots/boundary.png), [map](docs/screenshots/satellite.png). Four points remained after layer switch, save and reopen. Both providers supplied actual visible tiles. A 100 × 50 m field reopens with its dimensions. 5,000 m², 0.5 ha, 1.2355 acres and 300 m perimeter verified. Direct area has no made-up sides. Duplicate points, out-of-range coordinates and crossing polygons rejected. |
| Additional mapping | NOT TESTED | Field-test live GPS corners, large boundaries, edit, undo, redo, GeoJSON round trip and full-screen resize on phones. Hybrid labels need a licensed provider. The basemap is a dated mosaic. |
| Photo intake /doctor | PASS | [Crop Doctor](docs/screenshots/crop.png). Remove and reselect, private save, actual CPU ONNX inference, reopen linked to the selected field, task linked to same field. The known tomato example returned a possible healthy-tomato match. Corrupt image rejection, ambiguous image fallback, retry without a duplicate, authorization and simulated analysis failure checked. |
| Crop reliability and care | NOT TESTED | No independent field validation. Three crop categories, 15 labels. Image quality checks cannot rule out all unrelated photos. Only two possible matches have linked general prevention guidance. No chemical label matching or biological treatment database. Follow-up photos can be saved as separate records. Confirm locally before any treatment. |
| Weather /weather | PASS | Current forecast, date and place in the dashboard. Hourly and daily views opened. Simulated timeout, stale cached response and quota failure checked in Python. Fieldwork prompts use local heuristics. No official emergency alerts. |
| Dated vegetation analysis /satellite | BLOCKED | Set both Copernicus OAuth variables. Check catalog, RGB, NDVI, EVI, NDWI, NDMI, coverage and comparison against an independent field scene. The automated no-results and fully obscured scene checks only validate fallbacks. Index values use an 8-bit grid. Automatic inspection zones are unfinished. |
| Daily mandi reports /market | BLOCKED | Configure DATA_GOV_API_KEY. Compare min, modal, max, grade, units and report date against an official record. The UI exposes up to 100 results and matching watch targets. Full market history and automatic price alerts remain incomplete. |
| Calculator /market and irrigation | PASS | ₹2,500 per quintal, 400 kg and ₹800 costs give ₹9,200. 1,000 m² at 5 mm gives 5,000 litres. Excess effective rain clips the result to zero. Flow is required for minutes. |
| Home / and tasks /tasks | PASS | Dashboard, field selection, field-specific photo and task lists, reload, private account switch and reconnect. Monthly due-date tests cover leap years. |
| Journal forms /season, /soil, /irrigation, /harvest, /finance, /inventory, /equipment, /livestock and /sensors | PASS | The [records harness](docs/records-run.txt) creates one of each via sidebar and forms, plus note, task and price target. Read-back and CSV content checked. These modules use a shared validated editor. |
| Advanced record management | NOT TESTED | Validate all optional values, recurring task lifecycle, pH trend, stock reconciliation, equipment schedules and animal histories with field data. Crop suitability ranking, an inventory movement ledger and agronomic predictions remain unfinished. |
| Reports /reports | PASS | Date and season filtering available. Tests separate projected yield from actual harvest and sales. [Seasonal report](docs/screenshots/reports.png) and downloaded Unicode CSV with Telugu text checked. API paging verified over 512 private records. Totals currently aggregate fetched pages on the client. |
| Additional reporting | NOT TESTED | Test print-to-PDF, JSON export completeness and larger multi-season exports. Implement server aggregates before scaling to large accounts. |
| Field journal assistant /copilot | PASS | English and Telugu questions returned only selected-field tasks in Python tests. This fallback searches recent entries, up to 100 field records. It cannot change records. |
| Optional generative assistant | BLOCKED | Configure OLLAMA_URL and an installed OLLAMA_MODEL. Verify consent, image support, model failure and language. The server passes a limited selection of recent records. Verify dictation, speech and interruption on a supported device. |
| Community /community and /listing | PASS | Creation, re-confirmed edits and withdrawal passed through the browser for posts and listings. The community reaction also passed. Owner-only withdrawal was checked in the API. The disposable database prevents any test listing from reaching a real person. |
| Expert help /expert | BLOCKED | Add an authorized verified email to REVIEWERS. Test submission, review and response from a separate account. Without it use the private note action. Government links are reference links. |
| Sensor ingestion | PASS | Tested the telemetry handler with an authenticated synthetic payload. Rejected incorrect token and invalid battery. Manual sensor record saved. |
| Physical telemetry | BLOCKED | Configure TLS MQTT credentials, broker ACLs and a paired device. Test dropouts, reconnect, timestamps and measurements. Equipment control is intentionally unavailable. |
| Notifications /notifications and external identity | BLOCKED | In-app alerts run locally. Verify Google client, Twilio Verify, STARTTLS and notification permission separately. Browser notices run while open in a fixed daytime window. Scheduled background delivery and custom quiet hours are unfinished. |
| Offline tasks | PASS | A new task queued while Chromium was offline, synced once on reconnect and was absent from the second account. Duplicate writes and version conflict are covered by API tests. |
| Offline and language coverage | NOT TESTED | Verify cold offline launch, multiple pending uploads, conflict recovery, keyboard and touch on devices. Translations cover navigation and selected controls in Telugu, Hindi and Tamil. Detailed forms, reports, messages and many domain labels remain in English. |

## Defects encountered and regression checks

- The development build refreshed repeatedly while a farm dialog was being used. Restricted Tailwind discovery to source folders and used direct navigation while developing. The dev and export journeys now reopen the editor.
- Reloading the photo route lost the field selection. Session-scoped selection is now keyed by account, checked against owned records and cleared on sign-out. Browser tests assert the saved task and photo parent IDs after reload.
- Rapidly closing the map during a zoom raised a detached Leaflet layer error. Stop movement before teardown and disable animated view changes on this map. The full browser journey was repeated with page-error collection and passed.
- Initial public visits made an unnecessary unauthorized request. Configuration now indicates a session cookie may exist. All private APIs still check the server session.
- The first headless map run hit a certificate problem on this machine. Actual tile bytes were checked again through a TLS-validating test-only transport. Recheck the standard direct path on the target phone or Windows browser.

## Resume point

First run `py -3.12 verify.py` on Windows, then run `py -3.12 verify.py --live` with an authorized LEAF_SAMPLE. Confirm direct tile rendering and real camera capture. Configure Copernicus and Data.gov.in in backend/.env to run the outstanding live comparisons. Check physical-device offline behavior before using the journal as the only copy of farm data. Keep credentials outside the project archive.
