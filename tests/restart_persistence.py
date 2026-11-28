"""Verify a disposable account and its session survive a service restart."""

import argparse
import json
import secrets
import subprocess
import time
from http.cookiejar import CookieJar
from urllib.error import URLError
from urllib.request import HTTPCookieProcessor, Request, build_opener


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_url")
    parser.add_argument("restart", nargs=argparse.REMAINDER, help="restart command and arguments")
    args = parser.parse_args()
    if not args.restart:
        parser.error("Specify a restart command, for example docker compose restart db web.")
    client = build_opener(HTTPCookieProcessor(CookieJar()))

    def api(path, data=None):
        headers = {"Content-Type": "application/json", "X-PSA-Request": "1"}
        request = Request(args.base_url.rstrip("/") + "/api/" + path,
                          None if data is None else json.dumps(data).encode(), headers)
        with client.open(request, timeout=5) as response:
            return json.load(response)

    api("register", {"username": "restart_" + secrets.token_hex(5), "password": secrets.token_urlsafe(24)})
    profile = api("import", {"save": {"coins": 100, "discoveredEvolutions": ["laser"],
                                       "ownedItems": ["support-scout-wing"]}})
    profile = api("hangar", {"revision": profile["revision"], "action": {"kind": "buy", "id": "skin-crimson"}})
    assert [reward["id"] for reward in profile["engagementRewards"]] == ["collection-bronze"]
    run_id = api("runs", {})["runId"]
    result_path = f"runs/{run_id}/finish"
    time.sleep(1.1)
    results = dict(survival=1, kills=1, elites=0, bosses=0, pickups=0, score=100, damage=2, weapons=0)
    assert api(result_path, results)["credited"] == 1
    engagement = api("engagement")
    assert engagement["profile"]["runs"] == 1 and engagement["profile"]["xp"] == 2

    subprocess.run(args.restart, check=True)
    deadline = time.monotonic() + 60
    while True:
        try:
            api("health")
            break
        except (OSError, URLError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)

    saved = api("profile")
    assert saved["id"] == profile["id"]
    assert saved["progress"]["coins"] == 36
    assert saved["progress"]["totalKills"] == 1
    assert saved["progress"]["discoveredEvolutions"] == ["laser"]
    assert "skin-crimson" in saved["progress"]["ownedItems"]
    assert api(result_path, results)["profile"] == saved
    restored = api("engagement")
    assert restored["profile"] == engagement["profile"]
    assert restored["achievements"] == engagement["achievements"]
    print("Verified account, session, flight history, achievements, and idempotent rewards after restart.")


if __name__ == "__main__":
    main()
