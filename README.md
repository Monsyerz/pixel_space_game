# Pixel Space Assault

> **GAME FULLY AI-GENERATED**

Pixel Space Assault is a responsive pixel-art space shooter that runs directly
in the browser. Pilot your ship, destroy enemies, collect coins and upgrades,
and survive escalating encounters and recurring boss fights.

## Why This Game Exists

This game started as one of my completely spontaneous personal whims: I wanted
to turn a very specific childhood feeling into something playable. The goal was
to capture the vibe of Game Boy-era handheld games — chunky pixels, simple
controls, short action-packed sessions, and the kind of space shooter you could
pick up and understand immediately.

It is not trying to be a giant studio production. It is simply a nostalgic idea
I felt like bringing to life for fun. The concept and direction came from my
personal whim; the game implementation itself was fully AI-generated.

## Features

- Endless combat with elite lock-on volleys and boss Overdrive.
- Six free starting weapons, permanent weapon and pilot upgrades, and temporary
  upgrades from duplicate pickups and experience.
- Six weapon evolutions, with in-run progress and a persistent Hangar codex.
- Three support drones. Equip one before launch, or fly without support.
- Ship skins and engine trails with previews. Both are visual only.
- Run results and personal records stored with `localStorage`.
- Responsive Canvas with a fixed internal resolution of 800×600.

## Hangar and progression

Earn coins from kills, bosses, and pickups. In the Hangar, spend those coins on
upgrades and unlocks. Buying an item unlocks it permanently. Equip it separately
to activate it. All six weapons are free to equip.

Permanent pilot upgrades improve hull, damage, fire rate, movement, starting
shield charges, XP gain, and coin rewards. The Hangar shows the next bonus and
price. Every 20 XP grants a temporary upgrade to the starting weapon. These XP
upgrades stack with duplicate pickups for that weapon and reset at the end of
the run. Permanent pilot and weapon upgrades apply to each new run.

The Attack Drone adds short-range damage, the Guardian Drone periodically
blocks damage, and the Collector Drone pulls in nearby pickups. Existing Scout
Wing ownership unlocks the Attack Drone.

## Weapon Evolution

Open **Hangar → Weapon Evolution** to see recipes, effects, and discoveries.
Choose a starter under **Start Game**. You evolve a weapon automatically when
it reaches run level +3 and its partner reaches run level +1. Both weapons
stay equipped. Permanent Hangar levels do not count toward the recipe.

Every 20 XP gives the starter a run level. Duplicate pickups level their own
weapon. Every 12 kills, a missing starter partner is guaranteed to drop if
one is not already on screen. Pick it up to equip it. Once the starter reaches
+3, its owned partner automatically trains to +1 if needed. You can evolve
other weapons through duplicate pickups. The weapon changes reset each run,
and Codex discoveries stay saved.

| Weapon at +3 | Partner at +1 | Evolution |
| --- | --- | --- |
| Laser | Lightning Strike | Twin Pulse fires two piercing bolts. |
| Shotgun | Plasma Cannon | Nova Burst fires a wider fan of piercing pellets with longer travel. |
| Lightning Strike | Railgun | Feedback Storm chains to two extra targets and echoes on the first. |
| Rocket Launcher | Shotgun | Scatterhead blasts enemies and launches three fragments toward fresh targets. |
| Railgun | Laser | Quantum Rail gains up to 45% extra damage as each shot pierces targets. |
| Plasma Cannon | Rocket Launcher | Aftershock Plasma produces a delayed second blast. |

The first boss arrives after the active encounter ends past 420 km. Another
boss is scheduled 600 km after each spawn.

## Phase 5 · Pilot Records

Sign in and choose **Pilot Records** from the main menu or Hangar. The new
screen shows account XP and level, career totals, favorite starter, personal
records, recent flights, achievements, challenges, and rankings. Guest mode
continues to work with its own local save.

- **Achievements** offers 28 goals across seven categories, with Bronze,
  Silver, Gold, and Platinum tiers. Coin rewards are automatic and paid once.
- **Challenges** shows three daily and five weekly server rotations. Daily
  goals reset at **00:00 UTC** and weekly goals at **Monday 00:00 UTC**.
  A run counts in the period when the server saves it; run-count goals require
  at least 15 seconds survived or one kill.
- **Leaderboards** have weekly and all-time views for distance, survival,
  total bosses, and kills in one run. Visibility is off by default. Use the
  checkbox to publish your username and rank, or turn it off at any time.
  Imported records stay in your personal save and do not enter rankings.
- **Account XP** starts with accepted Phase 5 runs and stays separate from
  temporary XP that improves your starter during a run.

Combat results are client-reported and pass server plausibility checks.
See [the architecture notes and handoff](ARCHITECTURE.md) for data and reward
rules.

## Desktop Controls

- Arrow keys or `WASD`: move the ship.
- Spacebar: fire.
- Mouse: hold the button over the play area and move the pointer to steer and
  fire at the same time.
- `P` or `Escape`: pause or resume the run.

## Mobile Controls

Hold your finger on the play area and drag it across the screen. The ship
follows your finger and keeps firing while the screen remains pressed. The game
uses Pointer Events, so the same input system supports a mouse, touchscreen,
and stylus. Use the on-screen pause button to pause a run.

## Project Structure

```text
pixel-space-assault/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── config.js
│   ├── entities.js
│   ├── game.js
│   ├── storage.js
│   └── systems.js
├── backend/         # Flask API, PostgreSQL roles, and Alembic
├── ops/staging/     # Nginx, local TLS, and database archives
├── compose.yaml     # standard local stack
├── compose.staging.yaml
├── tests/
├── CHANGELOG.md
├── README.md
└── .gitignore
```

## Complete for local v1.0.0

Pixel Space Assault v1.0.0 is complete for local play. The standard Docker
Compose workflow is below. For optional isolated HTTPS staging,
restricted database roles, backup and restore, and release acceptance, see the
[local release handoff](LOCAL_RELEASE.md).

## Run with accounts and PostgreSQL

Docker Compose starts PostgreSQL, applies Alembic migrations, then starts the
Flask application. Copy `.env.example` to `.env` and set a unique
`POSTGRES_PASSWORD`. Keep `.env` local.

```sh
docker compose up --build --wait
```

Open **http://127.0.0.1:8080** and choose **Account → Register**. Sign in from the
same menu on another browser to access the same progression. For local
development without containers, install `requirements.txt`, set
`DATABASE_URL` to your PostgreSQL connection URL using the
`postgresql+psycopg://` scheme, then run:

```sh
python -m alembic upgrade head
python -m waitress --listen=127.0.0.1:8080 --call backend.app:create_app
```

### Account feedback and local acceptance

If registration or sign-in fails, read the message beside the account form
actions. A rate-limited action stays disabled until the server retry interval
ends. The other action uses its own quota. Well-formed registrations are
limited to ten attempts per source per ten minutes. See the [deployment
roadmap](DEPLOYMENT.md#phase-6-pre-release-considerations) for Docker source
attribution and remaining abuse-protection limits.

For Phase 6 acceptance, open **Account** and test a short registration password,
a valid registration with a fresh username, and a sign-in with the wrong
password. On a narrow viewport, scroll to the buttons, submit, then use
**Back → Account** and confirm the heading is visible again. Press Tab from
the heading to reach Username, then Password. In **Start Game**, check that
the support choices and actions share the same edges and that **Start** and
**Back** have equal widths. Test 320 × 568, 375 × 667, 390 × 844, 464 × 812,
768 × 1024, and 1920 × 1080.

### Move an existing guest save

- On the same game URL, sign into a new account and choose **Copy Guest Save**.
- If the save is under another URL or in a local copy of the game, open
  **Account → Export Guest Save** there. In the Flask-hosted game, choose
  **Import Save File** after signing in.
- Import is available before starting a run, choosing an online loadout, or
  making purchases. It copies recognized progress and clamps imported currency
  to 1,000,000 coins. The original browser save stays available in guest mode.

Account coins are credited when the server accepts the end-of-run summary. If
the connection drops, use **Account → Retry Run Save**. Claim retries are
idempotent. Starting an account run in another tab or device replaces the
prior unfinished run, so use one active run per account.

### GitHub Actions CI

The [Game and container CI workflow](.github/workflows/game-ci.yml) runs on
pushes to the listed release and development branches, on pull requests, and
when dispatched manually from Actions. It uses GitHub-hosted Ubuntu runners.

- **JavaScript and Python regressions** checks the game’s progression logic,
  economy catalog parity, and Python API behavior with a temporary SQLite file.
- **Compose, PostgreSQL and Playwright** builds the application image and starts
  Compose, checks database and web health, validates the applied Alembic head
  and schema, tests the API on PostgreSQL including concurrent purchases, and
  runs Chromium desktop and touch tests against the deployment. It restarts the
  database and web containers and checks a test account, purchase, balance, and
  run claim afterward.

The **HTTPS staging and restricted database recovery** job verifies trusted
TLS, proxy attribution, ingress limits, runtime database permissions, and an
isolated archive restore followed by a restart.

The container job generates and masks a test-only database password. Each run
gets its own Compose project and volume and cleans them up on the runner.
The workflow uses read-only repository access and needs no production secrets.
In the Actions tab, open the workflow run for the commit SHA and inspect both
jobs. The container job prints service logs on failure.

### Windows container integration

If Docker is missing, open PowerShell as administrator and run
`wsl --install`. Restart Windows, finish Ubuntu's first-run prompt, and run
`wsl --update` and `wsl --version`. Install Docker Desktop using the WSL 2
backend, launch it, and confirm that `docker info --format '{{.OSType}}'`
prints `linux`. See the
[Microsoft WSL instructions](https://learn.microsoft.com/en-us/windows/wsl/install)
and [Docker Desktop Windows instructions](https://docs.docker.com/desktop/setup/install/windows-install/).

From the checkout in PowerShell 7.4 or later, run the integration script with
Python, Node.js, Edge, and Playwright available. For an isolated Playwright
install, run the following in the same PowerShell session:

```powershell
$playwrightDir = Join-Path $env:TEMP 'pixel-space-assault-test-tools'
npm install --prefix $playwrightDir --no-save playwright
$env:PSA_PLAYWRIGHT = Join-Path $playwrightDir 'node_modules/playwright'
```

```powershell
pwsh -NoProfile -File tests/container-integration.ps1
```

The script builds and starts a separate Compose project on port 18080, checks
the applied migration and the PostgreSQL schema, runs the browser suite against
the container, then restarts the database and web containers and verifies an
existing account, purchase, and run claim. It uses a separate QA volume. The
script stops the QA services after the check and keeps the volume for inspection.

### Persistence and testing

Compose stores PostgreSQL data in the named `player-data` volume. Keep that
volume when recreating services and back it up before changing the database
major version. For a disposable test deployment, the restart test creates a
test account, records a purchase and a run, restarts both services, and checks
that the account, session, and coin balance survived:

```sh
python tests/restart_persistence.py http://127.0.0.1:8080 docker compose restart db web
```

Run `python -m unittest discover -s tests -p "test_backend.py" -v` for backend
tests. Set `PSA_TEST_DATABASE_URL` to a disposable PostgreSQL database to
exercise PostgreSQL concurrency and migrations. Set `PSA_TEST_BASE_URL` to a
running test deployment to include the online browser tests:

```sh
node tests/catalog.cjs
node --test tests/progression.test.cjs tests/browser.cjs tests/account-browser.cjs
```

The API calculates rewards and validates prices, balances, ownership, levels,
and one-time claims. Combat still runs in the browser. Timing and count checks
bound what a summary can claim, but cannot prove that every shot was played.
Imported data is also client-supplied. These accounts are for personal
progression. Public competition or valuable currency would need verifiable
combat and stronger signup and authentication controls. For deployment beyond
loopback, see the [production readiness review and deployment roadmap](DEPLOYMENT.md).
It covers the HTTPS origin, secure cookies, PostgreSQL backups, proxy trust, and
public launch checks.

## Running Locally

Nothing needs to be installed or built. Open `index.html` in a modern web
browser.

Progress, statistics, and purchased items are stored locally for the address
where the game is running. Clearing the site's browser data will remove the
saved progress. Keep using the same browser profile and game address to retain
your previous save. Play in one tab to avoid conflicting writes.

## Testing

Run the save and progression tests with `node --test tests/progression.test.cjs`.
With Playwright available, run `node --test tests/browser.cjs` for the desktop and
touch regressions, evolution collisions, and six seeded combat simulations.
The browser suite defaults to installed Edge. Set
`PSA_BROWSER=chrome` to use installed Chrome or point `PSA_PLAYWRIGHT` to an
existing Playwright module. The game itself has no package dependencies.

## Technology and Privacy

The game client uses HTML, CSS, vanilla JavaScript, Canvas, and Web Audio for
the optional evolution cue. Guest play stores progress in the browser.
Signing in sends account actions and run summaries to the same-origin Flask
API, which stores account data in PostgreSQL. The service does not use any
third-party identity or gameplay APIs.

## Known limitations

- The standard stack and optional HTTPS staging bind only to loopback.
- Physical-device testing remains unverified. Browser automation covers
  desktop and emulated touch.
- Rankings rely on plausibility-checked client reports and are intended
  for recreational play.
- Public HTTPS certificates, hosting, encrypted off-host backups, and
  external monitoring are future deployment considerations. See the
  [deployment roadmap](DEPLOYMENT.md).
