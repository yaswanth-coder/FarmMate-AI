"""Run against a migrated disposable database with the non-superuser app role."""

from pathlib import Path
import os, sys, secrets

if os.getenv("FARMMATE_DISPOSABLE_DB") != "1":
    sys.exit("Set FARMMATE_DISPOSABLE_DB=1 only for a disposable PostGIS instance.")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
os.environ.update(SMTP_HOST="", MQTT_HOST="")
from main import app
from fastapi.testclient import TestClient
from sqlalchemy import text
from db import state, identify

with state() as s:
    print(s.scalar(text("SELECT postgis_version()")))
    assert not s.scalar(
        text("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname=current_user")
    )
with TestClient(app, headers={"X-FarmMate": "1"}) as client:
    users = []
    for name in ["first", "other"]:
        nonce = secrets.token_hex(8)
        response = client.post(
            "/api/auth/register",
            json={"email": nonce + "@example.org", "password": nonce, "name": name},
        )
        assert response.is_success, response.text
        users.append(client.get("/api/me").json()["id"])
        assert client.get("/api/records").json() == []
        farm = client.post(
            "/api/records", json={"kind": "farm", "data": {"name": name}}
        )
        assert farm.is_success, farm.text
        field = client.post(
            "/api/records",
            json={
                "parent": farm.json()["id"],
                "kind": "field",
                "data": {
                    "name": name,
                    "method": "polygon",
                    "points": [[0, 0], [0.001, 0], [0, 0.001]],
                },
            },
        )
        assert field.is_success, field.text
        assert len(client.get("/api/records").json()) == 2
        client.post("/api/auth/logout", json={})
    with state() as s:
        ref = s.scalar(
            text(
                "SELECT ST_Area(ST_GeogFromText('POLYGON((0 0, 0.001 0, 0 0.001, 0 0))'))"
            )
        )
        assert abs(field.json()["data"]["area"] - ref) < 0.1
        print("PostGIS area", ref)
        assert s.scalar(text("select count(*) from items")) == 0
        for owner in users:
            identify(s, owner)
            assert list(s.scalars(text("select owner from items"))) == [owner, owner]
print("PostGIS reference measurement, two accounts and raw SQL owner isolation passed.")
