# Changelog

## v1.0.0 · Local release · 2026-11-30

### Phase 7 · Local release readiness

- Added opt-in loopback HTTPS staging with trusted proxy forwarding, ingress auth limits, and bounded logs.
- Separated staging PostgreSQL bootstrap, migration, and runtime permissions.
- Added isolated database archive and restore tools and a local v1.0.0 acceptance checklist. The standard Compose workflow remains available.

### Phase 6 · Bug fixes and UI polish

- Reject invalid signup formats before spending the regular registration quota. Well-formed signup attempts remain limited to ten per source in ten minutes.
- Show account errors beside the form actions, disable both submit buttons while requests are pending, and display retry timing when the server provides it.
- Reset account scrolling when opening the screen and bring validation feedback into view on narrow layouts.
- Align the support selection and loadout actions. Start and Back share equal widths and stack on compact screens.
- Manual acceptance passed 9/9. All 15 PostgreSQL and 11 JavaScript and Playwright tests passed, covering the six requested browser viewports and quota expiry. The isolated database and web restart check also passed. Physical-device coverage was not independently verified.

### Phase 5 · Player Engagement

- Added 28 achievements across combat, survival, bosses, evolutions, permanent progression, economy, and collection. Unlocks show progress and award coins once.
- Added three daily and five weekly deterministic server challenges, UTC countdowns, and automatic coin rewards.
- Added persistent pilot levels, account XP, career totals, favorite starter, personal records, and recent flights.
- Added weekly and all-time rankings for distance, longest survival, boss kills, and kills in a run, with pagination, highlighted personal scores, and opt-in username visibility.
- Preserved guest play and existing personal saves. Ranking and career history use accepted Phase 5 runs. Imported guest records never enter leaderboard aggregates.
- Added an additive Alembic migration, PostgreSQL reward-concurrency tests, desktop and touch engagement flows, and hosted CI triggers for the engagement branch.

### Production security hardening

- Added database-backed registration and login limits, with a retry interval and a maintenance command to prune expired auth state.
- Reject cross-origin browser writes, enforce secure cookies for configured public HTTPS deployments, and apply browser security headers.
- Bound request headers and bodies at the container’s HTTP server and hide SQL parameters in database errors.
- Added a production readiness review and public PostgreSQL deployment roadmap.

### Backend and account persistence

- Added Flask account registration, sign-in, sign-out, and persistent progress through SQLAlchemy and PostgreSQL.
- Hangar transactions validate ownership, balances, levels, prices, and account revisions on the server. Run rewards use bounded summaries and a single claim per run.
- Added one-time guest save import by same-origin copy or JSON file. Guest mode and its existing local saves remain available.
- Added a non-root application image, separate Alembic migration service, PostgreSQL health checks, and a named database volume.
- Verified API and browser integration against PostgreSQL 18, including concurrent purchases, a real database process restart, retrying a run claim, and moving a guest save across origins. Docker container execution requires a Docker-enabled host.

### Weapon Evolution Update

- Added six run-only evolutions. Each recipe requires a weapon at +3 and its compatible partner at +1. Evolutions have a dedicated notification, new combat effects, and a synthesized audio cue on supported browsers.
- Added the Hangar Weapon Evolution Codex and live starter evolution progress. Save version 5 adds discovered recipe IDs. Existing coins, records, loadouts, and permanent upgrades carry over.
- Every 12 kills can drop a missing starter partner. A starter reaching +3 trains its equipped partner to +1 if needed. Both weapons stay equipped after evolution.
- Restored boss spawning at completed encounter boundaries after 420 km, then at intervals of 600 km. Boss Overdrive and evolution notifications can display together.
- Fixed rocket contacts that could deal zero damage when a large enemy's center was outside the blast radius. Scatterhead fragments can hit enemies outside the original blast without repeating contact damage.
- Capped player projectiles at 180, particles at 360, and each of the three visual or delayed-effect pools at 96. The existing 80-hostile-projectile cap remains in place. One enemy snapshot is reused across the player's collision pass.
- In seeded 180-second runs with scripted steering and invulnerability, the six starters acquired a second weapon in 7–41 seconds, evolved in 68–104 seconds, and defeated two bosses each. Six-second damage fixtures compared every +3 base weapon with its evolution in a boss duel and a crowd.

### Hangar and permanent progression

- Earn coins through combat and pick them up in space. Spend them in the Hangar on permanent upgrades, drones, skins, and engine trails. Purchases update the save before updating the displayed balance.
- Seven pilot upgrade tracks improve hull, damage, fire rate, movement, starting shields, experience, and coin rewards. Every 20 XP upgrades the starting weapon for the current run. Permanent weapon upgrades and temporary duplicate pickups still apply.
- Equip one Attack, Guardian, or Collector Drone before launch. Legacy Scout Wing ownership now unlocks Attack Drone. Drones use the existing damage and pickup paths.
- Preview skins and trails before buying. Both are visual only.
- Results include survival time, regular and elite combat totals, bosses, effective damage, newly acquired weapons, coins, and personal records. Lifetime records are available from Stats.
- Coin prices and upgrade pacing are initial balance values. Progress is stored in this browser; play in one tab to avoid conflicting saves.

### Endless combat features

- Bosses enter Overdrive at 50% health. The hull changes color, the health bar marks the threshold, and a 1.25-second warning precedes alternating wide and fast focused volleys.
- Elites telegraph a locked shot for 0.55 seconds before firing a three-shot volley at the marked position. Defeated elites always drop a weapon pickup.
- Press P or Escape, or use the on-screen pause button, to freeze a run. Resume preserves the run. End Run opens the results and saves progress. Switching away from the page also pauses combat.

### Gameplay and balance

- Overdrive increases boss movement speed by 25% and reduces the base volley interval by 15%, with a half-second minimum. Boss and elite attacks share the existing 80-projectile limit.
- Elites stop charging when too close to the player and skip the volley if fewer than three projectile slots are available.
- Reviewed all six weapon runtimes at the five permanent upgrade levels and their temporary upgrades through +10. Base weapon values and permanent upgrade tracks are retained.

### Bug fixes

- Upward enemy shots now leave the projectile pool when they exit the top edge.
- A fatal ship collision ends combat before player projectiles can score additional hits that frame.
- Losing pointer capture clears held steering and firing. Touch pause responds on release inside the button, including immediately after a drag.

### Known issues and verification limits

- Browser verification used headless Edge and touch emulation. Physical phones, other browsers, and extended high-difficulty runs still need playtesting.
- Six 180-second scripted simulations and dedicated saturation checks exercised combat and effect budgets. Human survival difficulty, physical-device frame rates, and pickup timing across a wider range of runs still need measurement.

### Recommended next features

1. Playtest the Hangar economy and drone pricing over multiple natural runs.
2. Playtest the early encounters with each starter and tune pickup pacing using observed survival and time to a second weapon.
3. Add distinct original audio cues for elite lock-on, boss Overdrive, hits and pickups.
