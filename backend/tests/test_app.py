import os, io, json, tempfile, re, uuid
from pathlib import Path
import pytest
from PIL import Image
from fastapi.testclient import TestClient

td = tempfile.TemporaryDirectory()
os.environ.update(
    DATABASE_URL="sqlite:///" + str(Path(td.name) / "test.db"),
    FM_DATA=td.name,
    SMTP_HOST="",
    WEATHERAPI_KEY="",
    GOOGLE_WEATHER_API_KEY="",
    GOOGLE_MAPS_API_KEY="",
    GOOGLE_GEOCODING_API_KEY="",
    OPEN_METEO_API_KEY="",
    MQTT_HOST="",
    DATA_GOV_API_KEY="",
    SENTINEL_HUB_CLIENT_ID="",
    GEMINI_API_KEY="",
    OLLAMA_URL="",
)
from main import app, attempts
import db
import services


@pytest.fixture(scope="module", autouse=True)
def release_database():
    yield
    db.engine.dispose()
    td.cleanup()


@pytest.fixture
def client():
    attempts.clear()
    db.Base.metadata.drop_all(db.engine)
    db.Base.metadata.create_all(db.engine)
    with TestClient(app, headers={"X-FarmMate": "1"}) as c:
        register(c)
        yield c


def register(c, name="Asha"):
    r = c.post(
        "/api/auth/register",
        json={
            "email": name + "@example.org",
            "password": "Disposable123",
            "name": name,
        },
    )
    assert r.status_code == 200, r.text


def save(c, kind="farm", parent=None, **d):
    r = c.post(
        "/api/records",
        json={"kind": kind, "parent": parent, "data": {"name": "Test", **d}},
    )
    assert r.status_code == 200, r.text
    return r.json()


def photo(c, parent=None, raw=None):
    out = io.BytesIO()
    Image.new("RGB", (200, 200), "grey").save(out, format="JPEG")
    return c.post(
        "/api/photo",
        files={"file": ("test.jpeg", raw or out.getvalue(), "image/jpeg")},
        data={"payload": json.dumps({"id": str(uuid.uuid4()), "parent": parent})},
    )



def test_google_weather_and_secret_handling(client, monkeypatch):
    import httpx

    monkeypatch.setenv("GOOGLE_WEATHER_API_KEY", "AQ.private-google-weather-test")
    calls = []

    def request(method, url, *, params, timeout):
        assert params["key"] == os.environ["GOOGLE_WEATHER_API_KEY"]
        assert params["location.latitude"] == 13.1 and params["location.longitude"] == 80.2
        calls.append(url)
        if url.endswith("/currentConditions:lookup"):
            return httpx.Response(200, json={
                "currentTime": "2026-12-28T04:45:00Z",
                "timeZone": {"id": "Asia/Kolkata"},
                "weatherCondition": {"type": "CLEAR", "description": {"text": "Sunny"}},
                "temperature": {"degrees": 29.4},
                "feelsLikeTemperature": {"degrees": 31.2},
                "relativeHumidity": 70,
                "precipitation": {"qpf": {"quantity": 0.0}},
                "wind": {"speed": {"value": 9.5, "unit": "KILOMETERS_PER_HOUR"}},
            })
        if url.endswith("/forecast/hours:lookup"):
            return httpx.Response(200, json={
                "timeZone": {"id": "Asia/Kolkata"},
                "forecastHours": [{
                    "displayDateTime": {"year": 2026, "month": 12, "day": 28, "hours": 11, "minutes": 0, "utcOffset": "19800s"},
                    "temperature": {"degrees": 30.1},
                    "precipitation": {"probability": {"percent": 15}},
                }],
            })
        if url.endswith("/forecast/days:lookup"):
            return httpx.Response(200, json={
                "timeZone": {"id": "Asia/Kolkata"},
                "forecastDays": [{
                    "displayDate": {"year": 2026, "month": 12, "day": 28},
                    "maxTemperature": {"degrees": 31.0},
                    "minTemperature": {"degrees": 23.0},
                    "daytimeForecast": {
                        "uvIndex": 7,
                        "precipitation": {"probability": {"percent": 25}, "qpf": {"quantity": 1.2}},
                    },
                    "nighttimeForecast": {
                        "uvIndex": 0,
                        "precipitation": {"probability": {"percent": 10}, "qpf": {"quantity": 0.3}},
                    },
                }],
            })
        raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(services.httpx, "request", request)
    cfg = client.get("/api/config")
    assert cfg.json()["googleWeather"] and "private-google-weather" not in cfg.text
    result = client.get("/api/weather?lat=13.1&lon=80.2")
    assert result.status_code == 200 and "private-google-weather" not in result.text
    data = result.json()
    assert data["source"] == "Google Weather"
    assert data["timezone"] == "Asia/Kolkata"
    assert data["current"]["time"] == "2026-12-28T10:15"
    assert data["current"]["weather_code"] == 0
    assert data["hourly"] == {
        "time": ["2026-12-28T11:00"],
        "temperature_2m": [30.1],
        "precipitation_probability": [15.0],
    }
    assert data["daily"] == {
        "time": ["2026-12-28"],
        "temperature_2m_max": [31.0],
        "temperature_2m_min": [23.0],
        "precipitation_sum": [1.5],
        "precipitation_probability_max": [25.0],
        "uv_index_max": [7.0],
    }
    assert client.post("/api/weather/forecast", json={"pin": [80.2, 13.1]}).json() == data
    assert len(calls) == 3


def test_google_weather_failed_key_uses_open_meteo(client, monkeypatch):
    import httpx

    monkeypatch.setenv("GOOGLE_WEATHER_API_KEY", "AQ.private-bad-weather")

    def request(method, url, **kwargs):
        if "weather.googleapis.com" in url:
            return httpx.Response(403, json={"error": {"message": "AQ.private-bad-weather"}})
        assert "open-meteo.com" in url
        return httpx.Response(200, json={
            "current": {"time": "2026-12-28T10:00"},
            "daily": {"time": ["2026-12-28"]},
            "hourly": {"time": ["2026-12-28T11:00"]},
        })

    monkeypatch.setattr(services.httpx, "request", request)
    r = client.get("/api/weather?lat=17.5&lon=80.5")
    assert r.status_code == 200
    assert r.json()["fallback"] and r.json()["source"] == "Open-Meteo"
    assert "private-bad-weather" not in r.text


def test_google_maps_places_and_reverse(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "AIza-maps-test-key")
    seen = []

    def lookup(url, params, **kw):
        assert url == "https://maps.googleapis.com/maps/api/geocode/json"
        seen.append(params)
        return {"status": "OK", "results": [{
            "geometry": {"location": {"lat": 13.63, "lng": 79.42}},
            "formatted_address": "Tirupati, Andhra Pradesh, India",
            "place_id": "gplace-1",
        }]}

    monkeypatch.setattr(services, "fetch", lookup)
    cfg = client.get("/api/config").json()
    assert cfg["googleMaps"] == "AIza-maps-test-key"
    assert client.get("/api/places?q=Tirupati").json() == [
        {"name": "Tirupati, Andhra Pradesh, India", "pin": [79.42, 13.63]}
    ]
    assert seen[0]["region"] == "in" and seen[0]["address"] == "Tirupati"
    assert client.get("/api/location/reverse?lat=13.63&lon=79.42").json() == {
        "name": "Tirupati, Andhra Pradesh, India"
    }
    assert seen[1]["latlng"] == "13.63,79.42"


def test_google_maps_places_fallback_to_nominatim(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "AIza-maps-no-billing")
    monkeypatch.setattr(services, "cache", {})

    def provider(url, params, **kw):
        if "maps.googleapis.com" in url:
            return {"status": "REQUEST_DENIED", "results": []}
        return [{"display_name": "Muthulur, Andhra Pradesh, India", "lat": "16.2", "lon": "80.5"}]

    monkeypatch.setattr(services, "fetch", provider)
    res = client.get("/api/places?q=muthulur&worldwide=false")
    assert res.status_code == 200
    assert res.json() == [{"name": "Muthulur, Andhra Pradesh, India", "pin": [80.5, 16.2]}]
    rev = client.get("/api/location/reverse?lat=16.2&lon=80.5")
    assert rev.status_code == 200
    assert rev.json() == {"name": "Muthulur, Andhra Pradesh, India"}


def test_weatherapi_plan_cache_and_secret_handling(client, monkeypatch):
    import httpx

    monkeypatch.setenv("WEATHERAPI_KEY", "private-weather-test-value")
    calls = []

    def forecast(method, url, *, params, timeout):
        assert url == "https://api.weatherapi.com/v1/forecast.json"
        assert params["q"] == "13.1,80.2" and params["key"] == os.environ["WEATHERAPI_KEY"]
        calls.append(params["days"])
        if params["days"] == 7:
            return httpx.Response(403, json={"error": {"code": 2009}})
        return httpx.Response(200, json={
            "location": {"tz_id": "Asia/Kolkata"},
            "current": {
                "last_updated": "2026-12-28 10:15", "temp_c": 29.1,
                "precip_mm": 0, "feelslike_c": 32, "wind_kph": 8, "humidity": 75,
                "condition": {"text": "Sunny", "code": 1000},
            },
            "forecast": {"forecastday": [
                {
                    "date": f"2026-12-{day}",
                    "day": {"maxtemp_c": 30, "mintemp_c": 23,
                            "totalprecip_mm": 1, "daily_chance_of_rain": "40"},
                    "hour": [{"time": f"2026-12-{day} 11:00", "temp_c": 30, "chance_of_rain": "0"}],
                } for day in (28, 29, 30)
            ]},
        })

    monkeypatch.setattr(services.httpx, "request", forecast)
    cfg = client.get("/api/config")
    assert cfg.json()["weatherapi"] and "private-weather" not in cfg.text
    result = client.get("/api/weather?lat=13.1&lon=80.2")
    assert "private-weather" not in result.text
    data = result.json()
    assert data["source"] == "WeatherAPI.com"
    assert data["current"]["time"] == "2026-12-28T10:15"
    assert data["hourly"]["precipitation_probability"] == [0] * 3
    assert data["daily"]["uv_index_max"] == [None] * 3
    assert data["daily"]["precipitation_probability_max"] == [40] * 3
    assert client.post("/api/weather/forecast", json={"pin": [80.2, 13.1]}).json() == data
    assert calls == [7, 3]


def test_weatherapi_failed_key_uses_open_meteo(client, monkeypatch):
    import httpx
    monkeypatch.setenv("WEATHERAPI_KEY", "private-test-weather")
    def request(method, url, **kwargs):
        if "weatherapi.com" in url:
            return httpx.Response(401, json={"error":{"code":2006,"message":"private-test-weather"}})
        assert "open-meteo.com" in url and "key" not in kwargs["params"]
        return httpx.Response(200, json={
            "current": {"time": "2026-12-28T10:00"},
            "daily": {"time": ["2026-12-28"]}, "hourly": {"time": ["2026-12-28T11:00"]},
        })
    monkeypatch.setattr(services.httpx, "request", request)
    r = client.get("/api/weather?lat=17&lon=80")
    assert r.json()["fallback"] and r.json()["source"] == "Open-Meteo"
    assert "private-test-weather" not in r.text


def test_google_geocoding_separate_from_farm_map(client, monkeypatch):
    monkeypatch.setenv("GOOGLE_GEOCODING_API_KEY", "private-google-test-value")
    params_list = []
    def lookup(url, params, **kw):
        assert url == "https://maps.googleapis.com/maps/api/geocode/json"
        params_list.append(params)
        return {"status": "OK", "results": [{
            "geometry": {"location": {"lat": 13.08, "lng": 80.27}},
            "formatted_address": "Chennai, India", "place_id": "testplace",
        }]}
    monkeypatch.setattr(services, "fetch", lookup)
    cfg = client.get("/api/config")
    assert cfg.json()["geocoding"] and "private-google" not in cfg.text
    url = "/api/weather/locations"
    response = client.post(url, json={"query": "600001"})
    assert response.json() == [{"name": "Chennai, India", "pin": [80.27, 13.08], "placeId": "testplace"}]
    assert "no-store" in response.headers["cache-control"]
    assert params_list[0]["address"] == "600001" and params_list[0]["region"] == "in"
    assert client.post(url, json={"query": "13.09, 80.23"}).json()[0]["pin"] == [80.23, 13.09]
    assert params_list[1]["latlng"] == "13.09,80.23" and "address" not in params_list[1]
    assert client.post(url, json={"query": "91, 78"}).status_code == 400
    monkeypatch.setattr(services, "geocode", lambda q, worldwide=False: [])
    assert client.get("/api/places?q=Chennai").json() == []
    assert len(params_list) == 2
    client.post("/api/auth/logout", json={})
    assert client.post(url, json={"query":"Chennai"}).status_code == 401
    assert client.post("/api/weather/forecast", json={"pin":[80,12]}).status_code == 401


def test_geocoding_errors_and_quota(client, monkeypatch):
    url = "/api/weather/locations"
    def search():
        return client.post(url, json={"query": "13, 80"})
    assert search().json() == [{"name":"13.0, 80.0","pin":[80,13]}]
    monkeypatch.setenv("GOOGLE_GEOCODING_API_KEY", "private-google-test-value")
    for status, expected in [("ZERO_RESULTS", 200), ("REQUEST_DENIED", 503),
                             ("OVER_QUERY_LIMIT", 429), ("UNKNOWN_ERROR", 502)]:
        monkeypatch.setattr(services, "fetch", lambda *a, **kw: {
            "status": status, "error_message":"private-google-test-value"
        })
        response = search()
        assert response.status_code == expected and "private-google" not in response.text
        if status == "ZERO_RESULTS":
            assert response.json() == []
    for _ in range(10):
        assert search().status_code == 502
    assert search().status_code == 429


def test_health_and_registration_prefs(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    client.post("/api/auth/logout", json={})
    assert client.get("/api/location/reverse?lat=13&lon=79").status_code == 401
    data = dict(name="Example", email="contact@example.org", password="Temporary-987",
                language="te", contact="9876543210", experience="3 seasons")
    assert client.post("/api/auth/register", json=dict(data, language="none")).status_code == 400
    assert client.post("/api/auth/register", json=data).status_code == 200
    assert client.get("/api/me").json()["prefs"] == {
        "language": "te", "contact": "9876543210", "experience": "3 seasons"
    }


def test_search_scopes_and_reverse(client, monkeypatch):
    calls = []
    def provider(url, **kwargs):
        params = kwargs["params"]
        calls.append(params)
        row = {"display_name": "QA point", "lat": "13.5", "lon": "79.2"}
        return row if "zoom" in params else [row, {}, {"lat": 500, "lon": 1, "display_name": "bad"}]

    monkeypatch.setattr(services, "cache", {})
    monkeypatch.setattr(services, "fetch", provider)
    monkeypatch.setenv("REVERSE_URL", "https://example.invalid/reverse")
    for world in (False, True):
        for _ in range(2):
            result = client.get("/api/places", params={"q": "Village", "worldwide": world})
            assert result.json() == [{"name": "QA point", "pin": [79.2, 13.5]}]
    assert len(calls) == 2 and calls[0]["countrycodes"] == "in"
    assert "countrycodes" not in calls[1]
    assert client.get("/api/location/reverse?lat=13.5001&lon=79.2001").json()["name"] == "QA point"
    assert (calls[-1]["lat"], calls[-1]["lon"]) == (13.5, 79.2)
    assert client.get("/api/location/reverse?lat=130&lon=79").status_code == 400


def test_mime_must_match_bytes(client):
    raw = (db.ROOT.parent / "frontend/public/seed-192.png").read_bytes()
    assert photo(client, raw=raw).status_code == 400
    assert not client.get("/api/records").json()


def test_onnx_runtime_loaded():
    # Exercise the real CPU graph on a tensor without asserting a clinical result.
    import numpy as np
    m = services.model()
    scores = m.run(None, {m.get_inputs()[0].name: np.zeros((1,3,224,224), dtype=np.float32)})[0]
    assert scores.shape == (1, 15) and np.isfinite(scores).all()


def test_users(client):
    c = client
    farm = save(c)
    field = save(c, "field", farm["id"], method="rectangle", width=50, length=100)
    assert field["data"]["area"] == 5000 and field["data"]["perimeter"] == 300
    note = save(c, "tasks", field["id"])
    pic = photo(c, field["id"]).json()
    assert c.get("/api/photo/" + pic["id"]).status_code == 200
    c.post("/api/auth/logout", json={})
    assert c.get("/api/records").status_code == 401
    register(c, "Second")
    assert c.get("/api/records").json() == []
    for i in (farm, field, note, pic):
        assert c.delete("/api/records/" + i["id"] + "?version=1").status_code == 404
    assert c.get("/api/photo/" + pic["id"]).status_code == 404
    assert (
        c.post(
            "/api/records",
            json={"kind": "tasks", "data": {"name": "Other"}, "parent": field["id"]},
        ).status_code
        == 404
    )
    assert c.post("/api/records", json=note).status_code == 404
    assert c.post("/api/analyze/" + pic["id"], json={}).status_code == 404


def test_geo():
    p = db.measure(dict(method="polygon", points=[[0, 0], [0.001, 0], [0, 0.001]]))
    assert p["area"] == pytest.approx(6154.54, abs=0.1)
    assert p["perimeter"] == pytest.approx(378.8, abs=0.1)


@pytest.mark.parametrize(
    "pts",
    [
        [[10, 1], [11, 2], [11, 1], [10, 2]],
        [[0, 0], [0, 1], [0, 0]],
        [[181, 6], [2, 7], [3, 6]],
    ],
)
def test_bad_geometry(pts):
    with pytest.raises(db.HTTPException):
        db.measure(dict(method="polygon", points=pts))


def test_recovery(client):
    c = client

    def token():
        return (Path(td.name) / "mailbox.txt").read_text().strip().split("=")[-1]

    assert c.post("/api/auth/verify", json={"token": token()}).is_success
    assert c.get("/api/me").json()["verified"]
    c.post("/api/auth/forgot", json={"email": "asha@example.org"})
    payload = {"password": "Recovered-123", "token": token()}
    assert c.post("/api/auth/reset", json=payload).is_success
    assert not c.post("/api/auth/reset", json=payload).is_success
    assert c.get("/api/me").status_code == 401
    assert c.post(
        "/api/auth/login", json={**payload, "email": "asha@example.org"}
    ).is_success


def test_photos(client, monkeypatch):
    from types import SimpleNamespace
    import numpy as np
    import google.genai as genai_mod

    assert photo(client, raw=b"bad").status_code == 400
    p = photo(client)
    assert p.is_success, p.text
    for _ in range(2):
        ans = client.post("/api/analyze/" + p.json()["id"], json={})
        assert ans.json()["data"]["analysis"]["finding"] == "Photo inconclusive"
    assert len(client.get("/api/records").json()) == 1

    # Accepts non-standard image/jpg MIME for actual JPEG bytes
    jpg = io.BytesIO()
    arr = np.zeros((220, 220, 3), dtype=np.uint8)
    arr[:, :, 1] = 140
    arr[::2, ::2, 1] = 190
    arr[::3, ::3, 0] = 60
    Image.fromarray(arr).save(jpg, format="JPEG")
    leaf = client.post(
        "/api/photo",
        files={"file": ("leaf.jpg", jpg.getvalue(), "image/jpg")},
        data={"payload": json.dumps({"id": str(uuid.uuid4()), "crop": "Rice", "notes": "Brown spots"})},
    )
    assert leaf.is_success, leaf.text

    # Without Gemini, non-PlantVillage crop reports Unsupported crop
    res_local = client.post("/api/analyze/" + leaf.json()["id"], json={})
    assert res_local.json()["data"]["analysis"]["finding"] == "Unsupported crop"

    # With Gemini configured, force=1 re-analyzes any crop with multimodal screening
    monkeypatch.setenv("GEMINI_API_KEY", "AQ.private-vision-test")

    class FakeInteractions:
        def create(self, **kwargs):
            return SimpleNamespace(
                output_text=json.dumps({
                    "finding": "Possible match · Rice Brown Spot",
                    "cause": "Fungal",
                    "confidence": 84.5,
                    "detail": "Small oval brown lesions visible across the leaf.",
                    "care": "Remove severely infected leaves and consult an adviser on labelled fungicides.",
                    "prevention": "Improve drainage and verify balanced potassium.",
                    "questions": ["Are spots on lower leaves too?"],
                    "alternatives": ["Narrow brown leaf spot"],
                })
            )

    class FakeClient:
        def __init__(self, *, api_key):
            self.interactions = FakeInteractions()

    monkeypatch.setattr(genai_mod, "Client", FakeClient)
    res_gem = client.post("/api/analyze/" + leaf.json()["id"] + "?force=1", json={})
    analysis = res_gem.json()["data"]["analysis"]
    assert analysis["finding"] == "Possible match · Rice Brown Spot"
    assert analysis["cause"] == "Fungal"
    assert analysis["confidence"] == 84.5
    assert "Google Gemini" in analysis["source"]
    assert analysis["care"].startswith("Remove severely")
    assert analysis["prevention"].startswith("Improve drainage")
    assert analysis["questions"] == ["Are spots on lower leaves too?"]


def test_offline_retry(client):
    x = {
        "kind": "tasks",
        "id": "offline-id",
        "data": {"name": "Water", "nonce": "once"},
    }
    a = client.post("/api/records", json=x).json()
    assert client.post("/api/records", json=x).json() == a
    a["data"]["name"] = "Inspect"
    assert client.post("/api/records", json=a).is_success
    assert client.post("/api/records", json=a).status_code == 409


def test_unavailable(client, monkeypatch):
    assert client.post("/api/market", json={}).status_code == 503
    with pytest.raises(db.HTTPException):
        services.sentinel([], None, None)
    monkeypatch.setenv("DATA_GOV_API_KEY", "private-datagov-key")
    seen = []

    def fake_fetch(url, *, params, **kw):
        seen.append(params)
        return {"records": [{"market": "Tirupati", "commodity": "Tomato", "modal_price": "2200"}]}

    monkeypatch.setattr(services, "fetch", fake_fetch)
    res = client.post("/api/market", json={"commodity": " Tomato ", "state": "", "offset": None})
    assert res.status_code == 200
    assert res.json()[0]["modal_price"] == "2200"
    assert seen[0]["filters[commodity]"] == "Tomato"
    assert "filters[state]" not in seen[0]
    assert seen[0]["offset"] == 0


def test_many_records_and_board(client):
    c = client
    f = save(c)
    with db.state() as s:
        owner = s.get(db.Item, f["id"]).owner
        s.add_all(
            [
                db.Item(owner=owner, kind="tasks", data={"name": "Inspect"})
                for _ in range(511)
            ]
        )
        s.commit()
    assert (
        sum(len(c.get("/api/records?offset=" + str(i)).json()) for i in (0, 250, 500))
        == 512
    )
    assert c.post(
        "/api/board",
        data={
            "payload": json.dumps({"kind": "listing", "name": "Rice", "confirm": True})
        },
    ).is_success
    post = c.get("/api/board").json()[0]
    assert post["mine"]
    register(c, "B")
    assert not c.get("/api/board").json()[0]["mine"]
    assert (
        c.post("/api/board/" + post["id"], json={"action": "delete"}).status_code == 400
    )


def test_area_only():
    d = db.measure(dict(method="area", area=5000, width=90, length=112))
    assert d["area"] == 5000 and d["perimeter"] is None
    assert "length" not in d and "width" not in d


def test_gemini_assistant_text_and_image(client, monkeypatch):
    from types import SimpleNamespace
    import google.genai as genai_mod

    monkeypatch.setenv("GEMINI_API_KEY", "AQ.private-gemini-test")
    calls = []

    class FakeInteractions:
        def create(self, **kwargs):
            calls.append(kwargs)
            return SimpleNamespace(output_text="Check soil moisture before watering.")

    class FakeClient:
        def __init__(self, *, api_key):
            assert api_key == "AQ.private-gemini-test"
            self.interactions = FakeInteractions()

    monkeypatch.setattr(genai_mod, "Client", FakeClient)

    cfg = client.get("/api/config").json()
    assert cfg["ai"] and cfg["gemini"] and not cfg["ollama"]
    assert "private-gemini-test" not in json.dumps(cfg)

    farm = save(client)
    field = save(client, "field", farm["id"], method="area", area=2000, crop="Tomato")
    pic = photo(client, field["id"]).json()

    res = client.post(
        "/api/chat",
        json={"name": "Should I irrigate?", "field": field["id"], "ai": True, "consent": True, "lang": "English"},
    )
    assert res.status_code == 200, res.text
    assert res.json()["data"]["source"] == "Gemini"
    assert res.json()["data"]["answer"] == "Check soil moisture before watering."
    assert calls[0]["model"] == "gemini-3.5-flash-lite"
    assert calls[0]["store"] is False
    assert isinstance(calls[0]["input"], str)

    res_img = client.post(
        "/api/chat",
        json={
            "name": "Check this leaf",
            "field": field["id"],
            "ai": True,
            "consent": True,
            "photo": pic["id"],
            "lang": "Telugu",
        },
    )
    assert res_img.status_code == 200, res_img.text
    assert isinstance(calls[1]["input"], list)
    assert calls[1]["input"][0]["type"] == "text"
    assert calls[1]["input"][1]["type"] == "image"
    assert calls[1]["input"][1]["mime_type"] == "image/jpeg"


def test_gemini_assistant_error_hides_key(client, monkeypatch):
    import google.genai as genai_mod

    monkeypatch.setenv("GEMINI_API_KEY", "AQ.private-gemini-secret")

    class BrokenClient:
        def __init__(self, *, api_key):
            raise RuntimeError("AQ.private-gemini-secret rejected")

    monkeypatch.setattr(genai_mod, "Client", BrokenClient)
    farm = save(client)
    field = save(client, "field", farm["id"], method="area", area=2000)
    res = client.post(
        "/api/chat",
        json={"name": "Help", "field": field["id"], "ai": True, "consent": True},
    )
    assert res.status_code == 503
    assert "private-gemini-secret" not in res.text


def test_english_telugu_and_scoping(client):
    farm = save(client)
    first = save(client, "field", farm["id"], method="area", area=2000)
    farm2 = save(client, name="Second site")
    other = save(client, "field", farm2["id"], method="area", area=1000)
    save(client, "tasks", first["id"], name="Inspect leaf", date="2026-12-19")
    save(client, "tasks", other["id"], name="Milk cows", date="2026-12-19")
    for lang, q in [
        ("English", "What needs attention today?"),
        ("Telugu", "నా పొలంలో ఈరోజు ఏ పనులు చేయాలి?"),
    ]:
        result = client.post(
            "/api/chat", json=dict(name=q, field=first["id"], lang=lang)
        )
        assert result.is_success, result.text
        assert "Inspect leaf" in result.text and "Milk cows" not in result.text


def test_permissions_and_telemetry(client):
    import main

    farm = save(client)
    field = save(client, "field", farm["id"], method="area", area=5000)
    pair = client.post("/api/pair", json={"field": field["id"], "name": "Pump"}).json()
    assert "token_hash" not in client.get("/api/records").text
    for secret, batt in [("bad", 50), (pair["token"], 101), (pair["token"], 70)]:
        main.telemetry(pair["topic"], dict(token=secret, battery=batt))
    samples = [r for r in client.get("/api/records").json() if r["kind"] == "sensors"]
    assert len(samples) == 1 and samples[0]["data"]["battery"] == 70
    assert (
        client.post("/api/profile/save", json=dict(name="", prefs={})).status_code
        == 400
    )
    assert client.post(
        "/api/profile/save", json=dict(name="User", prefs={"language": "te"})
    ).is_success
    assert client.get("/api/me").json()["prefs"]["language"] == "te"
    assert client.post("/api/digest", json={}).status_code == 400


def test_error_responses(client, monkeypatch):
    import httpx

    assert (
        client.post(
            "/api/photo",
            files={"file": ("test.jpg", b"bad", "image/jpeg")},
            data={"payload": "{"},
        ).status_code
        == 400
    )

    def unavailable(*args, **kwargs):
        raise httpx.ReadTimeout("test timeout")

    monkeypatch.setattr(services.httpx, "request", unavailable)
    assert client.get("/api/weather?lon=79&lat=14").status_code == 503
    monkeypatch.setattr(services.httpx, "request", lambda *a, **k: httpx.Response(429))
    assert client.get("/api/weather?lon=79&lat=14").status_code == 429
    monkeypatch.setitem(services.cache, (79, 14), {"checked": 1})
    assert client.get("/api/weather?lon=79&lat=14").json()["stale"]
    p = photo(client).json()

    def fail(*a):
        db.fail("Provider offline", 503)

    monkeypatch.setattr(services, "vision", fail)
    assert client.post("/api/analyze/" + p["id"], json={}).status_code == 503
    assert client.get("/api/photo/" + p["id"]).is_success
    assert "analysis" not in client.get("/api/records").json()[0]["data"]


def test_cloudy_scene(monkeypatch):
    monkeypatch.setenv("SENTINEL_HUB_CLIENT_ID", "unit-test")
    monkeypatch.setenv("SENTINEL_HUB_CLIENT_SECRET", "unit-test")
    monkeypatch.setattr(
        services, "fetch", lambda url, **kw: {"access_token": "test", "features": []}
    )

    def cloudy(*args, **kw):
        from types import SimpleNamespace

        spec = kw["json"]["output"]
        buf = io.BytesIO()
        Image.new("RGBA", (spec["width"], spec["height"]), (0, 0, 0, 0)).save(
            buf, "PNG"
        )
        return SimpleNamespace(content=buf.getvalue())

    monkeypatch.setattr(services, "http", cloudy)
    pts = [[77, 13], [77.001, 13], [77.001, 13.001]]
    assert services.sentinel(pts, "NDVI", None) == []
    with pytest.raises(db.HTTPException, match="clear pixels"):
        services.sentinel(pts, "NDVI", "2026-12-10T10:30:00Z")
