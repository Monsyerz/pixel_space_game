"""Grant only the operations required by the local staging application."""

from backend.db import database_engine

GRANTS = (
    "GRANT USAGE ON SCHEMA public TO pixel_app",
    "GRANT SELECT ON alembic_version TO pixel_app",
    "GRANT SELECT, INSERT, UPDATE ON players, runs TO pixel_app",
    "GRANT SELECT, INSERT, DELETE ON logins TO pixel_app",
    "GRANT SELECT, INSERT, UPDATE, DELETE ON auth_limits TO pixel_app",
    "GRANT SELECT, INSERT ON run_summaries, run_evolutions, engagement_rewards TO pixel_app",
)


def main():
    engine = database_engine()
    try:
        with engine.begin() as connection:
            for statement in GRANTS:
                connection.exec_driver_sql(statement)
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
