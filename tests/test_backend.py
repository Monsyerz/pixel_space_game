import os
import secrets
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from alembic import command
from alembic.config import Config
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app import COOKIE, create_app
from backend.db import Player, database_url

HEADER = {"X-PSA-Request": "1"}
PASSWORD = "test-only-passphrase"


class BackendTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.directory.cleanup)
        cls.url = os.getenv("PSA_TEST_DATABASE_URL")
        if not cls.url and os.getenv("PSA_TEST_USE_POSTGRES") == "1":
            configured = database_url()
            cls.url = configured if isinstance(configured, str) else configured.render_as_string(hide_password=False)
            if not cls.url.startswith("postgresql"):
                raise RuntimeError("PSA_TEST_USE_POSTGRES requires a PostgreSQL configuration.")
        cls.url = cls.url or "sqlite:///" + str(Path(cls.directory.name) / "qa.sqlite3")
        with patch.dict(os.environ, {"DATABASE_URL": cls.url}):
            command.upgrade(Config("alembic.ini"), "head")
        cls.app = create_app(cls.url)
        cls.app.testing = True
        cls.addClassCleanup(cls.app.extensions["pixel_engine"].dispose)

    def setUp(self):
        self.client = self.app.test_client()
        self.client.environ_base["REMOTE_ADDR"] = "10." + ".".join(str(value) for value in secrets.token_bytes(3))
        self.name = "pilot_" + secrets.token_hex(5)

    def post(self, path, data=None, client=None):
        return (client or self.client).post("/api/" + path, json=data or {}, headers=HEADER)

    def register(self):
        response = self.post("register", {"username": self.name, "password": PASSWORD})
        self.assertEqual(response.status_code, 201, response.json)
        return response.json

    def import_progress(self, **changes):
        response = self.post("import", {"save": changes})
        self.assertEqual(response.status_code, 200, response.json)
        return response.json

    def test_authentication_cookie_logout_and_account_isolation(self):
        self.assertEqual(self.client.get("/api/profile").status_code, 401)
        self.assertEqual(self.client.post("/api/register", json={}).status_code, 415)
        profile = self.register()
        self.assertNotIn("password", profile)
        token = self.client.get_cookie(COOKIE)
        self.assertTrue(token.http_only)
        self.assertEqual(token.same_site, "Lax")
        with Session(self.app.extensions["pixel_engine"]) as db:
            player = db.execute(select(Player).where(Player.id == profile["id"])).scalar_one()
            self.assertNotEqual(player.password_hash, PASSWORD)
        self.assertEqual(self.post("register", {"username": self.name.upper(), "password": PASSWORD}).status_code, 409)
        self.assertEqual(self.post("logout").status_code, 200)
        self.client.set_cookie(COOKIE, token.value)
        self.assertEqual(self.client.get("/api/profile").status_code, 401)
        self.assertEqual(self.post("login", {"username": self.name, "password": "incorrect"}).status_code, 401)
        self.assertEqual(self.post("login", {"username": self.name.upper(), "password": PASSWORD}).status_code, 200)
        self.assertEqual(self.app.test_client().get("/api/profile").status_code, 401)

    def test_cross_origin_and_cross_site_writes_are_rejected(self):
        for source in ("https://other.example", "null"):
            response = self.client.post("/api/logout", json={}, headers={**HEADER, "Origin": source})
            self.assertEqual(response.status_code, 403)
        response = self.client.post("/api/logout", json={}, headers={**HEADER, "Sec-Fetch-Site": "cross-site"})
        self.assertEqual(response.status_code, 403)
        response = self.client.post("/api/logout", json={}, headers={**HEADER, "Origin": "http://localhost"})
        self.assertEqual(response.status_code, 200)

    def test_public_https_requires_secure_cookies_and_uses_configured_origin(self):
        with patch.dict(os.environ, {"PUBLIC_ORIGIN": "https://play.example", "COOKIE_SECURE": "0"}):
            with self.assertRaisesRegex(RuntimeError, "COOKIE_SECURE"):
                create_app(self.url)
        with patch.dict(os.environ, {"PUBLIC_ORIGIN": "https://play.example/", "COOKIE_SECURE": "1"}):
            app = create_app(self.url)
        try:
            client = app.test_client()
            client.environ_base["REMOTE_ADDR"] = self.client.environ_base["REMOTE_ADDR"]
            response = client.post("/api/register", base_url="http://internal:8080",
                                   json={"username": self.name, "password": PASSWORD},
                                   headers={**HEADER, "Origin": "https://play.example"})
            self.assertEqual(response.status_code, 201, response.json)
            cookie = client.get_cookie(COOKIE, domain="internal")
            self.assertTrue(cookie.secure and cookie.http_only)
            self.assertEqual(response.headers["Strict-Transport-Security"], "max-age=31536000")
            csp = client.get("/").headers["Content-Security-Policy"]
            self.assertIn("frame-ancestors 'none'", csp)
            self.assertNotIn("unsafe-inline", csp)
        finally:
            app.extensions["pixel_engine"].dispose()

    def test_auth_limits_survive_app_recreation_and_ignore_untrusted_forwarded_ip(self):
        remote = self.client.environ_base["REMOTE_ADDR"]
        limits = {"login": (2, 60), "register": (2, 60)}
        invalid = {"username": self.name, "password": "incorrect"}
        with patch.dict(self.app.config, {"AUTH_LIMITS": limits}), patch("backend.app.time.time", return_value=1200):
            for _ in range(2):
                self.assertEqual(self.post("login", invalid).status_code, 401)
        restarted = create_app(self.url)
        restarted.config["AUTH_LIMITS"] = limits
        try:
            client = restarted.test_client()
            client.environ_base["REMOTE_ADDR"] = remote
            with patch("backend.app.time.time", return_value=1205):
                blocked = client.post("/api/login", json=invalid, headers={**HEADER, "X-Forwarded-For": "198.51.100.9"})
                self.assertEqual(blocked.status_code, 429)
                self.assertEqual(blocked.headers["Retry-After"], "55")
                self.assertEqual(self.post("register", {"username": self.name, "password": PASSWORD}, client).status_code, 201)
            with patch("backend.app.time.time", return_value=1260):
                self.assertEqual(self.post("login", invalid, client).status_code, 401)
        finally:
            restarted.extensions["pixel_engine"].dispose()

    def test_migration_is_one_time_and_sanitized(self):
        self.register()
        result = self.import_progress(
            coins=150, totalKills=12, selectedWeapon="weapon-twin-laser",
            selectedSkin="skin-crimson", ownedItems=["skin-crimson", {}, "unknown"],
            weaponUpgrades={"shotgun": {"damage": 4}}, pilotUpgrades={"health": 99},
            discoveredEvolutions=["laser", "laser", "invalid"], runRecords={"bosses": 2},
        )
        progress = result["progress"]
        self.assertEqual(progress["coins"], 150)
        self.assertEqual(progress["runRecords"]["bosses"], 2)
        self.assertEqual(progress["selectedWeapon"], "shotgun")
        self.assertEqual(progress["selectedSkin"], "skin-crimson")
        self.assertEqual(progress["weaponUpgrades"]["shotgun"]["damage"], 4)
        self.assertEqual(progress["pilotUpgrades"]["health"], 3)
        self.assertEqual(progress["discoveredEvolutions"], ["laser"])
        self.assertNotIn("unknown", progress["ownedItems"])
        self.assertFalse(result["canImport"])
        self.assertEqual(self.post("import", {"save": {"coins": 99}}).status_code, 409)

    def test_server_prices_stale_purchase_and_persistence(self):
        self.register()
        account = self.import_progress(coins=120)
        buy = {"revision": account["revision"], "action": {"kind": "buy", "id": "skin-crimson", "price": -200}}
        result = self.post("hangar", buy)
        self.assertEqual(result.status_code, 200, result.json)
        self.assertEqual(result.json["progress"]["coins"], 40)
        self.assertEqual(self.post("hangar", buy).status_code, 409)
        revision = result.json["revision"]
        equip = {"revision": revision, "action": {"kind": "equip", "id": "skin-neon-ghost"}}
        self.assertEqual(self.post("hangar", equip).status_code, 409)
        expensive = {"revision": revision, "action": {"kind": "weapon", "id": "laser", "stat": "damage"}}
        self.assertEqual(self.post("hangar", expensive).status_code, 409)
        pilot = self.post("hangar", {"revision": revision, "action": {"kind": "pilot", "id": "health"}})
        self.assertEqual(pilot.json["progress"]["coins"], 5)
        self.assertEqual(pilot.json["progress"]["pilotUpgrades"]["health"], 1)

        restarted = create_app(self.url)
        try:
            client = restarted.test_client()
            client.set_cookie(COOKIE, self.client.get_cookie(COOKIE).value)
            profile = client.get("/api/profile").json
            self.assertEqual(profile["progress"]["coins"], 5)
            self.assertIn("skin-crimson", profile["progress"]["ownedItems"])
        finally:
            restarted.extensions["pixel_engine"].dispose()

    def test_concurrent_purchases_serialize(self):
        if self.app.extensions["pixel_engine"].dialect.name != "postgresql":
            self.skipTest("row locks require PostgreSQL")
        self.register()
        profile = self.import_progress(coins=120)
        token = self.client.get_cookie(COOKIE).value

        def buy(item):
            with self.app.test_client() as client:
                client.set_cookie(COOKIE, token)
                return self.post("hangar", {"revision": profile["revision"], "action": {"kind": "buy", "id": item}}, client).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(buy, ["skin-crimson", "skin-neon-ghost"])), [200, 409])
        current = self.client.get("/api/profile").json["progress"]
        self.assertIn(current["coins"], [0, 40])

    def test_run_limits_reward_and_replay(self):
        self.register()
        self.import_progress(coins=10, pilotUpgrades={"coins": 2})
        with patch("backend.app.time.time", return_value=1000):
            run = self.post("runs").json["runId"]
        totals = {"survival": 90, "kills": 8, "elites": 1, "bosses": 1, "pickups": 3,
                  "score": 3200, "damage": 70, "weapons": 2, "coins": 99999, "discoveries": ["laser"]}
        with patch("backend.app.time.time", return_value=1000):
            self.assertEqual(self.post(f"runs/{run}/finish", {**totals, "survival": 0, "bosses": 0,
                                                             "kills": 1, "elites": 0}).status_code, 400)
        with patch("backend.app.time.time", return_value=1090):
            self.assertEqual(self.post(f"runs/{run}/finish", {**totals, "kills": 900}).status_code, 400)
            claim = self.post(f"runs/{run}/finish", totals)
            self.assertEqual(claim.status_code, 200, claim.json)
            self.assertEqual(claim.json["credited"], 38)
            self.assertEqual(claim.json["profile"]["progress"]["coins"], 48)
            self.assertEqual(claim.json["profile"]["progress"]["discoveredEvolutions"], ["laser"])
            self.assertEqual(self.post(f"runs/{run}/finish", totals).json, claim.json)
            active = self.post("runs").json["runId"]
            self.assertNotEqual(self.post("runs").json["runId"], active)
            self.assertEqual(self.post(f"runs/{active}/finish", totals).status_code, 409)
