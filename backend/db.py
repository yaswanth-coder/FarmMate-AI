"""Storage, geodesic validation, and the owner-scoped record tree."""

import os, uuid, time, math
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import (
    create_engine,
    String,
    JSON,
    LargeBinary,
    ForeignKey,
    event,
    select,
    text,
    Integer,
    ForeignKeyConstraint,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Session, mapped_column as col, sessionmaker
from fastapi import HTTPException
from shapely.geometry import Polygon
from pyproj import Geod

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
DATA = Path(os.getenv("FM_DATA", ROOT / "private"))
DATA.mkdir(exist_ok=True, parents=True)
URL = os.getenv("DATABASE_URL", f"sqlite:///{DATA}/farm.db")
engine = create_engine(
    URL,
    pool_pre_ping=True,
    connect_args={"check_same_thread": False} if URL.startswith("sqlite") else {},
)
if engine.dialect.name == "sqlite":

    @event.listens_for(engine, "connect")
    def enable(conn, *_):
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA busy_timeout=5000")


class Base(DeclarativeBase):
    pass


def uid():
    return str(uuid.uuid4())


def now():
    return int(time.time())


class User(Base):
    __tablename__ = "users"
    id = col(String, primary_key=True, default=uid)
    email = col(String, unique=True, nullable=False)
    password = col(String, nullable=False)
    name = col(String, nullable=False)
    verified = col(Integer, default=0)
    prefs = col(JSON, default=dict)


class Ticket(Base):
    __tablename__ = "tickets"
    token = col(String, primary_key=True)
    owner = col(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = col(String, nullable=False)
    expires = col(Integer, nullable=False)


class Item(Base):
    __tablename__ = "items"
    id = col(String, primary_key=True, default=uid)
    owner = col(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    parent = col(String, index=True)
    kind = col(String, index=True, nullable=False)
    data = col(JSON, nullable=False)
    version = col(Integer, default=1)
    stamp = col(Integer, default=now)
    photo = col(LargeBinary, deferred=True)
    __table_args__ = (
        UniqueConstraint("id", "owner"),
        ForeignKeyConstraint(
            ["parent", "owner"], ["items.id", "items.owner"], ondelete="CASCADE"
        ),
    )
    __mapper_args__ = {"version_id_col": version}

    def obj(self):
        return dict(
            id=self.id,
            parent=self.parent,
            kind=self.kind,
            data={k: v for k, v in self.data.items() if k != "token_hash"},
            version=self.version,
            stamp=self.stamp,
        )


class Post(Base):
    __tablename__ = "board"
    id = col(String, primary_key=True, default=uid)
    owner = col(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = col(String, nullable=False)
    data = col(JSON, nullable=False)
    photo = col(LargeBinary, deferred=True)
    stamp = col(Integer, default=now)


state = sessionmaker(engine, expire_on_commit=False)


def session():
    with state() as s:
        yield s


@event.listens_for(Session, "after_begin")
def scope(s, tx, conn):
    if conn.dialect.name == "postgresql" and "user" in s.info:
        conn.execute(
            text("select set_config('farm.owner',:id,true)"), {"id": s.info["user"]}
        )


def identify(s, u):
    s.info["user"] = u
    if engine.dialect.name == "postgresql":
        s.execute(text("select set_config('farm.owner',:id,true)"), {"id": u})


def fail(msg, status=400):
    raise HTTPException(status, msg)


def own(s, u, i):
    item = s.scalar(select(Item).where(Item.id == i, Item.owner == u))
    if not item:
        fail("Record not found", 404)
    return item


def number(v, lo=0, hi=1e12):
    try:
        n = float(v)
    except (TypeError, ValueError):
        fail("Enter a number.")
    if not math.isfinite(n) or not lo <= n <= hi:
        fail(f"Enter a value from {lo} to {hi}.")
    return n


def coords(p):
    if not isinstance(p, list) or len(p) != 2:
        fail("Invalid pin")
    return [number(p[0], -180, 180), number(p[1], -90, 90)]


def measure(d):
    t = d.get("method")
    d = dict(d)
    if t == "polygon":
        pts = d.get("points", [])
        if not isinstance(pts, list) or not 3 <= len(pts) <= 1000:
            fail("Draw 3 to 1,000 points.")
        pts = [coords(p) for p in pts]
        if pts[0] == pts[-1]:
            pts.pop()
        if len(pts) < 3 or len(set(map(tuple, pts))) != len(pts):
            fail("Use distinct corners.")
        shape = Polygon(pts)
        if not shape.is_valid:
            fail("Field edges must not cross.")
        a, p = Geod(ellps="WGS84").geometry_area_perimeter(shape)
        d.update(
            points=pts,
            area=number(abs(a), 0.1, 1e10),
            perimeter=p,
            pin=list(shape.representative_point().coords[0]),
        )
    elif t == "rectangle":
        l, w = (
            number(d.get("length"), 0.01, 100000),
            number(d.get("width"), 0.01, 100000),
        )
        d.update(area=l * w, perimeter=2 * (l + w), points=[])
    elif t == "area":
        d.update(area=number(d.get("area"), 0.01, 1e10), points=[], perimeter=None)
    else:
        fail("Choose measurement method.")
    if t != "rectangle":
        for k in ("length", "width"):
            d.pop(k, None)
    if t != "polygon":
        d.pop("pin", None)
    return d


KINDS = set(
    "farm field tasks season soil irrigation harvest finance inventory equipment livestock sensors observation chat watch device satellite profile note".split()
)


def validate(s, u, k, p, d):
    if k not in KINDS or not str(d.get("name", "")).strip():
        fail("Choose a type and enter a name.")
    if p:
        par = own(s, u, p)
        if par.kind != ("farm" if k == "field" else "field"):
            fail("Choose the correct parent.")
    if (k == "farm" and p) or (k == "field" and not p):
        fail("Invalid farm selection.")
    if k == "farm" and d.get("pin") is not None:
        d["pin"] = coords(d["pin"])
    if k == "field":
        d = measure(d)
    for key in "amount price quantity rain flow depth cost hours stock threshold ph moisture battery organic waste expected weight milk solar runtime budget fuel n p k".split():
        if d.get(key) not in ("", None):
            d[key] = number(
                d[key],
                0,
                14
                if key == "ph"
                else 100
                if key in ("moisture", "organic", "battery")
                else 1e12,
            )
    if (
        k == "harvest"
        and d.get("quantity") not in (None, "")
        and (d.get("waste") or 0) > d["quantity"]
    ):
        fail("Waste cannot exceed the actual harvest.")
    if k == "field" and d.get("cultivated") not in ("", None):
        d["cultivated"] = number(d["cultivated"], 0, d["area"])
    return d
