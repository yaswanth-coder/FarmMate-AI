# FarmMate AI release report

23 December 2026

[Open the public web app](https://farmmate-ai-fields.lovable.app/) · [Open the map](https://farmmate-ai-fields.lovable.app/farms) · [Manage the hosted source](https://lovable.dev/projects/33620823-db1e-499d-9e74-99c87168c58c)

**Use the published version for evaluation.** Lovable reports a public deployment. Its browser preview passed the mobile map checks. The live URL could not be reached independently from the restricted Windows test environment. A full production session and physical phone installation still need verification.

## Which version to use

The website uses TanStack Start, React and Supabase. The Windows package uses Next.js, FastAPI, SQLite or PostgreSQL/PostGIS, and a local ONNX screening model. The two versions have separate databases and sign-ins. No Windows data was uploaded. The ZIP contains the Windows version. The published code and migrations are in the linked Lovable project at revision `3320edd098c0b379b110d46da356e16d7a31e9bf`.

## Open on a phone

1. Open the public web app directly in Chrome on Android or Safari on iPhone.
2. On Android, use Chrome's menu and choose the install or home screen option. On iPhone, use Share, Add to Home Screen, Open as Web App and Add. Menu wording varies by device. This is a progressive web app with no store download.
3. Select **My farms**. In the public explorer, search for a village or enter coordinates such as `13.63,79.42`. Select **Satellite** to switch layers. Use **Draw boundary**, tap at least three corners and close the outline by tapping the first corner. The public explorer does not save changes.
4. For private records, sign in or create an account. In **Add farm**, select the correct location instead of leaving the default Hyderabad coordinates. After saving the farm, choose **Add field** and enter a length and width or draw a boundary in the field editor. Reopen it with **Edit / map**.

## Published version

| Area | Status | Evidence and limits |
| --- | --- | --- |
| Deployment | Implemented | Lovable confirmed public publication. Independent HTTPS testing was blocked by name resolution in the test environment. |
| App navigation | Tested | Static review found 19 registered routes and no missing literal navigation targets. This check did not exercise every page in production. |
| Regression suite | Tested | Lovable reported 18 passing tests for routing, calculations, polygon validation, CSV handling and preview worker restrictions. |
| Mobile map | Tested | Lovable's phone-width preview rendered EOX tiles, retained the viewport on layer switching and accepted a pin. The map was 422 pixels high without horizontal overflow. GPS and saved polygons on the public host still need a signed-in test. |
| Accounts, database and photos | Implemented | Read-only checks confirmed six owner-scoped tables with row security, a signup trigger, a private crop-image bucket and matching owner policies. A field must belong to a farm of the same owner. No live accounts or farm records were created during the schema checks. |
| Measurement | Tested | A read-only PostgreSQL check against the fields type returned 5,000 square metres, 1.2355 acres and 300 m perimeter for 100 × 50 m. A five-coordinate closed test ring retained its closure. No write or reload was performed on the published app. |
| Farm operations | Implemented | Farm and field forms, calendar, soil, irrigation, harvest, finance, equipment, inventory, livestock, watchlist, reminders, settings and CSV export are present. Full production data entry and export remain unverified. |
| Weather | Implemented | Uses Open-Meteo for selected coordinates. Before a location is chosen the app uses Hyderabad as a reference. A successful live forecast was not verified in this release. |
| Crop Doctor and copilot | In progress | Authenticated vision and text requests use the Lovable AI gateway. Live responses, quota and accuracy were not verified. AI output is advisory. Confirm crop issues with a qualified local adviser before treatment. |
| Official mandi prices | Blocked | A personal target watchlist is available. The hosted screen still needs to call the market adapter and display results. It also requires a Data.gov.in key. |
| Sentinel imagery analysis | Blocked | The basemap uses a 2024 mosaic. The hosted version still needs the observation and index workflow connected to Sentinel Hub. Credentials alone will not complete it. |
| Mobile installation and offline use | In progress | Manifest, both icons and worker registration are in the source. A public offline page and device-side form drafts are implemented. A full private offline journal and reliable automatic sync have not been demonstrated on the hosted app. |
| Remaining scope | In progress | English and Telugu are partially supported. Full Hindi, voice chat, automated alerts, detailed financial analytics, scheduled backups and end-to-end device checks remain incomplete on the website. |

Lovable editing credits ran out after the repairs. Further hosted changes need available build credits or edits in a supported development environment. No paid service was enabled.

## Windows package

| Check | Status | Result |
| --- | --- | --- |
| Frontend | Tested | Type checking, lint, seven Vitest tests and Next production export passed. The build generated 25 pages including framework pages. |
| Backend | Tested | 19 pytest tests passed using disposable SQLite. A Starlette test-client deprecation warning remains. The real CPU model returned 15 finite scores for a tensor test. This tests execution only. |
| Mobile and desktop | Tested | Chrome 159 with touch emulation checked all 23 app pages at 390 pixels and the dashboard at 360, 768 and 1440 pixels. No uncaught page errors were detected. |
| Location and measurement | Tested | Simulated GPS denial and approval, clear location, coordinate entry, fullscreen, drawing with taps, undo, redo, layer switching during tile outage, and reopening the saved boundary passed. Online place searches and real device GPS were not retested. |
| Storage and profiles | Tested | Registration, settings after reload, a test photo upload and result, service-worker activation, offline task entry, one-time reconnection sync, offline reload and account switching passed. No API responses were present in Cache Storage. Offline records use IndexedDB only on opted-in devices. |
| External providers | Blocked | The Windows test environment could not resolve external hosts. The Chrome test deliberately denied tile access and returned provider errors for weather and reverse lookup. It did not validate live data or a real crop diagnosis. |
| Installer and hosting | In progress | The existing Python launcher was inaccessible inside the test sandbox. The suite used an available Python 3.13 runtime with the project's installed packages. Fresh installation, Docker and PostgreSQL were not rerun in this release. |

## Setup and deployment

For Windows, extract the folder and run `Start-FarmMate.cmd` with Python 3.12 or 3.13 installed. Use [local API documentation](http://127.0.0.1:8000/api/docs) while the server runs. The public address above is the one to open on another device. The local loopback address belongs to the computer running the server.

To rerun the mobile checks after installing dependencies, make the Playwright Node package and Chromium available, then run `node tests/mobile.cjs` from the root. The script defaults to the project virtual environment. Optional `FARMMATE_TEST_PYTHON` and `BROWSER_BINARY` select installed executables. The script starts an isolated database on a free loopback port, closes the browser and server, and discards the test database.

For a separate Docker deployment of the Windows source, build the frontend first, use the supplied Dockerfile, supply persistent storage and a non-superuser PostgreSQL role with PostGIS available. The app reads `PORT` or uses 8000. Terminate TLS at the host, set `WEB_URL` to its HTTPS origin, set `HTTPS_ONLY=1`, configure SMTP and check `/api/health`. Back up the database before migration and restore into an isolated instance to test recovery. Never serve the private data directory or commit environment files.

## Provider requirements

- Configure `DATA_GOV_API_KEY` for [official mandi data](https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi). Configure `SENTINEL_HUB_CLIENT_ID` and `SENTINEL_HUB_CLIENT_SECRET` for the [Copernicus APIs](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Overview/Authentication.html). The Windows version contains adapters for these services. Store credentials only in backend settings.
- For a larger or commercial rollout, check [Open-Meteo terms](https://open-meteo.com/en/terms), [EOX licensing](https://maps.eox.at/), [OSM tile usage](https://operations.osmfoundation.org/policies/tiles/) and [Nominatim guidance](https://operations.osmfoundation.org/policies/nominatim/). The current maps and weather setup is intended for non-commercial evaluation.
- For the local map, `SEARCH_URL` and `REVERSE_URL` configure compatible search and reverse providers. A custom search URL without a reverse provider disables reverse lookup. The default address request rounds GPS coordinates to three decimal places. The saved pin keeps the original accuracy.
- See [README.md](README.md) for optional local integrations, hosting instructions and account recovery. [BUILD_STATUS.md](BUILD_STATUS.md) contains the earlier build's separate test record.
