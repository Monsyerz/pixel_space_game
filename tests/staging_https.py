"""Exercise a fresh, isolated local staging stack with a verified TLS certificate."""

import argparse
import concurrent.futures
import http.client
import json
import secrets
import ssl
import time
from http.cookies import SimpleCookie

ORIGIN = "https://localhost:18443"
HEADER = {"Origin": ORIGIN, "X-PSA-Request": "1"}


def client(host, port, ca):
    context = ssl.create_default_context(cafile=ca)

    def request(path, data=None, headers=None):
        conn = http.client.HTTPSConnection(host, port, context=context, timeout=10)
        try:
            outgoing = {"Host": "localhost:18443", **(headers or {})}
            if data is not None:
                outgoing["Content-Type"] = "application/json"
            conn.request("GET" if data is None else "POST", "/api/" + path,
                         None if data is None else json.dumps(data), outgoing)
            result = conn.getresponse()
            return result.status, dict(result.getheaders()), json.loads(result.read())
        finally:
            conn.close()

    return request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ca", default=".secrets/staging-tls/ca.pem")
    parser.add_argument("--internal-peer", action="store_true")
    args = parser.parse_args()
    if args.internal_peer:
        request = client("172.29.67.2", 443, args.ca)
        status, _, _ = request("login", {"username": "absent_fixture", "password": "fixture-passphrase"},
                               {**HEADER, "X-Forwarded-For": "198.51.100.99"})
        assert status == 401, status
        print("Second client passed verified HTTPS and reached its own Flask login quota")
        return

    request = client("localhost", 18443, args.ca)
    try:
        client("localhost", 18443, None)("health")
    except ssl.SSLCertVerificationError:
        pass
    else:
        raise AssertionError("The private test CA must not be trusted by default")
    assert request("health")[0] == 200
    hsts = request("session")[1].get("Strict-Transport-Security", "")
    assert "max-age=" in hsts, hsts
    status, _, _ = request("register", {}, {**HEADER, "Origin": "https://elsewhere.example"})
    assert status == 403, status

    username = "staging_" + secrets.token_hex(5)
    credentials = {"username": username, "password": "fixture-only-passphrase"}
    status, response_headers, _ = request("register", credentials, HEADER)
    assert status == 201, status
    cookie = SimpleCookie(response_headers["Set-Cookie"])["psa_session"]
    assert cookie["secure"] and cookie["httponly"] and cookie["samesite"] == "Lax" and not cookie["domain"]
    authorized = {**HEADER, "Cookie": f"psa_session={cookie.value}"}
    status, _, profile = request("import", {"save": {"coins": 180, "ownedItems": ["support-scout-wing"]}}, authorized)
    assert status == 200, status
    status, _, purchase = request("hangar", {
        "revision": profile["revision"], "action": {"kind": "buy", "id": "skin-crimson"}
    }, authorized)
    assert status == 200 and purchase["progress"]["coins"] == 115
    status, _, active = request("runs", {}, authorized)
    assert status == 201
    time.sleep(1.1)
    result = dict(survival=1, kills=1, elites=0, bosses=0, pickups=0, score=100, damage=2, weapons=0)
    result_path = f"runs/{active['runId']}/finish"
    status, _, credited = request(result_path, result, authorized)
    assert status == 200 and credited["credited"] == 1 and credited["profile"]["progress"]["coins"] == 116
    assert request(result_path, result, authorized)[2] == credited
    assert request("logout", {}, authorized)[0] == 200
    assert request("profile", headers=authorized)[0] == 401

    assert request("login", {"username": "absent_fixture", "password": "fixture-passphrase"},
                   {**HEADER, "X-Forwarded-For": "198.51.100.99"})[0] == 401
    def malformed(index):
        return request("register", {}, {**HEADER, "X-Forwarded-For": f"198.51.100.{index + 1}"})

    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
        outcomes = list(pool.map(malformed, range(32)))
    assert any(status == 400 for status, _, _ in outcomes)
    assert any(status == 429 and headers.get("Retry-After") == "2"
               and "error" in body for status, headers, body in outcomes)
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        checks = list(pool.map(lambda _: request("health")[0], range(20)))
    assert checks == [200] * 20, checks
    print("Verified TLS, cookies, origin checks, account writes, replay protection, logout, and ingress 429s")
    print("Synthetic recovery username:", username)


if __name__ == "__main__":
    main()
