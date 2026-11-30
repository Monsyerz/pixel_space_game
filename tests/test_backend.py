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
            awards = claim.json["engagementRewards"]
            self.assertTrue({"longest-bronze", "evolutions-bronze"} <= {award["id"] for award in awards})
            self.assertEqual(claim.json["profile"]["progress"]["coins"], 48 + sum(award["coins"] for award in awards))
            self.assertEqual(claim.json["profile"]["progress"]["discoveredEvolutions"], ["laser"])
            self.assertEqual(self.post(f"runs/{run}/finish", totals).json, claim.json)
            active = self.post("runs").json["runId"]
            self.assertNotEqual(self.post("runs").json["runId"], active)
            self.assertEqual(self.post(f"runs/{active}/finish", totals).status_code, 409)

    def engagement_pilot(self, label):
        client = self.app.test_client()
        client.environ_base["REMOTE_ADDR"] = "10." + ".".join(str(value) for value in secrets.token_bytes(3))
        username = label + "_" + secrets.token_hex(5)
        response = self.post("register", {"username": username, "password": PASSWORD}, client)
        self.assertEqual(response.status_code, 201, response.json)
        return client, username

    def engagement_run(self, finished, client=None, **stats):
        payload = {"survival": 120, "distance": 730, "kills": 40, "bosses": 1, "elites": 1,
                   "pickups": 0, "score": 5200, "damage": 100, "weapons": 1}
        payload.update(stats)
        with patch("backend.app.time.time", return_value=finished - payload["survival"] - 1):
            run = self.post("runs", client=client)
        self.assertEqual(run.status_code, 201, run.json)
        path = f"runs/{run.json['runId']}/finish"
        with patch("backend.app.time.time", return_value=finished):
            result = self.post(path, payload, client)
        self.assertEqual(result.status_code, 200, result.json)
        return path, payload, result.json

    def test_engagement_profile_achievement_and_challenge_reward_once(self):
        from backend.engagement_catalog import challenge_rotation, period_bounds
        self.register()
        # Use a period with a kill challenge so the result tests automatic credit.
        now = next(value for value in range(1780000000, 1781000000, 86400)
                   if any(goal["metric"] == "kills" for goal in challenge_rotation(value, "daily")))
        rotation = challenge_rotation(now, "daily")
        self.assertEqual(rotation, challenge_rotation(period_bounds(now, "daily")[0], "daily"))
        self.assertEqual(len(challenge_rotation(now, "weekly")), 5)
        daily_kills = next(goal for goal in rotation if goal["metric"] == "kills")
        path, payload, claim = self.engagement_run(now, evolutions=["laser"])
        reward_ids = {reward["id"] for reward in claim["engagementRewards"]}
        self.assertTrue({"kills-bronze", "longest-bronze", "evolutions-bronze", daily_kills["id"]} <= reward_ids)
        amount = claim["credited"] + sum(reward["coins"] for reward in claim["engagementRewards"])
        self.assertEqual(claim["profile"]["progress"]["coins"], amount)
        with patch("backend.app.time.time", return_value=now):
            self.assertEqual(self.post(path, payload).json, claim)
            engagement = self.client.get("/api/engagement").json
        profile = engagement["profile"]
        self.assertEqual((profile["runs"], profile["playtime"], profile["kills"], profile["bosses"]), (1, 120, 40, 1))
        self.assertEqual(profile["favoriteWeapon"], "Laser")
        self.assertEqual(profile["records"]["distance"], 730)
        self.assertEqual(profile["recentRuns"][0]["distance"], 730)
        self.assertGreater(profile["xp"], 0)
        self.assertGreater(profile["completion"], 0)
        self.assertEqual(len(engagement["achievements"]), 28)
        self.assertEqual(len(engagement["challenges"]["daily"]), 3)
        self.assertEqual(len(engagement["challenges"]["weekly"]), 5)
        achieved = next(card for card in engagement["challenges"]["daily"] if card["id"] == daily_kills["id"])
        self.assertEqual(achieved["unlockedAt"], now)
        self.assertEqual(achieved["progress"], 40)
        with patch("backend.app.time.time", return_value=daily_kills["resetsAt"]):
            next_day = self.client.get("/api/engagement").json["challenges"]["daily"]
        self.assertTrue(all(card["unlockedAt"] is None and card["progress"] == 0 for card in next_day))
        self.assertNotIn(daily_kills["id"], {card["id"] for card in next_day})

    def test_leaderboards_privacy_periods_and_import_exclusion(self):
        from backend.engagement_catalog import period_bounds
        me = self.register()
        rival, name = self.engagement_pilot("rival")
        guest, _ = self.engagement_pilot("import")
        self.assertEqual(self.post("import", {"save": {"totalKills": 100000, "bossesDefeated": 900,
                         "runRecords": {"kills": 100000, "survival": 9000}}}, guest).status_code, 200)
        for client in (self.client, guest, rival):
            self.assertEqual(self.post("engagement/privacy", {"visible": True}, client).status_code, 200)
        now = 1780000000
        monday = period_bounds(now, "weekly")[0]
        self.engagement_run(monday - 1, rival, distance=850)
        path, payload, _ = self.engagement_run(monday + 150)
        with patch("backend.app.time.time", return_value=monday + 151):
            weekly = self.client.get("/api/leaderboards?period=weekly&metric=distance").json
            all_time = self.client.get("/api/leaderboards?period=all-time&metric=distance").json
            second = self.client.get("/api/leaderboards?period=all-time&metric=distance&page=2").json
            self.assertEqual(self.post(path, payload, rival).status_code, 404)
        self.assertEqual(weekly["entries"], [{"rank": 1, "score": 730, "username": me["username"], "isYou": True}])
        self.assertEqual(all_time["entries"][0]["username"], name)
        self.assertEqual(all_time["personal"], {"rank": 2, "score": 730})
        self.assertEqual(all_time["total"], 2)
        self.assertEqual(second["entries"], [])
        from backend.engagement import leaderboard
        with Session(self.app.extensions["pixel_engine"]) as db:
            player = db.get(Player, me["id"])
            paged = leaderboard(db, player, "all-time", "distance", 2, monday + 151, size=1)
        self.assertEqual(paged["entries"], [{"rank": 2, "score": 730, "username": me["username"], "isYou": True}])
        for metric, score in (("survival", 120), ("kills", 40), ("bosses", 1)):
            with patch("backend.app.time.time", return_value=monday + 151):
                ranked = self.client.get(f"/api/leaderboards?period=weekly&metric={metric}").json
            self.assertEqual(ranked["personal"], {"rank": 1, "score": score})
        self.assertEqual(self.post("engagement/privacy", {"visible": False}).status_code, 200)
        private = self.client.get("/api/leaderboards?period=all-time").json
        self.assertEqual(private["personal"], {"rank": None, "score": 730})
        self.assertNotIn(me["username"], {entry["username"] for entry in private["entries"]})
        self.assertEqual(self.app.test_client().get("/api/engagement").status_code, 401)
        self.assertEqual(self.app.test_client().get("/api/leaderboards").status_code, 401)
        self.assertEqual(self.post("engagement/privacy", {"visible": 1}).status_code, 400)
        self.assertEqual(self.client.get("/api/leaderboards?page=0").status_code, 400)

    def test_concurrent_run_replays_credit_engagement_once(self):
        if self.app.extensions["pixel_engine"].dialect.name != "postgresql":
            self.skipTest("row locks require PostgreSQL")
        self.register()
        token = self.client.get_cookie(COOKIE).value
        payload = dict(survival=80, distance=485, kills=20, bosses=1, elites=0, pickups=0,
                       score=4000, damage=60, weapons=1)
        with patch("backend.app.time.time", return_value=1780000000):
            run_id = self.post("runs").json["runId"]

        def claim(_):
            with self.app.test_client() as client:
                client.set_cookie(COOKIE, token)
                result = self.post(f"runs/{run_id}/finish", payload, client)
                return result.status_code, result.json

        with patch("backend.app.time.time", return_value=1780000080), ThreadPoolExecutor(max_workers=2) as pool:
            first, second = pool.map(claim, [1, 2])
        self.assertEqual(first[0], 200, first)
        self.assertEqual(first, second)
        self.assertEqual(self.client.get("/api/engagement").json["profile"]["runs"], 1)
        self.assertEqual(first[1]["profile"]["progress"]["coins"],
                         first[1]["credited"] + sum(award["coins"] for award in first[1]["engagementRewards"]))

    def test_hangar_awards_permanent_progression_once(self):
        self.register()
        profile = self.import_progress(coins=1000, pilotUpgrades={"health": 2})
        upgrade = {"kind": "pilot", "id": "health"}
        request = {"revision": profile["revision"], "action": upgrade}
        result = self.post("hangar", request).json
        self.assertEqual(result["progress"]["coins"], 1000 - 170 + 15)
        self.assertEqual([award["id"] for award in result["engagementRewards"]], ["upgrades-bronze"])
        self.assertEqual(self.post("hangar", request).status_code, 409)
        next_result = self.post("hangar", {"revision": result["revision"],
                                         "action": {"kind": "pilot", "id": "shield"}}).json
        self.assertEqual(next_result["engagementRewards"], [])
        self.assertEqual(next_result["progress"]["coins"], 1000 - 170 + 15 - 70)

    def test_phase_five_migration_preserves_an_existing_account(self):
        import json
        from sqlalchemy import create_engine, text
        from backend.economy import DEFAULTS

        with tempfile.TemporaryDirectory() as work:
            url = "sqlite:///" + str(Path(work) / "before_phase_five.sqlite3")
            with patch.dict(os.environ, {"DATABASE_URL": url}):
                command.upgrade(Config("alembic.ini"), "20261128_auth_limits")
                engine = create_engine(url)
                try:
                    with engine.begin() as db:
                        db.execute(text("INSERT INTO players "
                                        "(id, username, password_hash, progress, imported, revision) "
                                        "VALUES (:id, 'legacy', 'fixture', :progress, 1, 4)"),
                                   {"id": "7" * 32, "progress": json.dumps({**DEFAULTS, "coins": 329})})
                    command.upgrade(Config("alembic.ini"), "head")
                    with Session(engine) as db:
                        existing = db.get(Player, "7" * 32)
                        self.assertEqual(existing.progress["coins"], 329)
                        self.assertEqual(existing.revision, 4)
                        self.assertTrue(existing.imported)
                        self.assertFalse(existing.leaderboard_opt_in)
                finally:
                    engine.dispose()

    def test_weekly_evolutions_count_distinct_weapons_and_reset_at_monday(self):
        from backend.engagement_catalog import challenge_rotation, period_bounds
        self.register()
        now = next(start + 150 for value in range(1779000000, 1789000000, 604800)
                   for start, _ in [period_bounds(value, "weekly")]
                   if any(goal["metric"] == "evolutions" for goal in challenge_rotation(start, "weekly")))
        goal = next(card for card in challenge_rotation(now, "weekly") if card["metric"] == "evolutions")
        self.engagement_run(now, evolutions=["laser"])
        _, _, duplicate = self.engagement_run(now + 150, evolutions=["laser"])
        self.assertNotIn(goal["id"], {item["id"] for item in duplicate["engagementRewards"]})
        with patch("backend.app.time.time", return_value=now + 151):
            weekly = self.client.get("/api/engagement").json["challenges"]["weekly"]
        self.assertEqual(next(card for card in weekly if card["id"] == goal["id"])["progress"], 1)
        _, _, completed = self.engagement_run(now + 300, evolutions=["shotgun", "railgun"])
        self.assertIn(goal["id"], {item["id"] for item in completed["engagementRewards"]})
        with patch("backend.app.time.time", return_value=goal["resetsAt"]):
            next_week = self.client.get("/api/engagement").json["challenges"]["weekly"]
        self.assertEqual(len(next_week), 5)
        self.assertTrue(all(card["progress"] == 0 and card["unlockedAt"] is None for card in next_week))
        self.assertNotIn(goal["id"], {card["id"] for card in next_week})

    def test_registration_validation_does_not_spend_quota_and_expiry_allows_signup(self):
        options = {"username": self.name, "password": PASSWORD}
        with patch("backend.app.time.time", return_value=1000):
            for _ in range(12):
                self.assertEqual(self.post("register", {**options, "password": "short"}).status_code, 400)
                self.assertEqual(self.post("register", {**options, "username": "???"}).status_code, 400)
            self.assertEqual(self.post("register", options).status_code, 201)
            for _ in range(9):
                self.assertEqual(self.post("register", options).status_code, 409)
            blocked = self.post("register", {**options, "username": self.name + "b"})
            self.assertEqual(blocked.status_code, 429)
            self.assertEqual(blocked.headers["Retry-After"], "600")
        with patch("backend.app.time.time", return_value=1599):
            response = self.post("register", {**options, "username": self.name + "b"})
            self.assertEqual(response.headers["Retry-After"], "1")
        with patch("backend.app.time.time", return_value=1600):
            self.assertEqual(self.post("register", {**options, "username": self.name + "b"}).status_code, 201)
