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
├── tests/
├── CHANGELOG.md
├── README.md
└── .gitignore
```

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

The project uses HTML, CSS, vanilla JavaScript, Canvas, and Web Audio for the
optional evolution cue. It does
not use external libraries, frameworks, CDNs, fonts, assets, APIs, or network
services. The game does not send player data outside the browser.

## GitHub Pages

The game can be published from GitHub without a build process:

1. Open `Settings` → `Pages` in the repository.
2. Select `Deploy from a branch`.
3. Select the project branch and the `/(root)` directory.
4. Save the settings and wait for the publication to finish.

## Future Features

- More enemy types and bosses.
- Sound effects and music using original local assets.
- A settings screen and customizable controls.
- Gamepad controls.
- Improved visual effects, animations, and gameplay balance.
- Save-data export and import.
