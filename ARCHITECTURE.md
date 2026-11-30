# Pixel Space Assault architecture

## Runtime

The browser loads the vanilla JavaScript game and renders combat on Canvas.
Guest play uses the existing localStorage save and can export it without
contacting Flask. When Flask serves the game, an account can sign in and use
the same-origin JSON API. Same-origin write checks, the existing secure
session controls, and authentication throttling also cover the engagement
routes.

PostgreSQL stores users, progression, session digests, run claims and
engagement data. Alembic owns schema changes. Docker Compose starts the
database, runs the one-shot migration service, then starts the web container
after the migration succeeds.

## Run acceptance and engagement

1. `POST /api/runs` starts an account run and snapshots the server-selected
   starter and coin bonus. The client submits the eventual run with distance,
   combat totals and weapon evolutions.
2. `POST /api/runs/{run_id}/finish` checks ownership, active-run state, server
   elapsed time, and plausible totals. It stores the accepted run facts in
   `run_summaries` and one row per evolved weapon in `run_evolutions`.
3. With the player row locked, the server computes eligible achievements and
   challenges, inserts ledger rows, updates the wallet and personal records,
   and marks the run credited in one transaction. The
   `(player_id, key)` primary key in `engagement_rewards` protects reward
   uniqueness. A retry returns the recorded rewards and current profile.
   Hangar transactions use the same achievement ledger for upgrade and
   collection milestones.
4. Account XP comes from accepted run facts and uses a separate 250 XP level
   track. The run’s starter XP remains in the browser simulation. Career
   totals, favorite starter and recent flights derive from the new run facts.
   Existing saves and personal records remain available after migration.

The additive migration keeps ranking visibility off for existing and new
accounts. It leaves pre-Phase-5 run claims and imports intact. Those rows
lack the facts required for a competitive result and are excluded from the
Phase 5 career history and leaderboard.

## UTC rotation and rankings

`engagement_catalog.py` contains 28 achievements and the daily and weekly
challenge pools. A SHA-256 ordering of the UTC period start and objective key
gives every account the same stable rotation. There are three daily goals
and five weekly goals. Daily windows begin at midnight UTC and weekly windows
begin at midnight UTC Monday. Progress is assigned to the UTC period when
the server first accepts the run. Run-count and starter objectives require at
least 15 seconds survived or one kill.

- `GET /api/engagement` returns the signed-in pilot’s profile, achievements,
  challenges and server clock for countdowns.
- `GET /api/leaderboards` returns a 20-entry page for the requested period and
  metric, plus the signed-in pilot’s score and rank. Visible pilots with equal
  results share a rank. A stable ID orders ties within the displayed pages.
- `POST /api/engagement/privacy` enables or disables visibility of the
  signed-in username. The caller still sees their own result when private.
  The endpoint cannot change another account’s visibility.

Ranking aggregates read only accepted Phase 5 summaries. Imported wallet and
personal-record fields cannot populate a leaderboard. Clients still report
combat, so rankings show plausibility-checked reports and are unsuitable for
prizes or transferable value without independently verifiable combat.

## Local v1.0.0

The local application is complete. The standard Compose stack serves the
Flask API and game on loopback, applies Alembic migrations before the app
starts, and stores PostgreSQL data in a named volume. Optional HTTPS
staging uses a separate volume and publishes one loopback Nginx port.
Nginx overwrites forwarded client addresses, Waitress trusts only the
configured proxy, and PostgreSQL separates bootstrap, migration, and runtime
permissions. Ingress limits cover malformed authentication requests. Local
archive tools restore into a new database and verify the migration head.
See [the local release handoff](LOCAL_RELEASE.md) for commands, tests, and
known limitations.

## Phase 5 handoff

- The hardened backend base is `b440151`; both jobs passed on
  [GitHub Actions](https://github.com/Monsyerz/pixel_space_game/actions/runs/46202857970).
- Phase 5 was pushed to [`feat/player-engagement`](https://github.com/Monsyerz/pixel_space_game/tree/feat/player-engagement)
  and verified at `d79035feac9283debfb2fec9c6404e24572089bf`.
- Both [hosted jobs](https://github.com/Monsyerz/pixel_space_game/actions/runs/46203847544)
  passed. CI built the image, started Compose, validated Alembic, ran the
  PostgreSQL and Chromium suites, and verified persistence after restarting
  both the database and web containers. No CI fixes were needed.
- To play on a development machine, use the startup instructions in
  [README.md](README.md), sign in, and open **Pilot Records** from the menu
  or Hangar.
- Leaderboards and the Phase 5 career history begin with accepted Phase 5
  account runs. Legacy records stay in personal saves. Combat reports are
  client-supplied and plausibility-checked, which limits their use for
  competitive play with prizes.
- The app has not been deployed publicly. Local HTTPS and synthetic restore
  were later verified in Phase 7. A recovery drill on a production host and
  physical-device playtesting remain unverified. See the
  [deployment roadmap](DEPLOYMENT.md).
