# Changelog

## Unreleased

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
- Reviewed all six weapon runtimes at the five permanent upgrade levels and their temporary upgrades through +10. Existing weapon stats and save format are retained.

### Bug fixes

- Upward enemy shots now leave the projectile pool when they exit the top edge.
- A fatal ship collision ends combat before player projectiles can score additional hits that frame.
- Losing pointer capture clears held steering and firing. Touch pause responds on release inside the button, including immediately after a drag.

### Known issues and verification limits

- Browser verification used headless Edge and touch emulation. Physical phones, other browsers, and extended high-difficulty runs still need playtesting.
- The projectile stress check exercised update and draw for 600 synthetic frames. Sustained device frame rates and the natural frequency of elite weapon drops still need measurement.

### Recommended next features

1. Playtest the Hangar economy and drone pricing over multiple natural runs.
2. Playtest the early encounters with each starter and tune pickup pacing using observed survival and time to a second weapon.
3. Add distinct original audio cues for elite lock-on, boss Overdrive, hits and pickups.
