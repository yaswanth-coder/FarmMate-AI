import hashlib, secrets, re, json, time, smtplib, threading, datetime
from email.message import EmailMessage
from collections import defaultdict, deque
from typing import Annotated
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import FastAPI, Request, Response, Depends, UploadFile, Form
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select, delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError
from pydantic import BaseModel, Field
from db import (
    session,
    Session,
    identify,
    own,
    validate,
    fail,
    uid,
    now,
    Item,
    User,
    Ticket,
    Post,
    ROOT,
    DATA,
)
import services as svc
from services import env

app = FastAPI(
    title="FarmMate AI", docs_url="/api/docs", openapi_url="/api/openapi.json"
)
DB = Annotated[Session, Depends(session)]
ph = PasswordHasher()
attempts = defaultdict(deque)


def rate(key, limit):
    q = attempts[key]
    while q and time.time() - q[0] > 60:
        q.popleft()
    if len(q) >= limit:
        fail("Please wait a minute before trying again.", 429)
    q.append(time.time())


def form_payload(payload):
    try:
        d = json.loads(payload)
    except (TypeError, ValueError):
        fail("Invalid form data.")
    if not isinstance(d, dict):
        fail("Invalid form data.")
    return d


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def verify(u, pw):
    try:
        return bool(u and ph.verify(u.password, pw))
    except (VerificationError, ValueError):
        return False


@app.middleware("http")
async def safety(req: Request, call_next):
    if req.method not in ("GET", "HEAD", "OPTIONS"):
        if (
            req.headers.get("x-farmmate") != "1"
            or req.headers.get("sec-fetch-site") == "cross-site"
        ):
            return JSONResponse({"detail": "Use FarmMate to submit."}, 403)
        if int(req.headers.get("content-length", "0")) > 9000000:
            return JSONResponse({"detail": "Upload is too large."}, 413)
    res = await call_next(req)
    if req.url.path.startswith("/api/"):
        res.headers["Cache-Control"] = "no-store"
    elif req.url.path == "/sw.js":
        res.headers["Cache-Control"] = "no-cache"
    res.headers.update(
        {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "strict-origin-when-cross-origin",
        }
    )
    return res


@app.exception_handler(IntegrityError)
@app.exception_handler(StaleDataError)
def conflict(req, exc):
    return JSONResponse(
        {"detail": "Record changed or already exists. Refresh and retry."}, 409
    )


def current(req: Request, s: DB):
    t = s.get(Ticket, digest(req.cookies.get("fm", "")))
    if not t or t.kind != "session" or t.expires < now():
        fail("Please sign in again.", 401)
    identify(s, t.owner)
    return s.get(User, t.owner)


Account = Annotated[User, Depends(current)]


def issue(s, u, kind, seconds):
    raw = secrets.token_urlsafe(36)
    s.add(Ticket(token=digest(raw), owner=u.id, kind=kind, expires=now() + seconds))
    return raw


def login(s, u, r):
    raw = issue(s, u, "session", 86400 * 7)
    s.commit()
    r.set_cookie(
        "fm",
        raw,
        httponly=True,
        samesite="lax",
        secure=env("HTTPS_ONLY") == "1",
        max_age=86400 * 7,
        path="/",
    )
    return {"name": u.name}


def mail(address, subject, body):
    if env("SMTP_HOST"):
        m = EmailMessage()
        m["From"] = env("SMTP_FROM")
        m["To"] = address
        m["Subject"] = subject
        m.set_content(body)
        with smtplib.SMTP(
            env("SMTP_HOST"), int(env("SMTP_PORT") or "587"), timeout=12
        ) as c:
            c.starttls()
            if env("SMTP_USER"):
                c.login(env("SMTP_USER"), env("SMTP_PASSWORD"))
            c.send_message(m)
    else:
        with (DATA / "mailbox.txt").open("a", encoding="utf8") as f:
            f.write(f"{address} {subject}\n{body}\n")


def sendlink(s, u, kind):
    s.execute(delete(Ticket).where(Ticket.owner == u.id, Ticket.kind == kind))
    token = issue(s, u, kind, 1800)
    s.commit()
    try:
        mail(
            u.email,
            "FarmMate " + kind,
            (env("WEB_URL") or "http://127.0.0.1:8000") + "/#" + kind + "=" + token,
        )
    except OSError:
        fail("Could not deliver mail. Check SMTP configuration.", 503)


@app.get("/api/config")
def config(request: Request):
    return dict(
        signedIn=bool(request.cookies.get("fm")),
        localmail=not env("SMTP_HOST"),
        google=env("GOOGLE_CLIENT_ID"),
        googleMaps=env("GOOGLE_MAPS_API_KEY"),
        googleWeather=bool(env("GOOGLE_WEATHER_API_KEY")),
        phone=bool(env("TWILIO_SERVICE")),
        weatherapi=bool(env("WEATHERAPI_KEY")),
        geocoding=bool(env("GOOGLE_GEOCODING_API_KEY")),
        market=bool(env("DATA_GOV_API_KEY")),
        satellite=bool(
            env("SENTINEL_HUB_CLIENT_ID") and env("SENTINEL_HUB_CLIENT_SECRET")
        ),
        ai=bool(env("GEMINI_API_KEY") or env("OLLAMA_URL")),
        gemini=bool(env("GEMINI_API_KEY")),
        ollama=bool(env("OLLAMA_URL")),
        tiles=env("PUBLIC_SATELLITE_TILES"),
        credit=env("SATELLITE_ATTRIBUTION"),
        mqtt=bool(env("MQTT_HOST")),
    )


@app.post("/api/auth/{action}")
def auth(action: str, d: dict, req: Request, s: DB, r: Response):
    rate(("login", req.client.host), 40)
    email = str(d.get("email", "")).strip().lower()
    pw = str(d.get("password", ""))
    name = str(d.get("name", "")).strip()[:80]
    if action == "logout":
        s.execute(
            delete(Ticket).where(Ticket.token == digest(req.cookies.get("fm", "")))
        )
        s.commit()
        r.delete_cookie("fm")
        return {}
    if action in ["verify", "reset"]:
        token = digest(str(d.get("token", "")))
        t = s.get(Ticket, token)
        if not t or t.kind != action or t.expires < now():
            fail("Link expired. Request a new link.")
        u = s.get(User, t.owner)
        if action == "reset":
            if len(pw) < 10:
                fail("Use at least 10 characters.")
            u.password = ph.hash(pw)
            s.execute(delete(Ticket).where(Ticket.owner == u.id))
        else:
            u.verified = 1
            s.delete(t)
        s.commit()
        return {"ok": True}
    if action in ["phone", "google"]:
        if action == "phone":
            phone = d.get("phone", "")
            if not env("TWILIO_SERVICE") or not re.fullmatch(r"\+[0-9]{8,15}", phone):
                fail("Enter phone in international format.")
            rate(("sms", phone), 4)
            code = d.get("code")
            result = svc.fetch(
                "https://verify.twilio.com/v2/Services/"
                + env("TWILIO_SERVICE")
                + ("/VerificationCheck" if code else "/Verifications"),
                method="POST",
                auth=(env("TWILIO_ACCOUNT"), env("TWILIO_TOKEN")),
                data={"To": phone, **({"Code": code} if code else {"Channel": "sms"})},
            )
            if not code:
                return {"sent": True}
            if result["status"] != "approved":
                fail("Invalid OTP.")
            email = "sms" + phone + "@account.invalid"
        else:
            from google.oauth2 import id_token
            from google.auth.transport.requests import Request as GoogleRequest

            if not env("GOOGLE_CLIENT_ID"):
                fail("Configure Google login.")
            try:
                info = id_token.verify_oauth2_token(
                    d["credential"], GoogleRequest(), env("GOOGLE_CLIENT_ID")
                )
            except Exception:
                fail("Invalid Google sign-in.")
            email = "g" + info["sub"] + "@account.invalid"
            name = info.get("name", "Farmer")
        u = s.scalar(select(User).filter_by(email=email))
        if not u:
            u = User(
                email=email,
                name=name or "Farmer",
                password=ph.hash(secrets.token_urlsafe(32)),
                verified=1,
            )
            s.add(u)
            s.flush()
        return login(s, u, r)
    if (
        not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email)
        or email.endswith(".invalid")
        or len(email) > 254
    ):
        fail("Enter a valid email.")
    u = s.scalar(select(User).filter_by(email=email))
    if action == "forgot":
        if u:
            sendlink(s, u, "reset")
        return {"ok": True}
    if action == "register":
        if u:
            fail("Email already used. Try signing in.")
        if len(pw) < 10 or not name:
            fail("Enter your name and a password with at least 10 characters.")
        language = str(d.get("language", "en"))
        if language not in ("en", "te", "hi", "ta"):
            fail("Choose a supported language.")
        phone = str(d.get("contact", "")).strip()
        if phone and not re.fullmatch(r"\+?[0-9 ()-]{7,21}", phone):
            fail("Check your phone number.")
        prefs = {"language": language, "contact": phone,
                 "experience": str(d.get("experience", "")).strip()[:80]}
        u = User(email=email, name=name, password=ph.hash(pw), prefs=prefs)
        s.add(u)
        s.flush()
        sendlink(s, u, "verify")
    elif action != "login" or not verify(u, pw):
        fail("Check your email and password.")
    return login(s, u, r)


def role(u):
    return u.verified and u.email in env("REVIEWERS").split(",")


@app.get("/api/me")
def me(u: Account, s: DB):
    return dict(
        id=u.id,
        name=u.name,
        email=u.email,
        verified=u.verified,
        prefs=u.prefs,
        reviewer=bool(role(u)),
        experts=bool(env("REVIEWERS")),
        sessions=[
            x.expires
            for x in s.scalars(
                select(Ticket)
                .filter_by(owner=u.id, kind="session")
                .where(Ticket.expires > now())
            )
        ],
    )


@app.post("/api/profile/{action}")
def profile(action: str, d: dict, u: Account, s: DB, req: Request, r: Response):
    if action == "verify" and not u.email.endswith(".invalid"):
        sendlink(s, u, "verify")
        return {}
    if action == "save":
        if not str(d.get("name", "")).strip():
            fail("Name required.")
        u.name = d["name"][:80]
        if not isinstance(d.get("prefs"), dict) or len(json.dumps(d["prefs"])) > 30000:
            fail("Invalid settings.")
        u.prefs = d["prefs"]
    elif action == "revoke":
        s.execute(
            delete(Ticket).where(
                Ticket.owner == u.id, Ticket.token != digest(req.cookies.get("fm", ""))
            )
        )
    elif action in ("password", "remove"):
        if not verify(u, str(d.get("password", ""))):
            fail("Current password is incorrect.")
        if action == "remove":
            if d.get("confirm") != "DELETE":
                fail("Type DELETE to confirm.")
            s.delete(u)
            r.delete_cookie("fm")
        else:
            if len(d.get("new", "")) < 10:
                fail("Use at least 10 characters.")
            u.password = ph.hash(d["new"])
            s.execute(delete(Ticket).where(Ticket.owner == u.id))
            return login(s, u, r)
    else:
        fail("Unknown action")
    s.commit()
    return {}


@app.get("/api/records")
def records(u: Account, s: DB, offset: int = 0):
    return [
        i.obj()
        for i in s.scalars(
            select(Item)
            .filter_by(owner=u.id)
            .order_by(Item.stamp.desc(), Item.id)
            .offset(max(0, offset))
            .limit(250)
        )
    ]


class Entry(BaseModel):
    id: str = Field(default_factory=uid, max_length=60, pattern="^[a-zA-Z0-9_-]+$")
    kind: str
    parent: str | None = None
    data: dict
    version: int = 0


@app.post("/api/records")
def save(d: Entry, u: Account, s: DB):
    if len(json.dumps(d.data)) > 120000:
        fail("Record too large.")
    data = validate(s, u.id, d.kind, d.parent, d.data)
    i = s.scalar(select(Item).filter_by(owner=u.id, id=d.id))
    if (
        i
        and d.version == 0
        and d.data.get("nonce")
        and d.data.get("nonce") == i.data.get("nonce")
    ):
        return i.obj()
    if i and (i.version != d.version or i.kind != d.kind) or not i and d.version:
        fail("This record changed. Reload to resolve the conflict.", 409)
    if not i:
        i = Item(id=d.id, owner=u.id, kind=d.kind)
        s.add(i)
    if i.kind in ["satellite", "device", "chat", "profile"]:
        fail("Read-only type.")
    if i.kind == "observation":
        for k in ["analysis", "image"]:
            data[k] = (i.data or {}).get(k)
    i.parent = d.parent
    i.data = data
    i.stamp = now()
    s.commit()
    return i.obj()


@app.delete("/api/records/{i}")
def erase(i: str, u: Account, s: DB, version: int):
    it = own(s, u.id, i)
    if version != it.version:
        fail("Record changed. Refresh first.", 409)
    s.delete(it)
    s.commit()
    return {}


@app.get("/api/photo/{i}")
def photo(i: str, u: Account, s: DB):
    raw = own(s, u.id, i).photo
    if not raw:
        fail("No image.", 404)
    return Response(raw, media_type="image/jpeg")


@app.post("/api/photo")
async def addphoto(
    u: Account, s: DB, file: UploadFile, payload: Annotated[str, Form()]
):
    d = form_payload(payload)
    kind = d.get("kind", "observation")
    if kind not in ["observation", "profile"]:
        fail("Invalid image type.")
    if d.get("parent") and own(s, u.id, d["parent"]).kind != "field":
        fail("Select field")
    if not isinstance(d.get("id"), str) or not re.fullmatch(
        "[a-zA-Z0-9_-]{10,60}", d["id"]
    ):
        fail("Invalid upload identifier.")
    old = s.scalar(select(Item).filter_by(id=d["id"], owner=u.id, kind=kind))
    if old:
        return old.obj()
    photo = svc.jpeg(await file.read(8 * 1024**2 + 1), file.content_type)
    data = {
        k: str(d.get(k, "")).strip()[:2000]
        for k in ["name", "notes", "date", "crop", "cycle", "follow", "outcome"]
    }
    data.update(name=data["name"] or "Leaf observation", image=True)
    if kind == "profile":
        s.execute(delete(Item).filter_by(kind=kind, owner=u.id))
    i = Item(
        owner=u.id,
        id=d["id"],
        photo=photo,
        kind=kind,
        parent=d.get("parent") or None,
        data=data,
    )
    s.add(i)
    s.commit()
    return i.obj()


@app.post("/api/analyze/{i}")
def analyze(i: str, u: Account, s: DB, force: bool = False):
    it = own(s, u.id, i)
    if it.kind != "observation" or not it.photo:
        fail("Select a saved crop photo.")
    if force or not it.data.get("analysis"):
        langs = {"en": "English", "te": "Telugu", "hi": "Hindi", "ta": "Tamil"}
        lang = langs.get((u.prefs or {}).get("language", "en"), "English")
        it.data = {
            **it.data,
            "analysis": svc.vision(
                it.photo,
                it.data.get("crop", ""),
                it.data.get("notes", ""),
                lang,
            ),
        }
        s.commit()
    return it.obj()


@app.get("/api/places")
def places(q: str, u: Account, worldwide: bool = False):
    if not 2 <= len(q.strip()) <= 130:
        fail("Enter a location.")
    rate(("geocoding", u.id), 24)
    return svc.geocode(q, worldwide)


@app.get("/api/location/reverse")
def location_name(lon: float, lat: float, u: Account):
    rate(("geocoding", u.id), 24)
    return svc.reverse_geocode(lon, lat)


@app.get("/api/health")
def health(s: DB):
    s.execute(select(1))
    return {"status": "ok"}


@app.get("/api/weather")
def weather(lon: float, lat: float, u: Account):
    rate(("weather", u.id), 30)
    return svc.weather(lon, lat)


@app.post("/api/weather/locations")
def weather_locations(d: dict, u: Account, response: Response):
    rate(("geocoding", u.id), 15)
    response.headers["Cache-Control"] = "private, no-store"
    return svc.weather_locations(d.get("query"))


@app.post("/api/weather/forecast")
def location_forecast(d: dict, u: Account):
    # Don't put searched coordinates in access logs.
    lon, lat = svc.coords(d.get("pin"))
    return weather(lon, lat, u)


@app.post("/api/market")
def quotes(d: dict, u: Account):
    return svc.market(d)


@app.post("/api/sky")
def satellite(d: dict, u: Account, s: DB):
    it = own(s, u.id, d.get("field"))
    if it.kind != "field" or not it.data.get("points"):
        fail("Draw a boundary before requesting analysis.")
    result = svc.sentinel(it.data["points"], d.get("layer", "NDVI"), d.get("date"))
    if isinstance(result, dict):
        s.add(
            Item(
                owner=u.id,
                kind="satellite",
                parent=it.id,
                data={k: v for k, v in result.items() if k != "image"},
            )
        )
        s.commit()
    return result


@app.post("/api/chat")
def chat(d: dict, u: Account, s: DB):
    field = d.get("field") or None
    if not field or own(s, u.id, field).kind != "field":
        fail("Choose a field first.")
    items = list(
        s.scalars(
            select(Item)
            .filter_by(parent=field, owner=u.id)
            .order_by(Item.stamp.desc())
            .limit(100)
        )
    )
    ctx = [
        {
            "field": own(s, u.id, field).data.get("name"),
            "crop": own(s, u.id, field).data.get("crop"),
        }
    ] + [
        {
            **{k: v for k, v in i.data.items() if k not in ["pin", "points", "nonce"]},
            "kind": i.kind,
        }
        for i in items
        if i.kind not in ("device", "chat")
    ]
    q = str(d.get("name", "")).strip()[:1800]
    if not q:
        fail("Enter a question.")
    if d.get("ai"):
        if not d.get("consent"):
            fail("Confirm data sharing.")
        pic = own(s, u.id, d["photo"]) if d.get("photo") else None
        if pic and (pic.parent != field or pic.kind != "observation"):
            fail("Choose this field’s observation.")
        answer = svc.advice(
            q, ctx[:25], d.get("lang", "English"), pic.photo if pic else None
        )
    else:
        tasks = [
            i.data.get("date", "") + " · " + i.data["name"]
            for i in items
            if i.kind == "tasks" and not i.data.get("done")
        ]
        types = {
            "soil": "soil",
            "water": "irrigation",
            "photo": "observation",
            "crop": "season",
            "money": "finance",
        }
        key = next((v for k, v in types.items() if k in q.lower()), "tasks")
        answer = (
            "\n".join(sorted(tasks)[:8])
            if key == "tasks"
            else "\n".join(
                str(i.data.get("date", "")) + " · " + i.data["name"]
                for i in items
                if i.kind == key
            )
        )
        if not answer:
            answer = (
                "పనులు లేవు"
                if d.get("lang") == "Telugu"
                else "No matching recent entries."
            )
    i = Item(
        kind="chat",
        owner=u.id,
        parent=field,
        data={
            "name": q,
            "answer": answer,
            "source": (
                ("Gemini" if env("GEMINI_API_KEY") else "Ollama")
                if d.get("ai")
                else "Journal · last 100 records"
            ),
        },
    )
    s.add(i)
    s.commit()
    return i.obj()


@app.get("/api/board")
def board(s: DB, u: Account):
    out = []
    for i in s.scalars(select(Post).order_by(Post.stamp.desc())):
        mine = i.owner == u.id
        if i.kind == "expert" and not (role(u) or mine):
            continue
        if i.data.get("hidden") and not (role(u) or mine):
            continue
        data = {k: v for k, v in i.data.items() if k not in ["flags", "likes"]}
        data.update(
            likes=len(i.data.get("likes", [])),
            flagged=bool(i.data.get("flags")) if role(u) else False,
        )
        out.append(dict(id=i.id, kind=i.kind, data=data, mine=mine, stamp=i.stamp))
    return out


@app.get("/api/board/{i}/image")
def boardimage(i: str, s: DB, u: Account):
    p = s.get(Post, i)
    if (
        not p
        or not p.photo
        or p.data.get("hidden")
        or (p.kind == "expert" and not (role(u) or p.owner == u.id))
    ):
        fail("Photo unavailable.", 404)
    return Response(p.photo, media_type="image/jpeg")


@app.post("/api/board")
async def share(
    s: DB, u: Account, payload: Annotated[str, Form()], file: UploadFile | None = None
):
    d = form_payload(payload)
    k = d.get("kind")
    if not d.get("confirm") or k not in ["listing", "community", "expert"]:
        fail("Confirm what will be shared.")
    if k == "expert" and not env("REVIEWERS"):
        fail("No reviewer configured.")
    p = s.get(Post, d.get("id")) if d.get("id") else Post(owner=u.id, kind=k, data={})
    if not p or u.id != p.owner or k != p.kind:
        fail("Post unavailable.", 404)
    data = {
        key: str(d.get(key, "")).strip()[:1800]
        for key in ["name", "notes", "price", "quantity", "contact", "town"]
    }
    if not data["name"]:
        fail("Enter title.")
    if file:
        p.photo = svc.jpeg(await file.read(8 * 1024**2 + 1), file.content_type)
    p.data = {
        **p.data,
        **data,
        "image": bool(p.photo),
        "status": "Submitted" if k == "expert" else "Published",
    }
    s.add(p)
    s.commit()
    return {}


@app.post("/api/board/{i}")
def reaction(i: str, d: dict, s: DB, u: Account):
    p = s.get(Post, i)
    if not p or (p.kind == "expert" and not (role(u) or p.owner == u.id)):
        fail("Post unavailable.", 404)
    k = d.get("action")
    msg = str(d.get("text", "")).strip()[:1500]
    if k == "delete" and p.owner == u.id:
        s.delete(p)
    elif k == "hide" and role(u):
        p.data = {**p.data, "hidden": not p.data.get("hidden")}
    elif k == "answer" and role(u) and p.kind == "expert":
        p.data = {**p.data, "answer": msg, "status": "Answered" if msg else "Reviewing"}
    elif k == "comments" and msg and p.kind == "community":
        p.data = {**p.data, "comments": [*p.data.get("comments", []), msg]}
    elif k in ["likes", "flags"]:
        vals = set(p.data.get(k, []))
        vals.symmetric_difference_update([u.id])
        p.data = {**p.data, k: list(vals)}
    else:
        fail("Unsupported action.")
    s.commit()
    return {}


@app.post("/api/pair")
def pair(d: dict, s: DB, u: Account):
    if own(s, u.id, d.get("field")).kind != "field":
        fail("Select field.")
    code = secrets.token_urlsafe(32)
    i = Item(
        owner=u.id,
        parent=d["field"],
        kind="device",
        data={"name": str(d.get("name", "ESP32"))[:100], "token_hash": digest(code)},
    )
    s.add(i)
    s.commit()
    return {"topic": f"farmmate/{u.id}/{i.id}", "token": code}


def telemetry(topic, d):
    _, user, device = topic.split("/")
    with Session(svc_engine) as s:
        identify(s, user)
        i = own(s, user, device)
        if i.kind != "device" or not secrets.compare_digest(
            i.data["token_hash"], digest(d["token"])
        ):
            return
        data = {
            k: float(d[k])
            for k in ["moisture", "temperature", "flow", "solar", "battery", "runtime"]
            if k in d
        }
        if not data or not all(
            (-100 if k == "temperature" else 0)
            <= v
            <= (100 if k in ("battery", "moisture") else 1e8)
            for k, v in data.items()
        ):
            return
        s.add(
            Item(
                kind="sensors",
                owner=user,
                parent=i.parent,
                data={
                    **data,
                    "date": datetime.date.today().isoformat(),
                    "name": i.data["name"],
                },
            )
        )
        s.commit()


def mqtt():
    import paho.mqtt.client as mq

    client = mq.Client(mq.CallbackAPIVersion.VERSION2)
    client.tls_set()
    client.username_pw_set(env("MQTT_USER"), env("MQTT_PASSWORD"))
    client.on_connect = lambda c, *args: c.subscribe("farmmate/+/+")

    def receive(c, a, m):
        try:
            telemetry(m.topic, json.loads(m.payload))
        except (Exception,):
            return

    client.on_message = receive
    client.connect_async(env("MQTT_HOST"), 8883)
    client.loop_forever(retry_first_connection=True)


from db import engine as svc_engine

if env("MQTT_HOST"):
    threading.Thread(target=mqtt, daemon=True).start()


@app.post("/api/digest")
def summary(u: Account, s: DB):
    if (
        not u.verified
        or u.prefs.get("emailAlerts") != "yes"
        or u.email.endswith(".invalid")
    ):
        fail("Verify your email and enable email reminders first.")
    rate(("digest", u.id), 2)
    pending = [
        i.data["name"]
        for i in s.scalars(select(Item).filter_by(kind="tasks", owner=u.id))
        if not i.data.get("done")
    ]
    mail(u.email, "FarmMate pending tasks", "\n".join(pending) or "No pending tasks.")
    return {"count": len(pending)}


OUT = ROOT.parent / "frontend" / "out"
if OUT.exists():
    app.mount("/", StaticFiles(directory=OUT, html=True), name="FarmMate")
