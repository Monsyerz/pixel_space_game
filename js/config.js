(function initializeConfig(global) {
  "use strict";

  const PSA = global.PSA = global.PSA || {};

  function weaponStat(id, label, property, values, options = {}) {
    return Object.freeze({
      id,
      label,
      property,
      values: Object.freeze(values),
      decimals: options.decimals ?? 0,
      displayScale: options.displayScale ?? 1,
      suffix: options.suffix ?? ""
    });
  }

  PSA.GAME_STATE = Object.freeze({
    MENU: "MENU",
    WEAPON_SELECTION: "WEAPON_SELECTION",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    UPGRADE_SELECTION: "UPGRADE_SELECTION",
    EVENT: "EVENT",
    GAME_OVER: "GAME_OVER",

    // Temporary UI states retained so Phase 1 does not remove existing screens.
    SHOP: "SHOP",
    CODEX: "CODEX",
    ACCOUNT: "ACCOUNT",
    ENGAGEMENT: "ENGAGEMENT",
    STATS: "STATS",
    VICTORY: "VICTORY",
    QUIT: "QUIT"
  });

  PSA.SAVE_KEY = "pixelSpaceAssaultSaveV2";
  PSA.SAVE_VERSION = 5;

  PSA.WEAPON_UPGRADE_COSTS = Object.freeze([100, 250, 500, 1000]);
  PSA.PILOT_UPGRADES = Object.freeze([
    { id: "health", label: "Hull", step: 1, unit: " HP", costs: [35, 85, 170] },
    { id: "damage", label: "Damage", step: 8, unit: "%", costs: [45, 100, 200, 350] },
    { id: "attackSpeed", label: "Attack speed", step: 6, unit: "%", costs: [45, 100, 200, 350] },
    { id: "movement", label: "Movement speed", step: 5, unit: "%", costs: [25, 65, 130, 240] },
    { id: "shield", label: "Starting shield", step: 1, unit: " charges", costs: [70, 180] },
    { id: "experience", label: "Experience gain", step: 10, unit: "%", costs: [30, 75, 150, 280] },
    { id: "coins", label: "Coin rewards", step: 10, unit: "%", costs: [35, 85, 170, 300] }
  ].map(upgrade => Object.freeze({ ...upgrade, costs: Object.freeze(upgrade.costs) })));
  PSA.XP_PER_STARTER_LEVEL = 20;
  PSA.RUN_RECORDS = Object.freeze({
    survival: "Longest survival",
    kills: "Most kills",
    elites: "Most elite kills",
    bosses: "Most boss kills",
    damage: "Most damage",
    weapons: "Most weapons acquired",
    coins: "Most coins earned"
  });
  PSA.MAX_RUN_WEAPONS = 6;
  PSA.WEAPON_DROP_CHANCE = 0.03;

  PSA.LASER_MILESTONE = Object.freeze({
    temporaryLevel: 10,
    penetrationBonus: 2
  });

  PSA.TEMPORARY_WEAPON_SCALING = Object.freeze({
    // Additive bonuses per +, applied to permanent stats without compounding.
    statBonusesPerLevel: Object.freeze({
      damage: 0.05,
      splashDamage: 0.05,
      projectileSpeed: 0.02,
      range: 0.02
    }),
    fireRateBonusPerLevel: 0.02,
    minimumFireCooldown: 0.04 // Seconds; at most 25 shots per second per weapon.
  });

  PSA.LEGACY_WEAPON_IDS = Object.freeze({
    "weapon-pulse-blaster": "laser",
    "weapon-twin-laser": "shotgun",
    "weapon-plasma-shot": "lightning"
  });

  PSA.ENDLESS_BALANCE = Object.freeze({
    distancePerDifficulty: 450,
    firstBossDistance: 420,
    bossDistanceInterval: 600,
    maximumDifficulty: 8,
    baseDistanceRate: 6,
    distanceDifficultyBonus: 0.15,
    minimumSpawnInterval: 0.42,
    maximumEnemySpeedMultiplier: 1.5,
    maximumEnemyProjectileSpeed: 320,
    maximumSimultaneousEnemies: 11,
    maximumEnemyBullets: 80
  });

  PSA.EVOLUTION_BALANCE = Object.freeze({
    weaponLevel: 3,
    partnerLevel: 1,
    partnerDropEveryKills: 12,
    maximumPlayerBullets: 180,
    maximumParticles: 360,
    maximumEffects: 96
  });

  PSA.WEAPON_EVOLUTIONS = Object.freeze(Object.fromEntries([
    ["laser", "lightning", "Twin Pulse", "#66ffb8",
      "A pair of parallel energy bolts cuts through enemy columns.", { damageScale: 0.72, penetrationBonus: 1, offset: 8 }],
    ["shotgun", "plasma", "Nova Burst", "#ff83e1",
      "A broader fan of piercing pellets covers overlapping lanes.", { pelletsBonus: 2, spreadScale: 1.25, lifeScale: 1.2, penetrationBonus: 1, damageScale: 0.90 }],
    ["lightning", "railgun", "Feedback Storm", "#7df3ff",
      "Lightning reaches more targets and discharges back into its first target.", { chainBonus: 2, echoScale: 0.50 }],
    ["rocket", "shotgun", "Scatterhead", "#ffcf5a",
      "Rocket explosions launch forward shrapnel that can hit fresh targets.", { fragments: 3, fragmentDamageScale: 0.40, fragmentSpread: 0.68, fragmentSpeed: 460, fragmentLife: 0.42 }],
    ["railgun", "laser", "Quantum Rail", "#91a1ff",
      "The rail slug charges each time it passes through a target.", { penetrationBonus: 2, chargePerHit: 0.15, maximumChargeHits: 3, damageScale: 1.15 }],
    ["plasma", "rocket", "Aftershock Plasma", "#ff8e91",
      "Plasma impacts leave a short-lived field that detonates again.", { pulseDelay: 0.30, pulseRadiusScale: 1.35, pulseDamageScale: 0.55 }]
  ].map(([id, partner, name, color, description, stats]) => [
    id, Object.freeze({ id, partner, name, color, description, stats: Object.freeze(stats) })
  ])));

  PSA.WEAPON_DEFINITIONS = Object.freeze({
    laser: Object.freeze({
      id: "laser",
      name: "Laser",
      shortName: "LASER",
      description: "Fast, accurate and dependable at almost any range.",
      kind: "projectile",
      projectileType: "laser",
      projectileLife: 1.2,
      projectileWidth: 4,
      projectileHeight: 12,
      projectileColor: "#7ff8ff",
      pellets: 1,
      spread: 0,
      stats: Object.freeze([
        weaponStat("damage", "DAMAGE", "damage", [1, 1.25, 1.5, 1.8, 2.2], { decimals: 2, suffix: " DMG" }),
        weaponStat("fireRate", "FIRE RATE", "fireCooldown", [0.18, 0.165, 0.15, 0.135, 0.12], { decimals: 3, suffix: " s" }),
        weaponStat("penetration", "PENETRATION", "penetration", [1, 2, 3, 4, 5], { suffix: " TARGETS" }),
        weaponStat("projectileSpeed", "PROJECTILE SPEED", "projectileSpeed", [620, 680, 740, 800, 860], { suffix: " px/s" })
      ])
    }),
    shotgun: Object.freeze({
      id: "shotgun",
      name: "Shotgun",
      shortName: "SHOTGUN",
      description: "Close-range burst damage with a controlled pellet cone.",
      kind: "projectile",
      projectileType: "shotgun",
      fireCooldown: 0.58,
      projectileSpeed: 480,
      projectileWidth: 5,
      projectileHeight: 9,
      projectileColor: "#ffd36a",
      penetration: 1,
      stats: Object.freeze([
        weaponStat("damage", "DAMAGE", "damage", [1, 1.15, 1.3, 1.5, 1.75], { decimals: 2, suffix: " DMG" }),
        weaponStat("pellets", "PELLETS", "pellets", [3, 4, 5, 6, 7], { suffix: " PELLETS" }),
        weaponStat("range", "RANGE", "projectileLife", [0.6, 0.68, 0.76, 0.84, 0.92], { decimals: 2, suffix: " s" }),
        weaponStat("spread", "SPREAD", "spread", [0.36, 0.34, 0.32, 0.3, 0.28], { decimals: 1, displayScale: 57.2958, suffix: "° CONE" })
      ])
    }),
    lightning: Object.freeze({
      id: "lightning",
      name: "Lightning Strike",
      shortName: "LIGHTNING",
      description: "Automatic targeting that grows into a multi-target chain.",
      kind: "lightning",
      chainJumpRange: 240,
      effectDuration: 0.14,
      effectColor: "#b9a7ff",
      stats: Object.freeze([
        weaponStat("damage", "DAMAGE", "damage", [2, 2.5, 3, 3.5, 4], { decimals: 1, suffix: " DMG" }),
        weaponStat("chain", "CHAIN", "chain", [1, 2, 3, 4, 5], { suffix: " TARGETS" }),
        weaponStat("range", "RANGE", "range", [390, 430, 470, 510, 550], { suffix: " px" }),
        weaponStat("cooldown", "COOLDOWN", "fireCooldown", [0.78, 0.7, 0.62, 0.54, 0.46], { decimals: 2, suffix: " s" })
      ])
    }),
    rocket: Object.freeze({
      id: "rocket",
      name: "Rocket Launcher",
      shortName: "ROCKET",
      description: "Slow rockets detonate across tightly grouped enemies.",
      kind: "projectile",
      projectileType: "rocket",
      projectileLife: 2.2,
      projectileWidth: 10,
      projectileHeight: 18,
      projectileColor: "#ff845b",
      pellets: 1,
      spread: 0,
      penetration: 1,
      stats: Object.freeze([
        weaponStat("damage", "DAMAGE", "damage", [4, 5, 6, 7.25, 8.5], { decimals: 2, suffix: " DMG" }),
        weaponStat("blastRadius", "BLAST RADIUS", "blastRadius", [65, 80, 95, 110, 125], { suffix: " px" }),
        weaponStat("fireRate", "FIRE RATE", "fireCooldown", [1.2, 1.08, 0.96, 0.84, 0.72], { decimals: 2, suffix: " s" }),
        weaponStat("rocketSpeed", "ROCKET SPEED", "projectileSpeed", [300, 340, 380, 420, 460], { suffix: " px/s" })
      ])
    }),
    railgun: Object.freeze({
      id: "railgun",
      name: "Railgun",
      shortName: "RAILGUN",
      description: "A narrow power shot built for precise enemy line-ups.",
      kind: "projectile",
      projectileType: "railgun",
      projectileSpeed: 950,
      projectileLife: 0.75,
      projectileHeight: 30,
      projectileColor: "#d9f7ff",
      pellets: 1,
      spread: 0,
      stats: Object.freeze([
        weaponStat("damage", "DAMAGE", "damage", [3, 4, 5, 6, 7], { suffix: " DMG" }),
        weaponStat("penetration", "PENETRATION", "penetration", [2, 3, 4, 6, 10], { suffix: " TARGETS" }),
        weaponStat("chargeSpeed", "CHARGE SPEED", "fireCooldown", [1.1, 1, 0.9, 0.8, 0.7], { decimals: 2, suffix: " s" }),
        weaponStat("beamWidth", "BEAM WIDTH", "projectileWidth", [5, 7, 9, 11, 13], { suffix: " px" })
      ])
    }),
    plasma: Object.freeze({
      id: "plasma",
      name: "Plasma Cannon",
      shortName: "PLASMA",
      description: "A large energy bolt with direct damage and moderate splash.",
      kind: "projectile",
      projectileType: "plasma",
      projectileSpeed: 420,
      projectileLife: 1.4,
      projectileColor: "#d278ff",
      splashRadius: 70,
      pellets: 1,
      spread: 0,
      penetration: 1,
      stats: Object.freeze([
        weaponStat("damage", "DAMAGE", "damage", [2, 2.4, 2.8, 3.2, 3.6], { decimals: 1, suffix: " DMG" }),
        weaponStat("projectileSize", "PROJECTILE SIZE", "projectileSize", [12, 15, 18, 21, 24], { suffix: " px" }),
        weaponStat("fireRate", "FIRE RATE", "fireCooldown", [0.52, 0.47, 0.42, 0.37, 0.32], { decimals: 2, suffix: " s" }),
        weaponStat("splashDamage", "SPLASH DAMAGE", "splashDamage", [0.5, 0.8, 1.1, 1.4, 1.8], { decimals: 1, suffix: " DMG" })
      ])
    })
  });

  PSA.ENCOUNTER_DEFINITIONS = Object.freeze([
    Object.freeze({
      id: "enemy-swarm",
      name: "ENEMY SWARM",
      kind: "combat",
      pattern: "swarm",
      baseWeight: 30,
      difficultyWeight: -0.5,
      baseCount: 5,
      countPerDifficulty: 0.5,
      maximumCount: 9,
      spawnSpacing: 0.42,
      speedMultiplier: 1,
      recoveryTime: 1.2,
      intense: false
    }),
    Object.freeze({
      id: "fast-formation",
      name: "FAST FORMATION",
      kind: "combat",
      pattern: "fast",
      baseWeight: 20,
      difficultyWeight: 0.35,
      baseCount: 4,
      countPerDifficulty: 0.35,
      maximumCount: 7,
      spawnSpacing: 0.28,
      speedMultiplier: 1.32,
      recoveryTime: 1.3,
      intense: false
    }),
    Object.freeze({
      id: "heavy-formation",
      name: "HEAVY FORMATION",
      kind: "combat",
      pattern: "heavy",
      baseWeight: 15,
      difficultyWeight: 0.9,
      baseCount: 3,
      countPerDifficulty: 0.25,
      maximumCount: 5,
      spawnSpacing: 0.8,
      speedMultiplier: 0.84,
      recoveryTime: 1.8,
      intense: true
    }),
    Object.freeze({
      id: "elite-enemy",
      name: "ELITE SIGNAL",
      kind: "combat",
      pattern: "elite",
      baseWeight: 10,
      difficultyWeight: 0.75,
      baseCount: 1,
      countPerDifficulty: 0,
      maximumCount: 1,
      spawnSpacing: 0,
      speedMultiplier: 1.18,
      recoveryTime: 1.8,
      intense: true
    }),
    Object.freeze({
      id: "supply-zone",
      name: "SUPPLY ZONE",
      kind: "supply",
      baseWeight: 10,
      difficultyWeight: 0,
      duration: 7,
      recoveryTime: 0.8,
      intense: false
    }),
    Object.freeze({
      id: "quiet-space",
      name: "QUIET SPACE",
      kind: "quiet",
      baseWeight: 15,
      difficultyWeight: -0.7,
      duration: 3,
      recoveryTime: 0.6,
      intense: false
    })
  ]);

  PSA.SHOP_ITEMS = Object.freeze([
    { id: "skin-blue-steel", category: "Skins", type: "skin", name: "Blue Steel",
      description: "Cyan hull with blue trim.", price: 0, color: "#59ecff", accent: "#2876b8" },
    { id: "skin-crimson", category: "Skins", type: "skin", name: "Crimson",
      description: "Scarlet hull with deep red trim.", price: 80, color: "#ff626f", accent: "#a82142" },
    { id: "skin-neon-ghost", category: "Skins", type: "skin", name: "Neon Ghost",
      description: "Violet hull with electric green trim.", price: 120, color: "#c695ff", accent: "#64eaa3" },
    { id: "trail-standard", category: "Engine Trails", type: "trail", name: "Fusion",
      description: "Standard amber exhaust.", price: 0, color: "#ff9d3d" },
    { id: "trail-ion", category: "Engine Trails", type: "trail", name: "Ion",
      description: "Twin blue exhaust plumes.", price: 65, color: "#5cf3ff" },
    { id: "trail-ember", category: "Engine Trails", type: "trail", name: "Ember",
      description: "Twin crimson exhaust plumes.", price: 95, color: "#ff497c" },
    { id: "support-scout-wing", category: "Support Ships", type: "support", name: "Attack Drone",
      description: "Deals 1.25 damage to the nearest target within 205 px every 0.85 s. Single target only.",
      price: 100, color: "#ffbd69", range: 205, interval: 0.85, damage: 1.25 },
    { id: "support-guardian", category: "Support Ships", type: "support", name: "Guardian Drone",
      description: "Every 12 s, blocks 1 damage from the next hit within 4 s. Shields never stack.",
      price: 135, color: "#88b8ff", interval: 12, duration: 4 },
    { id: "support-collector", category: "Support Ships", type: "support", name: "Collector Drone",
      description: "Pulls pickups from within 115 px and collects within 30 px. No attack or shield.",
      price: 75, color: "#75efa8", range: 115, collectRange: 30, pullSpeed: 240 }
  ].map(Object.freeze));

  const defaultWeaponUpgrades = {};
  for (const weapon of Object.values(PSA.WEAPON_DEFINITIONS)) {
    defaultWeaponUpgrades[weapon.id] = Object.freeze(Object.fromEntries(
      weapon.stats.map(stat => [stat.id, 1])
    ));
  }
  PSA.DEFAULT_WEAPON_UPGRADES = Object.freeze(defaultWeaponUpgrades);

  PSA.DEFAULT_SAVE = Object.freeze({
    saveVersion: PSA.SAVE_VERSION,
    coins: 0,
    totalCoinsEarned: 0,
    totalKills: 0,
    bossesDefeated: 0,
    highestStage: 1,
    highestLevel: 1,
    highScore: 0,
    // Legacy M/A/R records are retained for old saves but never affect gameplay.
    maxMulti: 0,
    maxAim: 0,
    maxRapid: 0,
    ownedItems: Object.freeze(["weapon-pulse-blaster", "skin-blue-steel", "trail-standard"]),
    selectedWeapon: "laser",
    weaponUpgrades: PSA.DEFAULT_WEAPON_UPGRADES,
    pilotUpgrades: Object.freeze(Object.fromEntries(PSA.PILOT_UPGRADES.map(upgrade => [upgrade.id, 0]))),
    selectedSkin: "skin-blue-steel",
    selectedTrail: "trail-standard",
    selectedSupport: null
  });
})(window);
