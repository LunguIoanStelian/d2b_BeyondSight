"""d2b BeyondSight - MVP demo (Flask + SQLite + PWA).

Ruleaza local: python3 app.py (port 5000).
In docker: gunicorn -w 2 -b 0.0.0.0:5000 app:app
"""
import hmac
import json
import os
import random
import sqlite3
import time
from datetime import datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo
    TZ_LOCAL = ZoneInfo("Europe/Bucharest")
except Exception:            # tzdata lipsa -> offset fix EET
    TZ_LOCAL = timezone(timedelta(hours=2))

from flask import (Flask, abort, flash, jsonify, redirect, render_template,
                   request, session, url_for)
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("DATABASE_PATH", os.path.join(BASE_DIR, "app.db"))
# SEED_*_EMAIL (env NOI, create prin API) = emailurile reale, care
# supravietuiesc redeploy-urilor; fallback la ADMIN_EMAIL / MVP_USER_EMAIL
ADMIN_EMAIL = (os.environ.get("SEED_ADMIN_EMAIL")
               or os.environ.get("ADMIN_EMAIL", "admin@demo.ro"))
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "ChangeMe123!")
# Seed configurabil (env NOI, create prin API): supravietuiesc redeploy-urilor
# chiar daca randul vechi ADMIN_PASSWORD nu poate fi updatat (fara rută PATCH).
SEED_ADMIN_PASSWORD = os.environ.get("MVP_ADMIN_PASSWORD") or ADMIN_PASSWORD
SEED_USER_EMAIL = ((os.environ.get("SEED_USER_EMAIL")
                    or os.environ.get("MVP_USER_EMAIL")) or "").strip().lower()
SEED_USER_PASSWORD = os.environ.get("MVP_USER_PASSWORD") or ""
SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-change-me")

app = Flask(__name__)
app.secret_key = SECRET_KEY
# in spatele Traefik/Cloudflare: proto/host reali provin din headers
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get(
    "SESSION_SECURE", "0") == "1"

VERSION = "0.6.0"


def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with db() as conn:
        # DDL: 3 tabele ca SQL curat (users + gps_points + pulse_history)
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user'
                    CHECK (role IN ('admin','user')),
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS gps_points (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                accuracy REAL,
                device TEXT,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS pulse_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts TEXT NOT NULL,
                ana_bpm INTEGER,
                ana_state TEXT,
                ioana_bpm INTEGER,
                ioana_state TEXT
            );
            """
        )
        # seed ISTORIC PULS: 12 ore in urma, ora de ora, DUPA PROGRAM
        if conn.execute("SELECT COUNT(*) AS n FROM pulse_history"
                        ).fetchone()["n"] == 0:
            def _ana_slot(h):
                if h >= 22.5 or h < 7:
                    return ("somn", random.randint(54, 59))
                if 10.5 <= h < 11:
                    return ("plimbare scurtă (în afara razei)", None)
                if (7.75 <= h < 8.25) or (13 <= h < 14) \
                        or (19 <= h < 22):
                    # seara, la televizor: pulsul urca (78-93)
                    return ("știrile de seară",
                            random.randint(78, 93))
                return ("acasă", random.randint(59, 66))

            def _ioana_slot(h, weekday):
                wfh = (weekday == 2)      # miercurea: lucreaza de acasa
                if h >= 22 or h < 7.5:
                    return ("somn", random.randint(54, 60))
                if wfh:
                    if h < 8.75:
                        return ("pregătire (WFH)", random.randint(64, 70))
                    if h < 17:
                        return ("lucrează de acasă", random.randint(64, 74))
                    if h < 18.25:
                        return ("program terminat acasă",
                                random.randint(64, 72))
                    return ("acasă", random.randint(63, 72))
                if h < 8.75:
                    return ("în drum spre serviciu", None)
                if h < 17:
                    return ("la serviciu 09:00-17:00", None)
                if h < 18.25:
                    return ("în drum spre casă", None)
                return ("acasă", random.randint(63, 76))

            now_loc = datetime.now(TZ_LOCAL)
            hist_rows = []
            for k in range(12):
                slot = now_loc - timedelta(hours=k)
                hh = slot.hour + slot.minute / 60
                a_st, a_bp = _ana_slot(hh)
                i_st, i_bp = _ioana_slot(hh, slot.weekday())
                hist_rows.append((
                    slot.astimezone(timezone.utc).isoformat(),
                    a_bp, a_st, i_bp, i_st))
            conn.executemany(
                "INSERT INTO pulse_history (ts, ana_bpm, ana_state,"
                " ioana_bpm, ioana_state) VALUES (?,?,?,?,?)", hist_rows)

        # Istoric check-in DEMO: in jurul blocului Aleea Rasinari 4,
        # Cluj (46.7613443, 23.6152365 = 'apartaments' in OSM).
        # FARA seed de random -> fiecare pornire/ redeploy produce date
        # DIFERITE (jitter + timestamp-uri raspandite in ultimele 12h).
        if conn.execute("SELECT COUNT(*) AS n FROM gps_points"
                        ).fetchone()["n"] == 0:
            home = (46.7613443, 23.6152365)
            # Check-in-uri generate DUPA PROGRAMUL real al fiecareia,
            # doar cand sunt ACASA (senzorii nu vad in afara) si cu
            # raza MICĂ (apartamentul e mic):
            #  Ana (pensionara): 07:45-10:24, 11:03-16:24, 18:12-22:12
            #    (fara plimbarea 10:30-11:00; stiri 13 si 19-22 = acasa)
            #  Ioana: 05:36-07:42 (inainte de plecare) +
            #    18:24-21:54 (dupa serviciu); WFH miercurea = acasa
            ANA_W = [(7.75, 10.4), (11.05, 16.4), (18.2, 22.2)]
            IOANA_W = [(18.4, 21.9), (5.6, 7.7)]
            plan = []
            for who, wins, rad in (("Ana", ANA_W, 0.00012),
                                   ("Ioana", IOANA_W, 0.00015)):
                order = list(wins)
                random.shuffle(order)
                for k in range(3):
                    plan.append((who, [order[k % len(order)]], rad))
            now_loc = datetime.now(TZ_LOCAL)
            rows = []
            for who, windows, rad in plan:
                w0, w1 = random.choice(windows)
                hour = random.uniform(w0, w1)
                when_loc = now_loc.replace(
                    hour=int(hour) % 24,
                    minute=int((hour % 1) * 60),
                    second=random.randint(0, 59), microsecond=0)
                if when_loc > now_loc:
                    when_loc -= timedelta(days=1)
                lat = home[0] + random.uniform(-rad, rad)
                lng = home[1] + random.uniform(-rad, rad)
                acc = round(random.uniform(5.0, 18.0), 1)
                when = when_loc.astimezone(timezone.utc).isoformat()
                rows.append((lat, lng, acc,
                             who + " - telefon (demo)", when))
            conn.executemany(
                "INSERT INTO gps_points (user_id, lat, lng, accuracy,"
                " device, created_at) VALUES (1,?,?,?,?,?)", rows)
        row = conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()
        if row["n"] == 0:
            now = datetime.now(timezone.utc).isoformat()
            conn.execute(
                "INSERT INTO users (email, password_hash, role, created_at)"
                " VALUES (?,?,?,?)",
                (ADMIN_EMAIL.lower(),
                 generate_password_hash(SEED_ADMIN_PASSWORD),
                 "admin", now))
        # user simplu seed (doar daca env-urile MVP_USER_* sunt setate)
        if SEED_USER_EMAIL and SEED_USER_PASSWORD:
            exists = conn.execute("SELECT id FROM users WHERE email=?",
                                  (SEED_USER_EMAIL,)).fetchone()
            if not exists:
                conn.execute(
                    "INSERT INTO users (email, password_hash, role,"
                    " created_at) VALUES (?,?,?,?)",
                    (SEED_USER_EMAIL,
                     generate_password_hash(SEED_USER_PASSWORD),
                     "user",
                     datetime.now(timezone.utc).isoformat()))
    os.chmod(DB_PATH, 0o600)


def current_user():
    uid = session.get("uid")
    if not uid:
        return None
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    return dict(row) if row else None


def login_required(fn):
    from functools import wraps

    @wraps(fn)
    def wrapper(*a, **kw):
        if not session.get("uid"):
            if request.path.startswith("/api/"):
                return jsonify(ok=False, error="neautentificat"), 401
            return redirect(url_for("login", next=request.path))
        return fn(*a, **kw)

    return wrapper


def admin_required(fn):
    from functools import wraps

    @wraps(fn)
    def wrapper(*a, **kw):
        user = current_user()
        if not user:
            if request.path.startswith("/api/"):
                return jsonify(ok=False, error="neautentificat"), 401
            return redirect(url_for("login"))
        if user["role"] != "admin":
            if request.path.startswith("/api/"):
                return jsonify(ok=False, error="admin obligatoriu"), 403
            abort(403)
        return fn(*a, **kw)

    return wrapper


@app.after_request
def security_headers(resp):
    # HTML/profil: fara cache (browserul a servit pagini vechi fara asta)
    if not request.path.startswith("/static/"):
        resp.headers.setdefault("Cache-Control", "no-store")
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    if request.path.startswith("/static/"):
        resp.headers.setdefault("Cache-Control", "public, max-age=3600")
    return resp


@app.route("/healthz")
def healthz():
    # GET + HEAD (monitoring-ul trimite HEAD)
    return jsonify(ok=True, status="ok", version=VERSION)


@app.route("/")
@login_required
def index():
    user = current_user()
    with db() as conn:
        n_users = conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"]
        pts = conn.execute(
            "SELECT g.*, u.email FROM gps_points g "
            "LEFT JOIN users u ON u.id=g.user_id "
            "ORDER BY g.created_at DESC LIMIT 20").fetchall()
        pts = [dict(_p) | {
            "local": datetime.fromisoformat(_p["created_at"])
            .astimezone(TZ_LOCAL).strftime("%Y-%m-%d %H:%M")
        } for _p in pts]
        n_pts = conn.execute("SELECT COUNT(*) AS n FROM "
                             "gps_points").fetchone()["n"]
        # ISTORIC PULS: ora locala, cele mai noi primele (in blocul with!)
        hist = [dict(_h) | {
            "local": datetime.fromisoformat(_h["ts"])
            .astimezone(TZ_LOCAL).strftime("%H:%M")
        } for _h in conn.execute(
            "SELECT ts, ana_bpm, ana_state, ioana_bpm, ioana_state"
            " FROM pulse_history ORDER BY ts DESC LIMIT 13").fetchall()]
    return render_template("dashboard.html", user=user, n_users=n_users,
                           points=[dict(p) for p in pts], n_points=n_pts,
                           pulse_hist=hist, version=VERSION)


@app.route("/login", methods=["GET", "POST"])
def login():
    error = None
    if request.method == "POST":
        email = (request.form.get("email") or "").strip().lower()
        password = request.form.get("password") or ""
        with db() as conn:
            row = conn.execute("SELECT * FROM users WHERE email=?",
                               (email,)).fetchone()
        if row and check_password_hash(row["password_hash"], password):
            session.clear()
            session["uid"] = row["id"]
            session.permanent = True
            nxt = request.args.get("next") or "/"
            if not nxt.startswith("/"):
                nxt = "/"
            return redirect(nxt)
        error = "Email sau parolă incorecte."
    return render_template("login.html", error=error, version=VERSION)


@app.route("/logout", methods=["POST"])
def logout():
    session.clear()
    return redirect(url_for("login"))


@app.route("/profile", methods=["GET", "POST"])
@login_required
def profile():
    user = current_user()
    msg = err = None
    if request.method == "POST":
        cur = request.form.get("current_password") or ""
        new = request.form.get("new_password") or ""
        with db() as conn:
            row = conn.execute("SELECT * FROM users WHERE id=?",
                               (user["id"],)).fetchone()
        if not check_password_hash(row["password_hash"], cur):
            err = "Parola curentă nu se potrivește."
        elif len(new) < 8:
            err = "Parola nouă trebuie să aibă minim 8 caractere."
        else:
            with db() as conn:
                conn.execute("UPDATE users SET password_hash=? WHERE id=?",
                             (generate_password_hash(new), user["id"]))
            msg = "Parola a fost schimbată."
    return render_template("profile.html", user=user, msg=msg, err=err,
                           version=VERSION)


@app.route("/users", methods=["GET"])
@admin_required
def users_page():
    user = current_user()
    with db() as conn:
        rows = conn.execute("SELECT id, email, role, created_at FROM users "
                            "ORDER BY id").fetchall()
    return render_template("users.html", user=user, users=[dict(r) for r in rows],
                           version=VERSION)


@app.route("/api/auth/login", methods=["POST"])
def api_login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE email=?",
                           (email,)).fetchone()
    if not row or not check_password_hash(row["password_hash"], password):
        return jsonify(ok=False, error="Email sau parolă incorecte."), 401
    session.clear()
    session["uid"] = row["id"]
    session.permanent = True
    return jsonify(ok=True, user={"id": row["id"], "email": row["email"],
                                  "role": row["role"]})


@app.route("/api/auth/logout", methods=["POST"])
def api_logout():
    session.clear()
    return jsonify(ok=True)


@app.route("/api/me")
@login_required
def api_me():
    user = current_user()
    return jsonify(ok=True, user={"id": user["id"], "email": user["email"],
                                  "role": user["role"],
                                  "created_at": user["created_at"]})


@app.route("/api/users", methods=["GET", "POST"])
@admin_required
def api_users():
    with db() as conn:
        if request.method == "GET":
            rows = conn.execute(
                "SELECT id, email, role, created_at FROM users ORDER BY id"
            ).fetchall()
            return jsonify(ok=True, users=[dict(r) for r in rows])
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""
        role = data.get("role") or "user"
        if not email or "@" not in email:
            return jsonify(ok=False, error="Email invalid."), 400
        if len(password) < 8:
            return jsonify(ok=False,
                           error="Parola trebuie să aibă minim 8 caractere."), 400
        if role not in ("admin", "user"):
            return jsonify(ok=False, error="Rol invalid."), 400
        try:
            cur = conn.execute(
                "INSERT INTO users (email, password_hash, role, created_at)"
                " VALUES (?,?,?,?)",
                (email, generate_password_hash(password), role,
                 datetime.now(timezone.utc).isoformat()))
        except sqlite3.IntegrityError:
            return jsonify(ok=False, error="Email deja înregistrat."), 409
        return jsonify(ok=True,
                       user={"id": cur.lastrowid, "email": email,
                             "role": role}), 201


@app.route("/api/users/<int:uid>", methods=["DELETE"])
@admin_required
def api_user_delete(uid):
    me = current_user()
    if uid == me["id"]:
        return jsonify(ok=False,
                       error="Nu îți poți șterge propriul cont."), 400
    with db() as conn:
        row = conn.execute("SELECT id FROM users WHERE id=?", (uid,)).fetchone()
        if not row:
            return jsonify(ok=False, error="User inexistent."), 404
        conn.execute("DELETE FROM users WHERE id=?", (uid,))
        conn.execute("DELETE FROM gps_points WHERE user_id=?", (uid,))
    return jsonify(ok=True)


@app.route("/api/users/<int:uid>/password", methods=["POST"])
@admin_required
def api_user_reset_password(uid):
    data = request.get_json(silent=True) or {}
    new = data.get("new_password") or ""
    if len(new) < 8:
        return jsonify(ok=False,
                       error="Parola trebuie sa aiba minim 8 caractere."), 400
    with db() as conn:
        row = conn.execute("SELECT id FROM users WHERE id=?",
                           (uid,)).fetchone()
        if not row:
            return jsonify(ok=False, error="User inexistent."), 404
        conn.execute("UPDATE users SET password_hash=? WHERE id=?",
                     (generate_password_hash(new), uid))
    return jsonify(ok=True, user_id=uid)


@app.route("/api/gps", methods=["GET", "POST"])
@login_required
def api_gps():
    user = current_user()
    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        try:
            lat = float(data.get("lat"))
            lng = float(data.get("lng"))
        except (TypeError, ValueError):
            return jsonify(ok=False, error="lat/lng obligatorii (numere)."), 400
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
            return jsonify(ok=False, error="Coordonate in afara limitelor."), 400
        accuracy = data.get("accuracy")
        try:
            accuracy = float(accuracy) if accuracy is not None else None
        except (TypeError, ValueError):
            accuracy = None
        device = str(data.get("device") or "web")[:80]
        with db() as conn:
            cur = conn.execute(
                "INSERT INTO gps_points (user_id, lat, lng, accuracy, device,"
                " created_at) VALUES (?,?,?,?,?,?)",
                (user["id"], lat, lng, accuracy, device,
                 datetime.now(timezone.utc).isoformat()))
        return jsonify(ok=True,
                       point={"id": cur.lastrowid, "lat": lat, "lng": lng}), 201
    with db() as conn:
        rows = conn.execute(
            "SELECT g.*, u.email FROM gps_points g "
            "LEFT JOIN users u ON u.id=g.user_id "
            "ORDER BY g.created_at DESC LIMIT 100").fetchall()
    return jsonify(ok=True, points=[dict(r) for r in rows])


@app.route("/api/gps/public")
@login_required
def api_gps_public():
    with db() as conn:
        rows = conn.execute(
            "SELECT lat, lng, accuracy, device, created_at "
            "FROM gps_points ORDER BY id DESC LIMIT 50").fetchall()
    return jsonify(ok=True, points=[dict(r) for r in rows])


# ---------------------------------------------------------------- senzori
# Legatura cu sistemul BeyondSight (ESP32-C6): scriptul
# BeyondSight/scripts/bridge_to_d2b.py trimite starea live aici.
# Autentificare: header X-Sensor-Token == env SENSOR_TOKEN (fara token setat,
# ingestia e OPRITA - nu primim date de la oricine).
SENSOR_TOKEN = os.environ.get("SENSOR_TOKEN", "")
SENSOR_FRESH_S = int(os.environ.get("SENSOR_FRESH_S", "60"))
_SENSOR_KEYS = ("presence", "motion", "breathing_bpm", "breathing_status",
                "pulse_bpm", "pulse_status", "zone", "nodes_alive",
                "nodes_total", "links", "source", "note")


def _sensor_table(conn):
    conn.execute(
        "CREATE TABLE IF NOT EXISTS sensor_state ("
        " id INTEGER PRIMARY KEY CHECK (id = 1),"
        " payload TEXT NOT NULL, received_at TEXT NOT NULL)")


@app.route("/api/sensor", methods=["POST"])
def api_sensor_ingest():
    if not SENSOR_TOKEN:
        return jsonify(ok=False, error="ingestie oprita (SENSOR_TOKEN lipsa)"), 503
    tok = request.headers.get("X-Sensor-Token", "")
    if not hmac.compare_digest(tok, SENSOR_TOKEN):
        return jsonify(ok=False, error="token invalid"), 401
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(ok=False, error="JSON obiect obligatoriu"), 400
    clean = {k: data.get(k) for k in _SENSOR_KEYS if k in data}
    if clean.get("presence") not in ("empty", "present", "unknown", None):
        return jsonify(ok=False, error="presence: empty|present|unknown"), 400
    for k in ("breathing_bpm", "pulse_bpm"):
        v = clean.get(k)
        if v is not None:
            try:
                v = float(v)
            except (TypeError, ValueError):
                return jsonify(ok=False, error=k + " numeric"), 400
            clean[k] = round(v, 1) if 0 < v < 250 else None
    for k in ("zone", "source", "note", "breathing_status", "pulse_status",
              "motion"):
        if clean.get(k) is not None:
            clean[k] = str(clean[k])[:80]
    now = datetime.now(timezone.utc).isoformat()
    with db() as conn:
        _sensor_table(conn)
        conn.execute(
            "INSERT INTO sensor_state (id, payload, received_at) VALUES (1,?,?)"
            " ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,"
            " received_at=excluded.received_at", (json.dumps(clean), now))
    return jsonify(ok=True, received_at=now)


@app.route("/api/sensor/state")
@login_required
def api_sensor_state():
    with db() as conn:
        _sensor_table(conn)
        row = conn.execute("SELECT payload, received_at FROM sensor_state"
                           " WHERE id=1").fetchone()
    if not row:
        return jsonify(ok=True, live=False, reason="nicio data de la senzori")
    age = (datetime.now(timezone.utc)
           - datetime.fromisoformat(row["received_at"])).total_seconds()
    return jsonify(ok=True, live=age <= SENSOR_FRESH_S, age_s=round(age, 1),
                   state=json.loads(row["payload"]),
                   received_at=row["received_at"])


@app.route("/manifest.json")
def manifest():
    return app.send_static_file("manifest.json")


@app.route("/sw.js")
def sw():
    resp = app.send_static_file("sw.js")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


# PWA icons
@app.route("/icons/<path:name>")
def icons(name):
    return app.send_static_file(os.path.join("icons", name))


init_db()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)),
            debug=False)
