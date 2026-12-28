// Run from repo root with Node 24, Playwright, installed web build and Python dependencies.
const { chromium } = require("playwright");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const net = require("node:net");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evidence = path.resolve("test-results");
const python =
  process.env.FARMMATE_TEST_PYTHON ||
  path.resolve(
    process.platform === "win32"
      ? ".venv/Scripts/python.exe"
      : ".venv/bin/python",
  );

async function test() {
  fs.mkdirSync(evidence, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "farmmate-test-"));
  const portFinder = net.createServer().listen(0, "127.0.0.1");
  await once(portFinder, "listening");
  const port = portFinder.address().port;
  portFinder.close();
  const url = "http://127.0.0.1:" + port;
  const options = {
    cwd: path.resolve("backend"),
    stdio: "inherit",
    windowsHide: true,
    env: {
      ...process.env,
      FM_DATA: dir,
      DATABASE_URL: "sqlite:///" + path.join(dir, "browser.sqlite"),
      WEB_URL: url,
      HTTPS_ONLY: "0",
      SMTP_HOST: "",
      MQTT_HOST: "",
      GOOGLE_CLIENT_ID: "",
      WEATHERAPI_KEY: "",
      GOOGLE_WEATHER_API_KEY: "",
      GOOGLE_MAPS_API_KEY: "",
      GOOGLE_GEOCODING_API_KEY: "ui-test-only",
      REVIEWERS: "",
      GEMINI_API_KEY: "",
      OLLAMA_URL: "",
      TWILIO_SERVICE: "",
    },
  };
  let b, p, server;
  const issues = [];
  try {
    execFileSync(python, ["-m", "alembic", "upgrade", "head"], options);
    server = spawn(
      python,
      [
        "-m",
        "uvicorn",
        "main:app",
        "--port",
        String(port),
        "--host",
        "127.0.0.1",
        "--log-level",
        "warning",
      ],
      options,
    );
    for (let n = 0; n < 50; n++) {
      if ((await fetch(url + "/api/health").catch(() => null))?.ok) break;
      if (server.exitCode !== null || n === 49)
        throw Error("Disposable database failed to start");
      await sleep(300);
    }
    b = await chromium.launch({
      headless: true,
      executablePath: process.env.BROWSER_BINARY || undefined,
    });
    const ctx = await b.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    p = await ctx.newPage();
    p.setDefaultTimeout(7000);
    p.on("pageerror", (err) => issues.push(err.message));
    p.on("response", (r) => {
      if (
        r.status() >= 400 &&
        !r.url().includes("/api/weather") &&
        !r.url().includes("/api/location/reverse")
      )
        console.log("HTTP", r.status(), r.url().split("?")[0]);
    });
    // Deliberate external outage, no fake data or tiles.
    await p.route("https://**/*", (r) => r.abort("internetdisconnected"));
    await p.route("**/api/weather?*", (r) =>
      r.fulfill({ status: 503, json: { detail: "Test weather outage" } }),
    );
    await p.route("**/api/location/reverse?*", (r) =>
      r.fulfill({ status: 503, json: { detail: "Test geocoding outage" } }),
    );
    const button = (name) =>
      p
        .getByRole("button", { name, exact: true })
        .filter({ visible: true })
        .first();
    const click = async (name) => button(name).click();
    const input = (name) => p.getByLabel(name, { exact: true }).first();
    const fill = async (name, value) => input(name).fill(value);
    const close = async () => p.locator(".modal").waitFor({ state: "hidden" });
    const shot = async (name) =>
      p.screenshot({
        path: path.join(evidence, name + ".png"),
        animations: "disabled",
      });
    const checkWidth = async (name) =>
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            [...document.querySelectorAll(".modal")].every(
              (el) => el.scrollWidth <= el.clientWidth + 2,
            ),
        ),
        "Overflow on " + name,
      );
    const records = async () =>
      (await p.request.get(url + "/api/records")).json();
    async function register(name) {
      await click("Create account");
      await fill("Your name", name);
      await fill("Email address", name + "@example.org");
      await fill("Password", "TemporaryExample981");
      await click("Create my account");
      await button("Add farm").waitFor();
    }
    await p.goto(url);
    await button("Create account").waitFor();
    await checkWidth("auth");
    await shot("phone-auth");
    await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, {
      timeout: 12000,
    });
    assert.equal(
      (await (await p.request.get(url + "/manifest.webmanifest")).json())
        .display,
      "standalone",
    );
    for (const icon of [192, 512])
      assert.equal(
        (await p.request.get(url + "/seed-" + icon + ".png")).status(),
        200,
      );
    console.log("PWA manifest, public icons and active service worker OK");
    await register("Asha");
    await click("Add farm");
    await fill("Farm name", "Qa Farm");
    const map = p.locator(".leaflet-container").first();
    await map.waitFor();
    await checkWidth("add farm");
    await ctx.grantPermissions([], { origin: url });
    await click("Use my location");
    await p.getByText("Permission denied.", { exact: false }).first().waitFor();
    await ctx.setGeolocation({ latitude: 13.6, longitude: 79.4, accuracy: 7 });
    await ctx.grantPermissions(["geolocation"], { origin: url });
    await click("Use my location");
    await p.getByText("Accuracy ±7 m", { exact: false }).first().waitFor();
    await click("Clear location");
    assert.equal(await input("Village / district").inputValue(), "");
    await fill("Search location", "13.63,79.42");
    await click("Search");
    await p.locator(".map-pin").waitFor();
    await click("Save farm");
    await close();
    assert.deepEqual(
      (await records()).find((r) => r.kind === "farm").data.pin,
      [79.42, 13.63],
    );
    console.log(
      "Phone GPS denial, grant, clear, coordinates and farm persistence OK",
    );
    await click("Add field");
    await fill("Field name", "Plot");
    await click("Draw field");
    await map.waitFor();
    await checkWidth("draw field");
    await click("Fullscreen");
    await button("Exit fullscreen").waitFor();
    await click("Exit fullscreen");
    await map.scrollIntoViewIfNeeded();
    for (const [x, y] of [
      [100, 115],
      [230, 115],
      [230, 201],
      [100, 201],
    ])
      await map.tap({ position: { x, y } });
    const count = async (n) =>
      assert.equal(await p.locator(".vertex").count(), n);
    await count(4);
    await click("Undo");
    await count(3);
    await click("Redo");
    await count(4);
    await p
      .locator(".mapTools")
      .getByText("Satellite", { exact: true })
      .click();
    await count(4);
    await button("Retry map").waitFor();
    await checkWidth("satellite");
    assert(
      await p
        .locator(".mapTools button")
        .evaluateAll((nodes) =>
          nodes.every((el) => el.scrollWidth <= el.clientWidth + 1),
        ),
      "Map controls overlap",
    );
    assert(
      !(
        await p.locator(".leaflet-control-attribution").first().innerText()
      ).includes("OpenStreetMap contributors"),
    );
    await p.locator(".toast").waitFor({ state: "hidden" });
    await shot("phone-field");
    await click("Save field");
    await close();
    const field = (await records()).find((r) => r.kind === "field");
    assert.equal(field.data.points.length, 4);
    assert(field.data.area > 0 && field.data.perimeter > 0);
    assert.equal(await input("Farm or field").inputValue(), field.id);
    await p.goto(url + "/farms/");
    await click("Edit Plot");
    await p.locator(".vertex").first().waitFor();
    await count(4);
    await click("Cancel");
    await close();
    console.log(
      "Touch drawing, fullscreen, undo/redo, layer switch during outage and boundary round trip OK",
    );
    await p.goto(url + "/doctor/");
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles(path.resolve("frontend/public/seed-192.png"));
    await click("Analyze crop");
    await p
      .getByText("local ONNX", { exact: false })
      .first()
      .waitFor({ timeout: 20000 });
    assert(
      (await records()).some(
        (r) => r.kind === "observation" && r.data.analysis,
      ),
    );
    console.log(
      "Photo pipeline saved a test image and result. No crop diagnosis validated.",
    );
    // Browser fixtures validate the signed-in search UI without sending any API credentials.
    await p.route("**/api/weather/locations", (r) =>
      r.fulfill({json:[{name:"Test village, Chennai",pin:[80.27,13.08],placeId:"test-place"}]}));
    await p.route("**/api/weather/forecast", (r) =>
      r.fulfill({json:{
        source:"WeatherAPI.com",timezone:"Asia/Kolkata",checked:Date.now()/1000,
        current:{time:"2026-12-28T10:15",condition:"Sunny",temperature_2m:29,apparent_temperature:30,relative_humidity_2m:72,wind_speed_10m:11,precipitation:0},
        hourly:{time:["2026-12-28T11:00"],temperature_2m:[30],precipitation_probability:[0]},
        daily:{time:["2026-12-28","2026-12-29","2026-12-30"],temperature_2m_max:[31,30,29],temperature_2m_min:[22,21,22],precipitation_probability_max:[10,5,0],precipitation_sum:[1,0,0],uv_index_max:[4,5,null]}
      }}));
    await p.goto(url + "/weather/");
    await fill("Village, PIN code or coordinates","600001");
    await click("Search Google Maps");
    await click("Test village, Chennai");
    await p.getByText("3-day forecast",{exact:true}).waitFor();
    const mapsHref=await p.getByRole("link",{name:"Open in Google Maps"}).getAttribute("href");
    assert.equal(new URL(mapsHref).searchParams.get("query_place_id"),"test-place");
    await checkWidth("Weather search");
    await shot("weather-search");
    await click("Reset to farm");
    await p.getByText("Test weather outage",{exact:false}).first().waitFor();
    assert.equal(await p.getByText("Test village, Chennai").count(),0);
    console.log("Weather search, forecast, Maps link and reset verified with browser fixtures.");
    await p.goto(url + "/settings/");
    await fill("Name", "Asha Test");
    await p.locator("[name=offline]").check();
    await click("Save");
    await p.getByText("Save ✓", { exact: true }).waitFor();
    await p.reload();
    await input("Name").waitFor();
    assert.equal(await input("Name").inputValue(), "Asha Test");
    for (const route of [
      "",
      "farms",
      "satellite",
      "weather",
      "doctor",
      "tasks",
      "season",
      "soil",
      "irrigation",
      "harvest",
      "market",
      "finance",
      "inventory",
      "equipment",
      "livestock",
      "sensors",
      "reports",
      "copilot",
      "community",
      "listing",
      "expert",
      "settings",
      "notifications",
    ]) {
      await p.goto(url + "/" + (route ? route + "/" : ""));
      await p.locator(".main main").waitFor();
      await checkWidth(route);
    }
    console.log("Settings persistence and all 23 pages at 390 px OK");
    await p.goto(url);
    await p.locator(".dash").waitFor();
    for (const width of [360, 768, 1440]) {
      await p.setViewportSize({ width, height: 860 });
      await checkWidth("home " + width);
      await shot("dashboard-" + width);
    }
    await ctx.setOffline(true);
    await p.getByText("Offline · ", { exact: false }).first().waitFor();
    await click("Add task");
    await fill("Name", "Queued watering");
    await click("Save task");
    await close();
    await p
      .getByText("pending · reconnect", { exact: false })
      .first()
      .waitFor();
    await ctx.setOffline(false);
    await p
      .locator(".entry")
      .filter({ hasText: "Queued watering" })
      .first()
      .waitFor();
    assert.equal(
      (await records()).filter((r) => r.data.name === "Queued watering").length,
      1,
    );
    const cached = await p.evaluate(async () =>
      (
        await Promise.all(
          (await caches.keys()).map(async (k) =>
            (await (await caches.open(k)).keys()).map(
              (r) => new URL(r.url).pathname,
            ),
          ),
        )
      ).flat(),
    );
    assert(!cached.some((v) => v.startsWith("/api/")));
    await ctx.setOffline(true);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.locator(".dash").waitFor();
    await p.getByText("Queued watering", { exact: false }).first().waitFor();
    await ctx.setOffline(false);
    await p
      .getByText("Offline · ", { exact: false })
      .first()
      .waitFor({ state: "hidden" });
    await click("Sign out");
    await button("Create account").waitFor();
    await register("Ravi");
    assert.deepEqual(await records(), []);
    assert(
      !(await p
        .locator("body")
        .innerText()
        .then((t) => t.includes("Queued watering"))),
    );
    assert.deepEqual(issues, []);
    console.log(
      "Offline task, reconnect, no cached API responses and separate accounts OK",
    );
  } catch (e) {
    if (p) {
      await p
        .screenshot({ path: path.join(evidence, "qa-failure.png") })
        .catch(() => {});
      console.error(
        (
          await p
            .locator("body")
            .innerText()
            .catch(() => "")
        ).slice(-550),
        issues,
      );
    }
    throw e;
  } finally {
    if (b) await b.close();
    if (server && server.exitCode === null) {
      const finished = once(server, "exit");
      server.kill();
      await finished;
    }
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
