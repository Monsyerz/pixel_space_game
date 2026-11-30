# Pixel Space Assault v1.0.0 local release

Pixel Space Assault v1.0.0 is complete for local use. The primary Docker Compose workflow in the
[README](README.md) remains the way to play. HTTPS staging is optional and uses
a separate PostgreSQL database. Public hosting, DNS, external backups and
monitoring are future deployment decisions.

## Run the optional HTTPS staging stack

Use PowerShell 7.4+, Docker Compose v2, and OpenSSL. On Windows the initializer
can use OpenSSL bundled with Git for Windows. From the repo root:

```powershell
pwsh -NoProfile -File ops/staging/Initialize.ps1
docker compose --env-file .secrets/staging.env -f compose.staging.yaml -p psa-v1-staging up -d --build --wait
python -c "import ssl, urllib.request; print(urllib.request.urlopen('https://localhost:18443/api/health', context=ssl.create_default_context(cafile='.secrets/staging-tls/ca.pem')).read().decode())"
```

Use Python 3.12 for the health check. The CA is passed to the test client explicitly. The default
trust store is unchanged. For browser acceptance over staging TLS, trust the
test CA only in a disposable test environment. Never use the test CA or its
private key for a public origin. The generated leaf certificate lasts 14 days
and the CA lasts 30 days. To renew locally, move the expired staging TLS
directory aside, rerun the initializer, and recreate the proxy container. This
does not require changing the database or generating new database passwords.

Stop the optional stack with the same Compose flags and `stop`. This keeps the
volume intact. Do not point the staging Compose project at the normal game
project. The staging subnet is fixed at `172.29.67.0/28` to keep Waitress's
trusted proxy address exact. If it overlaps with another network, pick an
unused subnet and update both addresses, the Waitress flag, certificate SAN,
and internal-peer test together before starting.

## Local security and recovery model

- The only published staging listener is HTTPS on `127.0.0.1:18443`. Waitress
  and PostgreSQL have no published ports. PostgreSQL is on a separate internal
  network. Waitress trusts only `172.29.67.2`, the Nginx address. Nginx replaces
  client-supplied source and scheme headers and drops alternate forwarding
  headers. The application enforces `PUBLIC_ORIGIN=https://localhost:18443`
  and `COOKIE_SECURE=1`.
- Login and registration share an ingress limit of two requests per second
  per peer with a burst of six, and a combined limit of 12 per second with a
  burst of 12. Both routes have per-peer connection limits. The edge returns
  HTTP 429 with JSON and `Retry-After` for its own rejects. The application's
  persistent login and registration quotas stay in place. Other valid game
  traffic does not use the authentication request-rate buckets.
- `pixel_admin` bootstraps the isolated PostgreSQL cluster. `pixel_migrate`
  owns the schema and applies Alembic revisions and grants. `pixel_app` can
  read and write the rows the game needs, but cannot modify the schema,
  administer roles, write the Alembic version table, or delete player rows.
  Role initialization is only for a new isolated staging volume.
- Staging logs use 5 MiB rotation with three files per service. PostgreSQL and
  web services have health checks, and long-lived containers use
  `unless-stopped`. Docker does not restart a container just because a health
  check fails. Inspect `docker compose ps`, the sanitized proxy logs, and the
  verified HTTPS health endpoint when diagnosing an unhealthy stack.

## Back up and restore isolated staging

Write archives to an access-controlled local directory. The example below
uses the ignored `.secrets` directory. Treat archive files as sensitive data.
The backup script refuses to overwrite an existing local file. The restore
script creates a new database named `restore_*` and refuses to overwrite an
existing database. It reapplies restricted runtime grants and checks
the Alembic head.

```powershell
pwsh -NoProfile -File ops/staging/DatabaseArchive.ps1 -Mode Backup -Archive .secrets/pixel-local.dump
pwsh -NoProfile -File ops/staging/DatabaseArchive.ps1 -Mode Restore -Archive .secrets/pixel-local.dump -RestoreDatabase restore_v1
```

Use the same `-Project` value for staging, backup, and restore if you chose a
different isolated project. The scripts are limited to the staging Compose
file. The restored database is separate from the running source database.
To check it, start a disposable app process or run the focused restore check
with `POSTGRES_DB` set to the restored database and the restricted runtime
credentials.

For local use, back up before upgrades and whenever you want to preserve new
progress. If scheduling nightly, a successful nightly backup gives a target
recovery point of 24 hours. Start with a local recovery time target of 30
minutes and validate it on realistic data. Keep several dated archives, record
their checksums, and review scheduled command failures. Keep the env file, CA
key, and database passwords out of Git. A copy on the same machine helps with
accidental changes and offers limited protection against disk failure.

## Release verification

- The isolated standard HTTP stack passed 15 PostgreSQL tests, 11 JavaScript
  and Playwright tests, Alembic schema checks, and restart persistence. SQLite
  passed 13 tests with the two PostgreSQL-only tests skipped.
- The isolated HTTPS stack passed certificate, secure cookie, origin, proxy
  attribution, malformed-request throttling and runtime-role checks. A synthetic
  database archive restored into a new database, where the restricted role
  verified the account, wallet, flight and achievement. Those checks and HTTPS
  health also passed after restarting the staging services.

## Verification and release gates

- Run the existing development regression tests and Compose restart check
  described in the testing section below. Use an isolated project and volume.
- Run  `pwsh -NoProfile -File tests/staging-integration.ps1` for the full local TLS
  suite. It creates an isolated Compose project, verifies cookies, origin
  checks, peer attribution, limits, and role grants, then exercises archive
  recovery and restarts. Stop other optional staging stacks first because the
  loopback port and network are shared.
- Physical-device checks for a later acceptance pass include iPhone Safari
  and Android Chrome in portrait and landscape, account scrolling with the
  keyboard open, sign-in feedback, touch steering and firing, pause and
  resume, wallet updates, and progression after reload. Local viewport
  emulation does not establish physical-device results.
- The local release uses Git tag `v1.0.0`. Public deployment is outside its scope.
  Physical-device testing, public certificates, off-host encryption and recovery,
  production infrastructure, and external monitoring are not local release gates.

## Future public deployment

If public hosting is approved later, use a publicly trusted certificate,
configure automatic ACME renewal and proxy reload, and verify the renewed
certificate before launch. Change the exact public origin and allowed host,
limit the firewall to HTTPS and operator access, and keep Flask and PostgreSQL
private. Verify client attribution and tune limits from real traffic. Log
rotation, production-sized off-host recovery, external uptime and failure
alerts, and a production rollback drill remain future work.

Replace the isolated staging configuration with a reviewed production
configuration. Use a secret store, grant only required database privileges,
and encrypt and checksum backups before sending them to an approved off-host
destination. Provision independent storage and test a download and restore
before relying on it. For a compatible schema, rollback can reuse the previous
known-good image. For an incompatible migration, prefer a forward repair or
verify a restored database independently before switching traffic. See
[DEPLOYMENT.md](DEPLOYMENT.md) for the public deployment roadmap.

## Move an existing guest save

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

## Manual account and loadout checks

If registration or sign-in fails, read the message beside the account form
actions. A rate-limited action stays disabled until the server retry interval
ends. The other action uses its own quota. Well-formed registrations are
limited to ten attempts per source per ten minutes. See the [deployment
roadmap](DEPLOYMENT.md#client-attribution-and-ingress-limits) for Docker source
attribution and remaining abuse-protection limits.

For Phase 6 acceptance, open **Account** and test a short registration password,
a valid registration with a fresh username, and a sign-in with the wrong
password. On a narrow viewport, scroll to the buttons, submit, then use
**Back → Account** and confirm the heading is visible again. Press Tab from
the heading to reach Username, then Password. In **Start Game**, check that
the support choices and actions share the same edges and that **Start** and
**Back** have equal widths. Test 320 × 568, 375 × 667, 390 × 844, 464 × 812,
768 × 1024, and 1920 × 1080.

## Save persistence and test commands

The standard Compose stack stores PostgreSQL data in the named `player-data`
volume. Use `docker compose stop` to keep data between sessions. Before changing
the PostgreSQL major version, make a verified backup. Guest saves belong to the
current browser profile and game URL. Export them before clearing site data.

Use a disposable database for backend tests. Set `PSA_TEST_DATABASE_URL` to a
disposable PostgreSQL URL for real concurrency tests. Without it, the suite
uses temporary SQLite and skips PostgreSQL-only checks.

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s tests -p "test_backend.py" -v
node tests/catalog.cjs
node --test tests/progression.test.cjs
```

With Playwright available, run the browser suites against a disposable
deployment. Set `PSA_TEST_BASE_URL` to its URL for account tests and
`PSA_PLAYWRIGHT` to a Playwright module path if needed. The default browser
channel is Edge. Set `PSA_BROWSER=chrome` for installed Chrome.

```sh
node --test tests/browser.cjs tests/account-browser.cjs
```

The [CI workflow](.github/workflows/game-ci.yml) runs three jobs on GitHub-hosted
Ubuntu. It uses isolated credentials, Compose projects, and volumes, and
requires no production secrets.

## Run without Docker

Install the requirements and set `DATABASE_URL` to a PostgreSQL URL using
`postgresql+psycopg://`. From the checkout:

```sh
python -m alembic upgrade head
python -m waitress --listen=127.0.0.1:8080 --call backend.app:create_app
```

## Windows container integration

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
