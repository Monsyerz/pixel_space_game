# Pixel Space Assault v1.0.0 — Local Release

Pixel Space Assault is a retro-inspired browser space shooter built for quick arcade runs and long-term pilot progression. Version 1.0.0 is complete for local play.

## Gameplay

- Survive endless waves, elite lock-on attacks, and recurring bosses with Overdrive phases.
- Choose from six free starting weapons, discover six weapon evolutions, and unlock three support drones.
- Spend earned coins in the Hangar on permanent pilot and weapon upgrades, ship skins, and engine trails.

## Accounts and progression

- Play as a guest with a browser-local save, or sign in to persist progression in PostgreSQL. Eligible guest saves can be copied into a new account.
- Pilot Records includes 28 achievements, daily and weekly challenges, career stats, flight history, and opt-in leaderboards.

## Technical architecture

The game runs in vanilla JavaScript on HTML Canvas. Waitress serves the Flask API, SQLAlchemy handles database access, and Alembic applies PostgreSQL migrations before the web service starts. Docker Compose provides a loopback stack and a persistent database volume. Optional Nginx HTTPS staging adds trusted proxy handling, ingress limits, secure cookies, and restricted database roles.

## Testing and verification

All three CI jobs passed on the tagged commit, including JavaScript and Python regressions, PostgreSQL integration and migrations, Playwright desktop and emulated touch, Compose health and restart persistence, and local HTTPS staging with an isolated backup and restore. Phase 6 manual acceptance passed 9/9. [Verified release CI](https://github.com/Monsyerz/pixel_space_game/actions/runs/46511147425)

## Start locally

1. Unpack the source archive or check out the v1.0.0 tag.
2. Install Docker with Compose v2. Copy .env.example to .env and set a unique POSTGRES_PASSWORD.
3. From the project directory, run:

```sh
docker compose up --build --wait
```

Open [the game](http://127.0.0.1:8080/). Choose **Start Game** for guest mode or **Account → Register** for persistent progression. Use `docker compose stop` to stop the services and retain the database volume. See the [local release guide](https://github.com/Monsyerz/pixel_space_game/blob/v1.0.0/LOCAL_RELEASE.md) for staging, testing, and recovery.

## Known limitations

Physical-device testing remains unverified. The server checks client-reported combat for plausibility, so leaderboards are intended for recreational use. Public hosting, publicly trusted HTTPS certificates, encrypted off-host backups, and external monitoring are outside this local release.
