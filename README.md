# Pixel Space Assault

[![Local release v1.0.0](https://img.shields.io/badge/release-v1.0.0-22c55e)](https://github.com/Monsyerz/pixel_space_game/tree/v1.0.0)
[![Game and container CI](https://github.com/Monsyerz/pixel_space_game/actions/workflows/game-ci.yml/badge.svg?branch=main)](https://github.com/Monsyerz/pixel_space_game/actions/workflows/game-ci.yml?query=branch%3Amain)
![JavaScript and Canvas](https://img.shields.io/badge/JavaScript-Canvas-f7df1e)
![Flask](https://img.shields.io/badge/Python-Flask-3776ab)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Docker%20Compose-4169e1)

**A browser-based pixel-art space shooter with endless combat, evolving weapons, and persistent pilot progression.** Inspired by Game Boy-era handheld games, it pairs quick arcade runs with a Hangar worth returning to.

| Main menu | Active combat |
| --- | --- |
| ![Pixel Space Assault main menu](docs/screenshots/main-menu.png) | ![Live combat with enemy ships, projectiles, and the flight HUD](docs/screenshots/combat.png) |
| **Hangar and progression** | **Pilot Records** |
| ![Hangar with pilot upgrade costs and current levels](docs/screenshots/hangar.png) | ![Pilot Records achievements with tiers, progress, and rewards](docs/screenshots/pilot-records.png) |

## Gameplay

- **Survive escalating runs** with elite lock-on attacks and recurring bosses that enter Overdrive.
- **Build a loadout** from six free starters and three unlockable support drones. Collect weapons and XP in combat to discover six evolutions.
- **Upgrade between flights** with permanent pilot and weapon upgrades, ship skins, and engine trails.
- **Play as a guest** with a browser-local save, or sign in to keep progression in PostgreSQL and access Pilot Records. Accounts get 28 achievements, rotating daily and weekly challenges, flight history, and opt-in rankings. Eligible guest saves can be copied into a new account.

## Run locally

Install Docker with Compose v2. From a fresh checkout, copy `.env.example` to `.env` and set a unique `POSTGRES_PASSWORD`. Keep `.env` private and leave the example HTTP settings in place for the standard loopback stack.

```sh
docker compose up --build --wait
```

Open [the game on localhost](http://127.0.0.1:8080/). Select **Start Game** for guest play or **Account → Register** for persistent progression. Use `docker compose stop` to stop the stack and keep its data. For guest-only play, open `index.html` in a modern browser.

| Input | Controls |
| --- | --- |
| Desktop | Move with arrow keys or WASD, fire with Space, and pause with P or Esc. Hold and drag with the mouse to steer and fire together. |
| Touch | Hold and drag to steer and fire. Use the on-screen pause button. |

## Architecture

The client uses HTML, CSS, vanilla JavaScript, Canvas, and Web Audio. Flask runs on Waitress and serves the game and same-origin JSON API. SQLAlchemy and psycopg connect to PostgreSQL, with Alembic managing schema changes.

```mermaid
flowchart LR
    Browser["Browser · Canvas game"]
    Guest["Guest save · localStorage"]
    Browser --- Guest
    subgraph Compose["Docker Compose"]
        Proxy["Nginx · optional HTTPS staging"]
        API["Flask API · Waitress"]
        Migrate["Alembic · startup migration"]
        DB[("PostgreSQL · persistent volume")]
        Proxy --> API
        API --> DB
        Migrate --> DB
    end
    Browser -->|"Standard loopback HTTP"| API
    Browser -.->|"Optional loopback HTTPS"| Proxy
```

## Quality, security, and recovery

The tagged commit passed all three CI jobs covering JavaScript and Python regressions, Alembic, PostgreSQL, Compose health and restart persistence, Playwright desktop and emulated touch, and HTTPS staging with an isolated recovery drill. Phase 6 manual acceptance passed **9/9**. [Verified v1.0.0 CI run](https://github.com/Monsyerz/pixel_space_game/actions/runs/46511147425)

The API hashes passwords with scrypt, checks same-origin writes, validates purchases and rewards, and applies persistent authentication quotas. Optional Nginx staging adds trusted proxy handling, ingress throttling, secure cookies, and restricted database roles. The archive tooling was verified by restoring synthetic data into a separate database and checking it again after container recreation.

## Development approach

The project used AI-generated implementation with human-led product direction and architectural decisions. Iterative review, manual testing, and human release acceptance guided what shipped.

## Status and limitations

**Complete for local v1.0.0.** Physical-device testing remains unverified. The server checks the plausibility of client-reported combat, so rankings are recreational. Public hosting, trusted public certificates, encrypted off-host backups, and external monitoring are future deployment considerations.

| Documentation | Covers |
| --- | --- |
| [Architecture](ARCHITECTURE.md) | Game rules, run acceptance, rewards, challenge rotation, and rankings |
| [Local release guide](LOCAL_RELEASE.md) | Setup, save migration, test commands, HTTPS staging, and database recovery |
| [Changelog](CHANGELOG.md) | Release history and verification limits |
| [Public deployment roadmap](DEPLOYMENT.md) | Future hosting, proxy security, operational checks, and rollback |
| [Archived Phase 4 design](docs/archive/PHASE_4_ROADMAP.md) | Historical progression design and planning decisions |
