# Phase 4 — Endless Run Progression

> Historical design record. See the [v1.0.0 overview](../../README.md) for shipped functionality.

This roadmap preserves the approved direction for Pixel Space Assault's next development phase. Phase 4 must be implemented conservatively, in small reviewable tasks, without changing multiple progression systems at once.

## Core design

Pixel Space Assault remains an endless high-score shooter.

The intended gameplay loop is:

> Choose a starting weapon → survive → gain EXP → find temporary weapon drops → build stronger weapon combinations → face continuously increasing difficulty → die → receive permanent progression points → improve weapons → begin another run → try to beat the previous high score.

Phase 4 contains two completely separate progression systems.

### A. Permanent progression

Permanent progression exists between runs.

- All six weapons are permanently available.
- Before each run, the player chooses exactly one starting weapon.
- Permanent weapon statistics remain between runs.
- After a run, the player receives permanent skill points.
- The player manually assigns those skill points to weapon statistics.
- Permanent weapon upgrades never reset after death.

Permanent progression should eventually feel similar to an incremental progression system, with numbers steadily increasing over many runs. The game itself must remain an active endless space shooter rather than becoming a clicker.

### B. Temporary run progression

Temporary progression exists only during the current run.

- The player starts with one selected weapon.
- Additional weapons can be obtained during the run.
- The maximum number of active weapons is six.
- All temporary weapon upgrades reset when the run ends.
- Temporary progression becomes increasingly powerful during a successful run.

## Development rules

- Complete the numbered tasks below in order.
- Implement only one numbered task at a time.
- Stop after each task for testing, review, and approval.
- Do not automatically continue to the next task.
- Keep permanent progression and temporary run progression separate.
- Prefer data-driven values that are easy to rebalance.
- Preserve the endless high-score shooter identity.

## 4A — Starting Weapon Selection

### Goal

Confirm or create a clean pre-run weapon selection system.

### Requirements

- All six weapons are available from the start.
- The player chooses exactly one starting weapon before beginning a run.
- The selected weapon is the only active weapon at the beginning of that run.
- Existing permanent weapon statistics continue to apply.
- Do not add weapon drops yet.
- Do not add EXP yet.
- Do not add temporary `+` upgrades yet.

Stop after this task.

## 4B — Run Weapon Inventory

### Goal

Allow a run to contain multiple simultaneously active weapons.

### Requirements

- A run begins with one weapon.
- The player can eventually hold up to six different weapons.
- Each weapon type may occupy only one slot.
- The weapon inventory is temporary and resets after death or a new run.
- Create only the underlying inventory system.
- Do not create random weapon drops yet.
- Do not create weapon upgrade milestones yet.

Stop after this task.

## 4C — Weapon Drops

### Goal

Allow enemies to occasionally drop temporary weapon pickups.

### Pickup behavior

If the player does not currently have the dropped weapon:

- Add that weapon to the current run.

If the player already has the dropped weapon:

- Increase that weapon's temporary `+` value by one.

Example:

```text
Before:
Laser +4
Rocket +2

Pickup:
Rocket

After:
Laser +4
Rocket +3
```

### Requirements

- Weapon drops must not affect permanent progression.
- All run weapon drops reset after death.
- Start with conservative drop rates that are easy to change later.

Stop after this task.

## 4D — Temporary Weapon `+` System

### Goal

Give every active weapon a temporary run upgrade counter.

Examples:

```text
Laser +0
Laser +1
Laser +2
...
Laser +10
```

### Requirements

- The starting weapon begins at `+0`.
- A duplicate weapon pickup grants `+1` to that weapon.
- Temporary `+` values reset completely after the run.
- Temporary upgrades increase weapon effectiveness.
- Scaling must be data-driven and easy to rebalance.
- Do not add milestone abilities yet.

Stop after this task.

## 4E — Weapon Milestones

### Goal

Add special upgrades at specific temporary weapon levels.

### First prototype

Implement only a Laser `+10` milestone as proof of concept. One possible direction is additional penetration or another clearly visible gameplay improvement.

A milestone should change how the weapon feels, not merely increase a number.

After the Laser `+10` milestone is tested and approved, future tasks may add milestones at `+20`, `+30`, and `+40`, followed by milestones for the remaining weapons. Do not implement those automatically.

Stop after the Laser `+10` prototype.

## 4F — EXP System

### Goal

Make enemies award EXP during the current run.

### Requirements

- Add a visible EXP bar.
- EXP resets every run.
- The player has a temporary run level.
- Required EXP increases with each level.
- Different enemy types may award different EXP amounts.
- Do not create complicated level-up perks at this stage.

The first implementation covers only:

> Enemy kill → gain EXP → update EXP bar → level up → calculate the next EXP requirement.

Stop after this task.

## 4G — Temporary Level-Up Choices

### Goal

Provide temporary choices when the player gains a run level.

Eventually, each level-up should show a small selection, such as three temporary upgrades.

Possible categories include:

- Movement speed
- Maximum HP
- Weapon fire rate
- Damage modifiers
- Pickup range
- Other simple run-only modifiers

All of these upgrades reset after death. Exact perks remain intentionally undefined until task 4G is separately designed, implemented, tested, and approved.

These upgrades reset completely after death. Exact perks must be designed separately before implementation. Do not invent a large perk system without approval.

Stop after this task.

## 4H — Permanent Post-Run Skill Points

### Goal

Make performance during a run award permanent progression points.

After `GAME OVER`, the run summary should eventually display:

- Distance
- Score
- Kills
- Bosses defeated
- Previous best distance
- Whether a new record was reached
- Permanent skill points earned

Permanent skill points can later be manually assigned to permanent weapon statistics.

The exact reward formula must be designed and approved separately before implementation. Do not invent the permanent progression economy automatically.

Stop after this task.

## 4I — Endless Difficulty Scaling Review

### Goal

Ensure difficulty continues increasing throughout an endless run.

Player temporary power increases during the run. Enemy difficulty also continuously increases with distance and time.

The intended relationship is:

> Player build scaling
>
> VS
>
> Enemy difficulty scaling

Eventually, enemy scaling should overtake the player's build so that every run naturally ends.

### Requirements

- Do not use a practical hard difficulty cap.
- Do not rebalance the entire game yet.
- Exact scaling formulas must be reviewed separately after the progression systems are working.

Stop after this task.

## 4J — High Score / Run Record System

### Goal

Make beating the player's previous record one of the main motivations for another run.

The primary long-term record should be:

```text
DISTANCE
```

Example:

```text
BEST DISTANCE: 18,742 km
```

A completed run may additionally track:

- Score
- Kills
- Bosses defeated
- Run duration
- Highest temporary run level
- Final weapon build

The game should clearly communicate when the player:

- Approaches their personal record
- Passes their personal record
- Finishes with a new high score

Do not redesign the scoring formulas yet.

Stop after this task.

## 4K — Weapon Synergies / Combos

### Goal

Later, combinations of simultaneously active weapons may unlock special interactions.

This is a later feature. Do not implement weapon synergies during earlier Phase 4 tasks.

Possible examples only:

- Laser + Lightning
- Rocket + Plasma
- Shotgun + Railgun

Exact combinations, requirements, balance, and effects must be designed separately before implementation. Do not automatically invent or implement a full synergy system.

Stop after this task.

## Global Phase 4 development rules

1. All Phase 4 work happens only on `GPT_TEST_BRANCH`.
2. Never modify or push directly to `main`.
3. Implement one small roadmap task at a time.
4. Never automatically continue to the next numbered task.
5. Inspect existing code before making changes and reuse existing systems where possible.
6. Avoid large architecture rewrites.
7. Avoid unrelated refactors.
8. Keep progression values data-driven and easy to rebalance.
9. Permanent progression and temporary run progression must remain separate.
10. Do not use paid APIs, external services, frameworks, or unnecessary libraries.
11. Continue using HTML, CSS, vanilla JavaScript, and Canvas consistent with the current project.
12. After every implementation task:
    - Test the game.
    - Review the diff.
    - Summarize exactly what changed.
    - List changed files.
    - Mention anything requiring manual gameplay testing.
    - Stop.
13. Do not push unless explicitly requested.
14. Do not modify or apply unrelated stashes.
15. Prefer small, reversible commits.

## Current status

This file is the development plan. Tasks 4A, 4B, 4C, and 4D are complete and approved on `GPT_TEST_BRANCH`. Task 4E is complete and ready for review.

4A adds a pre-run selection screen reached through START GAME and TRY AGAIN. All six weapons are free, exactly one is selected, and the existing permanent weapon statistics apply when the run starts. The selected weapon is shared with the arsenal and saved using the existing save format.

Verified in an isolated browser session using `file://`: all six starting weapons, single-weapon firing, permanent statistics, arsenal equip/upgrade integration, saved selection after reload, legacy saves, death/retry, keyboard and mouse controls, and emulated touch controls. JavaScript syntax and diff checks passed. A physical touchscreen playthrough remains a manual check.

4B is complete: the temporary run inventory starts with one selected weapon, holds up to six unique types with independent existing firing behavior, and is cleared on death, exit to the menu, or a new run. It is not stored in localStorage.

4C is complete: enemies can drop any of the six weapons at a configurable 3% chance, independently of coin/heal drops. New weapons join the run using their permanent upgrades; duplicate pickups increase only that weapon's temporary `+` counter. Weapon pickups and counters reset with the run.

4D is complete: `TEMPORARY_WEAPON_SCALING` configures additive bonuses of 5% direct/splash damage and 2% projectile speed or targeting range per `+`. Fire cooldown is the permanent cooldown divided by `1 + 0.02 * temporaryLevel`, with a 0.04-second floor. Duplicate pickups rebuild only that weapon's runtime from its permanent upgrade snapshot and preserve its pending firing timer. Bonuses apply to subsequent attacks without compounding. Pellet/chain/penetration counts, spread, projectile lifetime/size, and blast/splash radii retain their existing behavior. Permanent upgrades and save data are unchanged; no milestones or later progression systems were added.

4D verification passed: all six weapons at all five permanent upgrade levels retain identical `+0` stats; `+1` through `+10` scale correctly and high levels retain safe cooldowns. Isolated browser checks covered independent duplicate pickups, upgraded combat damage, permanent upgrades on new pickups, six simultaneous weapons with independent cooldowns, death/menu/new-run/reload resets, no temporary localStorage writes, weapon/coin/heal drops, keyboard/mouse/emulated touch controls, and no console errors. JavaScript syntax checks and `git diff --check` passed; the implementation diff was reviewed. Physical touchscreen gameplay and longer-run balance feel remain manual checks.

4E is complete: the Laser-only `LASER_MILESTONE` config grants two additional penetration targets at temporary `+10` and above. The runtime adds this bonus once on top of permanent penetration, alongside unchanged 4D scaling. Existing projectiles retain their original penetration; newly fired Laser shots receive the bonus. The existing HUD/pickup feedback shows the temporary `+` value. No milestone state is saved, and no other weapon or higher milestone was added.

4E verification passed: `+9` has no bonus; `+10`, `+11`, and higher levels retain exactly two extra targets across all five permanent penetration levels. Browser collision tests confirmed 1/3/5 base targets become 3/5/7 at the milestone. Death, menu exit, new run, and reload clear the effect while permanent upgrades survive. Weapon/coin/heal drops, 4D scaling, six simultaneous weapons with independent cooldowns, keyboard/mouse/emulated touch, and console checks passed. JavaScript syntax checks and `git diff --check` passed; the diff was reviewed. Physical touchscreen gameplay and the milestone's feel in a longer run remain manual checks.

Tasks 4F–4K have not started. Continue only after separate approval.

`NEXT TASK: 4F — EXP System (requires separate approval; not started)`
