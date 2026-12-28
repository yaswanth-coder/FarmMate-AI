"""Disposable Playwright journey. Run from repository root after building."""

import os, sys, tempfile, shutil, time, subprocess, json
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect
from PIL import Image

base = Path(__file__).resolve().parents[1]
dev = "--dev" in sys.argv
live = "--live" in sys.argv
root = "http://127.0.0.1:" + ("3000" if dev else "8000")
evidence = base / ("test-dev" if dev else "test-results")
if "--records" in sys.argv:
    evidence = base / "test-journal"
evidence.mkdir(exist_ok=True)


def check(p, photo):
    p.set_default_timeout(23000)
    problems = []
    p.on("pageerror", lambda e: problems.append(e.stack or str(e)))
    p.on(
        "console",
        lambda m: print("CONSOLE", m.text[:150]) if m.type == "error" else None,
    )
    p.on(
        "response",
        lambda r: print("HTTP", r.status, r.url[:125]) if r.status >= 400 else None,
    )

    def btn(s):
        return p.get_by_role("button", name=s, exact=True).first

    def inp(s):
        return p.get_by_label(s, exact=True).first

    def do(s):
        btn(s).click()

    def shot(n):
        p.wait_for_timeout(420)
        p.screenshot(path=evidence / (n + ".png"), animations="disabled")

    def goto(s):
        p.goto(root + s, wait_until="domcontentloaded", timeout=60000)

    def noModal():
        p.locator(".modal").wait_for(state="hidden")

    goto("/")
    btn("Create account").wait_for(timeout=40000)
    shot("signin")
    do("Create account")
    inp("Your name").fill("Asha")
    inp("Email address").fill("farmer-example@example.org")
    inp("Password").fill("Example-Pass_129")
    do("Create my account")
    btn("Add farm").wait_for()
    if "--records" in sys.argv:
        from journal import exercise

        exercise(p, root, shot)
        assert not problems, problems
        return
    shot("welcome")
    do("Add farm")
    inp("Farm name").fill("Mango Grove")
    p.locator(".leaflet-container").wait_for()
    # Synthetic permissions use Playwright's isolated context, never the host GPS.
    if not dev:
        p.context.grant_permissions([], origin=root)
        do("Use my location")
        p.get_by_text("Permission denied.", exact=False).wait_for()
        p.context.set_geolocation({"latitude": 13.6, "longitude": 79.4, "accuracy": 7})
        p.context.grant_permissions(["geolocation"], origin=root)
        do("Use my location")
        p.get_by_text("Accuracy ±7 m", exact=False).wait_for()
        print("Simulated GPS allow and deny passed")
    if live:
        for q in ["Tirupati", "Sangareddy"]:
            inp("Search location").fill(q)
            do("Search")
            p.locator(".result").first.wait_for(timeout=30000)
            p.locator(".result").first.click()
            assert q in inp("Village / district").input_value()
            p.wait_for_timeout(500)
            assert p.locator(".map-pin").count() == 1
            print("Found", q, p.locator(".mapWrap .between small").inner_text())
    inp("Search location").fill("13.63,79.42")
    do("Search")
    do("Save farm")
    noModal()
    do("Add field")
    inp("Field name").fill("North plot")
    inp("Length").fill("100")
    inp("Width").fill("50")
    inp("Crop").fill("Tomato")
    do("Save field")
    noModal()
    inp("Farm or field").select_option(index=2)
    p.reload()
    btn("Add field").wait_for()
    inp("Farm or field").select_option(index=2)
    p.get_by_role("button", name="My farms", exact=True).first.click()
    p.get_by_text("North plot", exact=False).last.wait_for()
    do("Edit North plot")
    expect(inp("Length")).to_have_value("100")
    do("Cancel")
    do("Add field")
    inp("Field name").fill("West field")
    do("Draw field")
    m = p.locator(".leaflet-container")
    m.wait_for()
    p.wait_for_timeout(450)
    for x, y in [(138, 103), (220, 120), (225, 183), (150, 181)]:
        m.click(position={"x": x, "y": y})
    expect(p.locator(".vertex")).to_have_count(4)
    if live:
        p.wait_for_function(
            """()=>[...document.querySelectorAll(".leaflet-tile")].some(i=>i.complete&&i.naturalWidth>0&&i.src.includes("openstreetmap"))""",
            timeout=40000,
        )
        print("Map tiles OK")
    p.locator(".mapTools button").nth(1).click()
    if live:
        p.wait_for_function(
            """()=>[...document.querySelectorAll(".leaflet-tile")].some(i=>i.complete&&i.naturalWidth>0&&i.src.includes("eox.at"))""",
            timeout=40000,
        )
        print("Satellite tiles OK")
    expect(p.locator(".vertex")).to_have_count(4)
    shot("boundary")
    do("Save field")
    noModal()
    do("Edit West field")
    expect(p.locator(".vertex")).to_have_count(4)
    do("Cancel")
    p.get_by_role("button", name="Select", exact=True).first.click()
    p.locator(".dash").wait_for()
    btn("Add task").last.click()
    inp("Name").fill("Inspect tomato leaves")
    do("Save task")
    noModal()
    p.wait_for_timeout(1500)
    selected = inp("Farm or field").input_value()
    shot("dashboard")
    if dev:
        print("Dev farmer journey passed")
        return
    goto("/doctor/")
    expect(inp("Farm or field")).to_have_value(selected)
    p.locator("input[type=file]").first.set_input_files(photo)
    do("Remove photo")
    p.locator("input[type=file]").first.set_input_files(photo)
    do("Analyze crop")
    p.get_by_text("local ONNX", exact=False).first.wait_for(timeout=30000)
    p.reload()
    p.get_by_text("local ONNX", exact=False).first.wait_for()
    shot("crop")
    records = p.request.get(root + "/api/records").json()
    assert all(
        r["parent"] == selected
        for r in records
        if r["kind"] in ("tasks", "observation")
    )
    assert any(r["kind"] == "observation" and r["data"]["analysis"] for r in records)
    print("Photo and task linked to saved field")
    goto("/settings/")
    inp("Name").fill("Cancel test")
    do("Cancel")
    expect(inp("Name")).to_have_value("Asha")
    inp("Name").fill("Asha R")
    p.locator("[name=offline]").check()
    do("Save")
    p.get_by_text("Save ✓", exact=True).wait_for()
    p.reload()
    expect(inp("Name")).to_have_value("Asha R")
    print("Profile persisted")
    for path in [
        "",
        "satellite",
        "farms",
        "doctor",
        "weather",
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
    ]:
        goto("/" + path + ("/" if path else ""))
        p.locator(".main h1").wait_for()
        assert p.locator("main").inner_text().strip()
        if path == "satellite":
            p.locator(".leaflet-container").wait_for()
            p.wait_for_timeout(2000 if live else 200)
            shot("satellite")
        print("Page OK", path or "home")
    goto("/")
    p.locator(".dash").wait_for()
    inp("Farm or field").select_option(index=2)
    if live:
        p.locator(".weatherTile strong").wait_for(timeout=30000)
    for width in [360, 390, 768, 1440]:
        p.set_viewport_size({"width": width, "height": 850})
        shot("dashboard-" + str(width))
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    p.context.set_offline(True)
    p.get_by_text("Offline · ", exact=False).first.wait_for()
    btn("Add task").last.click()
    inp("Name").fill("Queued watering")
    do("Save task")
    noModal()
    p.get_by_text("pending · reconnect", exact=False).first.wait_for()
    p.context.set_offline(False)
    p.locator(".entry").filter(has_text="Queued watering").first.wait_for()
    assert (
        len(
            [
                r
                for r in p.request.get(root + "/api/records").json()
                if r["data"].get("name") == "Queued watering"
            ]
        )
        == 1
    )
    print("Draft reconnect OK")
    print("Page errors", problems)
    assert not problems
    do("Sign out")
    btn("Create account").wait_for()
    do("Create account")
    inp("Your name").fill("Ravi")
    inp("Email address").fill("disposable@example.org")
    inp("Password").fill("AnotherPass!234")
    do("Create my account")
    btn("Add farm").wait_for()
    assert p.request.get(root + "/api/records").json() == []
    assert "Queued watering" not in p.locator("body").inner_text()
    do("Sign out")
    btn("Create account").wait_for()
    inp("Email address").fill("farmer-example@example.org")
    inp("Password").fill("Example-Pass_129")
    p.get_by_role("button", name="Sign in", exact=True).last.click()
    p.locator(".entry").filter(has_text="Queued watering").first.wait_for()
    print("Account switch and sign-in OK")
    assert not problems, problems
    print("Journey passed")


with tempfile.TemporaryDirectory() as td:
    env = {
        **os.environ,
        "DEV_OUTPUT": ".e2e-dev",
        "FM_DATA": td,
        "DATABASE_URL": "sqlite:///" + str(Path(td) / "test.sqlite"),
        "SMTP_HOST": "",
        "REVIEWERS": "",
        "MQTT_HOST": "",
        **({} if live else {
            "GOOGLE_MAPS_API_KEY": "",
            "GOOGLE_WEATHER_API_KEY": "",
            "WEATHERAPI_KEY": "",
            "GOOGLE_GEOCODING_API_KEY": "",
            "GEMINI_API_KEY": "",
        }),
    }
    logs = (evidence / "test.log").open("w")
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=base / "backend",
        env=env,
        check=True,
    )
    server = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "main:app", "--port", "8000"],
        cwd=base / "backend",
        env=env,
        stdout=logs,
        stderr=logs,
    )
    if dev:
        node = subprocess.Popen(
            [
                "node",
                "node_modules/next/dist/bin/next",
                "dev",
                "--webpack",
                "--hostname",
                "127.0.0.1",
            ],
            cwd=base / "frontend",
            env=env,
            stdout=logs,
            stderr=logs,
        )
    try:
        for i in range(40):
            try:
                with urlopen(root + "/api/config", timeout=12) as res:
                    if res.status == 200:
                        break
            except Exception:
                time.sleep(0.5)
        with sync_playwright() as pw:
            opts = {"headless": True}
            if os.getenv("BROWSER_BINARY"):
                opts["executable_path"] = os.environ["BROWSER_BINARY"]
            if os.getenv("HTTPS_PROXY"):
                opts["proxy"] = {
                    "server": os.environ["HTTPS_PROXY"],
                    "bypass": "127.0.0.1,localhost",
                }
            b = pw.chromium.launch(**opts)
            page = b.new_page(viewport={"width": 1440, "height": 940})
            if not live:
                page.route(
                    "https://**/*",
                    lambda r: r.fulfill(
                        status=200,
                        content_type="image/png",
                        body=(base / "frontend/public/seed-192.png").read_bytes(),
                    ),
                )
                page.route(
                    "**/api/weather?*",
                    lambda r: r.fulfill(
                        status=503, json={"detail": "Test offline forecast"}
                    ),
                )
            photo = Path(td) / "fixture.jpg"
            if os.getenv("LEAF_SAMPLE"):
                shutil.copyfile(os.environ["LEAF_SAMPLE"], photo)
            else:
                Image.new("RGB", (280, 280), "grey").save(photo)
            try:
                check(page, photo)
            except Exception:
                page.screenshot(path=evidence / "failure.png")
                print(page.locator("body").inner_text()[-850:])
                raise
            finally:
                b.close()
    finally:
        server.terminate()
        server.wait()
        if dev:
            node.terminate()
            node.wait()
        logs.close()
