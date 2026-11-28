import hashlib
import os
import re
import secrets
import time
from copy import deepcopy
from functools import wraps
from pathlib import Path
from uuid import uuid4

from flask import Flask, g, jsonify, request, send_from_directory
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from werkzeug.security import check_password_hash, generate_password_hash

from backend.db import AuthLimit, Login, Player, Run, database_engine
from backend.economy import DEFAULTS, PILOTS, RuleError, hangar_action, import_legacy, run_results
from backend.engagement import (
    LEADERBOARD_METRICS, award_engagement, leaderboard, player_engagement, record_run, recorded_rewards,
)
from backend.security import consume_auth_attempt, public_origin

ROOT = Path(__file__).resolve().parents[1]
COOKIE = "psa_session"
SESSION_SECONDS = 14 * 24 * 60 * 60
USERNAME = re.compile(r"[a-z0-9_]{3,32}")
DUMMY_PASSWORD_HASH = generate_password_hash(secrets.token_urlsafe(32))


def digest(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_app(database_url=None):
    app = Flask(__name__, static_folder=None)
    origin = public_origin(os.getenv("PUBLIC_ORIGIN"))
    secure_cookie = os.getenv("COOKIE_SECURE") == "1"
    if origin and not secure_cookie:
        raise RuntimeError("PUBLIC_ORIGIN requires COOKIE_SECURE=1.")
    app.config.update(
        MAX_CONTENT_LENGTH=64 * 1024, SESSION_COOKIE_SECURE=secure_cookie,
        AUTH_LIMITS={"login": (16, 60), "register": (10, 600)},
    )
    engine = database_engine(database_url)
    sessions = sessionmaker(engine, expire_on_commit=False)
    app.extensions["pixel_engine"] = engine

    @app.before_request
    def prepare_request():
        if request.path.startswith("/api/") and request.method == "POST":
            source = request.headers.get("Origin")
            destination = origin or request.host_url.rstrip("/")
            if request.headers.get("Sec-Fetch-Site") == "cross-site" or (source is not None and source != destination):
                raise RuleError("Cross-origin writes are forbidden.", 403)
            if request.headers.get("X-PSA-Request") != "1" or not request.is_json:
                raise RuleError("Expected a same-origin JSON request.", 415)
            if not isinstance(request.get_json(silent=True), dict):
                raise RuleError("Expected a JSON object.")
        if request.path.startswith("/api/"):
            g.db = sessions()

    @app.after_request
    def headers(response):
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["X-Frame-Options"] = "DENY"
        if request.path == "/":
            response.headers["Content-Security-Policy"] = (
                "default-src 'none'; script-src 'self'; style-src 'self'; "
                "img-src 'self' data:; connect-src 'self'; base-uri 'none'; "
                "form-action 'self'; frame-ancestors 'none'"
            )
        if origin:
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        return response

    @app.teardown_request
    def close_db(_error):
        if db := g.pop("db", None):
            db.close()

    @app.errorhandler(RuleError)
    def handle_rule(error):
        return jsonify(error=str(error)), error.status

    @app.errorhandler(413)
    def handle_too_large(_error):
        return jsonify(error="Request is too large."), 413

    def current_login():
        token = request.cookies.get(COOKIE)
        login = g.db.get(Login, digest(token)) if token and len(token) <= 128 else None
        return login if login and login.expires > int(time.time()) else None

    def authenticated(fn):
        @wraps(fn)
        def wrapped(*args, **kwargs):
            login = current_login()
            if not login:
                raise RuleError("Sign in to continue.", 401)
            return fn(login.player_id, *args, **kwargs)
        return wrapped

    def get_player(player_id, lock=False):
        query = select(Player).where(Player.id == player_id)
        if lock:
            query = query.with_for_update()
        return g.db.execute(query).scalar_one()

    def profile(player):
        return {
            "id": player.id, "username": player.username, "revision": player.revision,
            "canImport": not player.imported and player.revision == 0 and not player.active_run,
            "progress": player.progress,
        }

    def open_session(player, status=200):
        now = int(time.time())
        token = secrets.token_urlsafe(32)
        previous = request.cookies.get(COOKIE)
        if previous and len(previous) <= 128:
            g.db.execute(delete(Login).where(Login.digest == digest(previous)))
        g.db.execute(delete(Login).where(Login.player_id == player.id, Login.expires <= now))
        g.db.add(Login(digest=digest(token), player_id=player.id, expires=now + SESSION_SECONDS))
        g.db.commit()
        response = jsonify(profile(player))
        response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="Lax",
                            secure=app.config["SESSION_COOKIE_SECURE"])
        return response, status

    @app.get("/")
    def index():
        return ROOT.joinpath("index.html").read_text(encoding="utf-8").replace(
            '<meta name="psa-account-server" content="disabled">',
            '<meta name="psa-account-server" content="enabled">',
            1,
        )

    @app.get("/css/<path:name>")
    @app.get("/js/<path:name>")
    def asset(name):
        return send_from_directory(ROOT / request.path.split("/")[1], name)

    @app.get("/api/health")
    def health():
        g.db.execute(text("SELECT 1 FROM players LIMIT 1"))
        return {"status": "ok"}

    def throttle_auth(category):
        limit, seconds = app.config["AUTH_LIMITS"][category]
        retry = consume_auth_attempt(g.db, category, request.remote_addr or "", int(time.time()), limit, seconds)
        if retry:
            return jsonify(error="Too many authentication attempts. Try again later."), 429, {"Retry-After": str(retry)}
        return None

    @app.cli.command("prune-auth-state")
    def prune_auth_state():
        """Remove expired sessions and authentication counters."""
        now = int(time.time())
        with sessions.begin() as db:
            db.execute(delete(Login).where(Login.expires <= now))
            db.execute(delete(AuthLimit).where(AuthLimit.expires <= now))

    @app.post("/api/register")
    def register():
        if limited := throttle_auth("register"):
            return limited
        data = request.get_json()
        username, password = data.get("username"), data.get("password")
        if not isinstance(username, str) or not USERNAME.fullmatch(username.lower()):
            raise RuleError("Use 3–32 letters, digits or underscores for the username.")
        if not isinstance(password, str) or not 12 <= len(password) <= 128:
            raise RuleError("Use a password of 12–128 characters.")
        player = Player(id=uuid4().hex, username=username.lower(), password_hash=generate_password_hash(password),
                        progress=deepcopy(DEFAULTS))
        g.db.add(player)
        try:
            g.db.flush()
        except IntegrityError:
            g.db.rollback()
            raise RuleError("That username is unavailable.", 409) from None
        return open_session(player, 201)

    @app.post("/api/login")
    def login():
        if limited := throttle_auth("login"):
            return limited
        data = request.get_json()
        username, password = data.get("username"), data.get("password")
        if not isinstance(username, str) or not isinstance(password, str) or len(password) > 128 or len(username) > 32:
            raise RuleError("Invalid username or password.", 401)
        player = g.db.execute(select(Player).where(Player.username == username.lower())).scalar_one_or_none()
        valid = check_password_hash(player.password_hash if player else DUMMY_PASSWORD_HASH, password)
        if not player or not valid:
            raise RuleError("Invalid username or password.", 401)
        return open_session(player)

    @app.post("/api/logout")
    def logout():
        if (token := request.cookies.get(COOKIE)) and len(token) <= 128:
            g.db.execute(delete(Login).where(Login.digest == digest(token)))
            g.db.commit()
        response = jsonify(ok=True)
        response.delete_cookie(COOKIE, httponly=True, samesite="Lax", secure=app.config["SESSION_COOKIE_SECURE"])
        return response

    @app.get("/api/session")
    def session_status():
        login = current_login()
        return {"profile": profile(get_player(login.player_id)) if login else None}

    @app.get("/api/profile")
    @authenticated
    def get_profile(player_id):
        return profile(get_player(player_id))

    @app.post("/api/import")
    @authenticated
    def migrate_save(player_id):
        player = get_player(player_id, lock=True)
        if not profile(player)["canImport"]:
            raise RuleError("Import is available once, before account progression begins.", 409)
        data = request.get_json().get("save")
        if not isinstance(data, dict):
            raise RuleError("Expected a legacy save object.")
        player.progress = import_legacy(data)
        player.imported = True
        player.revision += 1
        g.db.commit()
        return profile(player)

    @app.post("/api/hangar")
    @authenticated
    def hangar(player_id):
        player = get_player(player_id, lock=True)
        data = request.get_json()
        if type(data.get("revision")) is not int or data["revision"] != player.revision:
            raise RuleError("Profile changed. Refresh and try again.", 409)
        if not isinstance(data.get("action"), dict):
            raise RuleError("Expected a Hangar action.")
        player.progress = hangar_action(player.progress, data["action"])
        awards = award_engagement(g.db, player, int(time.time()))
        player.revision += 1
        g.db.commit()
        return {**profile(player), "engagementRewards": awards}

    @app.post("/api/runs")
    @authenticated
    def begin_run(player_id):
        player = get_player(player_id, lock=True)
        run = Run(id=uuid4().hex, player_id=player.id, started=int(time.time()),
                  starter=player.progress["selectedWeapon"],
                  coin_bonus=player.progress["pilotUpgrades"]["coins"] * PILOTS["coins"]["step"])
        player.active_run = run.id
        g.db.add(run)
        g.db.commit()
        return {"runId": run.id, "profile": profile(player)}, 201

    @app.post("/api/runs/<run_id>/finish")
    @authenticated
    def finish_run(player_id, run_id):
        player = get_player(player_id, lock=True)
        run = g.db.get(Run, run_id) if re.fullmatch(r"[0-9a-f]{32}", run_id) else None
        if not run or run.player_id != player_id:
            raise RuleError("Run was not found.", 404)
        if run.credited is not None:
            return {"credited": run.credited, "profile": profile(player),
                    "engagementRewards": recorded_rewards(g.db, player.id, run.id)}
        if player.active_run != run.id:
            raise RuleError("This run was replaced by a newer run.", 409)
        now = int(time.time())
        elapsed = min(7200, max(0, now - run.started))
        data = request.get_json()
        progress, credited = run_results(player.progress, data, elapsed, run.coin_bonus)
        evolved = record_run(g.db, run, data, credited, now)
        progress["discoveredEvolutions"] = list(dict.fromkeys(progress["discoveredEvolutions"] + evolved))
        player.progress, run.credited = progress, credited
        award_engagement(g.db, player, now, run.id)
        player.active_run = None
        player.revision += 1
        g.db.commit()
        return {"credited": run.credited, "profile": profile(player),
                "engagementRewards": recorded_rewards(g.db, player.id, run.id)}

    @app.get("/api/engagement")
    @authenticated
    def engagement_status(player_id):
        return player_engagement(g.db, get_player(player_id), int(time.time()))

    @app.post("/api/engagement/privacy")
    @authenticated
    def leaderboard_privacy(player_id):
        visible = request.get_json().get("visible")
        if type(visible) is not bool:
            raise RuleError("Visibility must be true or false.")
        player = get_player(player_id, lock=True)
        player.leaderboard_opt_in = visible
        g.db.commit()
        return {"visible": visible}

    @app.get("/api/leaderboards")
    @authenticated
    def leaderboard_status(player_id):
        period = request.args.get("period", "weekly")
        metric = request.args.get("metric", "distance")
        raw_page = request.args.get("page", "1")
        if (period not in ("weekly", "all-time") or metric not in LEADERBOARD_METRICS
            or not re.fullmatch(r"[1-9][0-9]{0,3}", raw_page)):
            raise RuleError("Invalid leaderboard filters.")
        return leaderboard(g.db, get_player(player_id), period, metric, int(raw_page), int(time.time()))

    return app
