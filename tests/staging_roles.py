"""Run under the staging web container's database identity."""

import argparse
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.exc import DBAPIError

from backend.app import create_app
from backend.db import AuthLimit, database_engine
from backend.security import auth_scope


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--client-addresses", nargs=2)
    parser.add_argument("--verify-restored")
    args = parser.parse_args()
    engine = database_engine()
    try:
        with engine.connect() as connection:
            assert connection.exec_driver_sql("SELECT current_user").scalar_one() == "pixel_app"
            assert connection.exec_driver_sql(
                "SELECT NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication) "
                "FROM pg_roles WHERE rolname = current_user"
            ).scalar_one()
            connection.rollback()
        for statement in (
            "CREATE TABLE phase7_denied (id int)",
            "CREATE TEMP TABLE phase7_denied (id int)",
            "ALTER TABLE players ADD COLUMN phase7_denied int",
            "DELETE FROM players WHERE false",
            "UPDATE alembic_version SET version_num = version_num",
            "CREATE ROLE phase7_denied",
        ):
            with engine.connect() as connection:
                try:
                    connection.exec_driver_sql(statement)
                except DBAPIError as error:
                    assert getattr(error.orig, "sqlstate", None) == "42501", error
                else:
                    raise AssertionError("Runtime unexpectedly permitted: " + statement)
        if args.client_addresses:
            assert len(set(args.client_addresses)) == 2
            keys = [sha256(f"login:{auth_scope(address)}".encode()).hexdigest()
                    for address in args.client_addresses]
            with engine.connect() as connection:
                found = set(connection.execute(select(AuthLimit.key).where(AuthLimit.key.in_(keys))).scalars())
                assert found == set(keys), found
                fake = sha256(b"login:198.51.100.99").hexdigest()
                assert connection.execute(select(AuthLimit.key).where(AuthLimit.key == fake)).first() is None
            print("Two actual peers used independent application quota keys; forged address did not")
    finally:
        engine.dispose()
    if args.verify_restored:
        app = create_app()
        with app.test_client() as client:
            status = client.post("/api/login", json={"username": args.verify_restored, "password": "fixture-only-passphrase"},
                                 headers={"X-PSA-Request": "1"}, base_url="https://localhost:18443")
            assert status.status_code == 200, status.json
            assert status.json["progress"]["coins"] == 116
            profile = client.get("/api/engagement", base_url="https://localhost:18443")
            assert profile.json["profile"]["runs"] == 1
            assert any(card["id"] == "collection-bronze" and card["unlockedAt"]
                       for card in profile.json["achievements"])
        app.extensions["pixel_engine"].dispose()
        print("Restored account, wallet, flight and achievement verified as restricted runtime")
    print("Runtime role blocked schema changes, unauthorized deletes and role administration")


if __name__ == "__main__":
    main()
