(function initializeSystems(global) {
  "use strict";

  const PSA = global.PSA;
  const { ENDLESS_BALANCE, LASER_MILESTONE, MAX_RUN_WEAPONS, TEMPORARY_WEAPON_SCALING, WEAPON_DEFINITIONS, WEAPON_EVOLUTIONS, EVOLUTION_BALANCE } = PSA;
  const validStates = new Set(Object.values(PSA.GAME_STATE));
  let currentState = null;
  let stateChangeHandler = null;

  PSA.gameState = Object.freeze({
    get current() {
      return currentState;
    },

    is(state) {
      return currentState === state;
    },

    onChange(handler) {
      stateChangeHandler = typeof handler === "function" ? handler : null;
    }
  });

  PSA.setGameState = function setGameState(nextState) {
    if (!validStates.has(nextState)) {
      throw new Error(`Unknown game state: ${nextState}`);
    }

    const previousState = currentState;
    currentState = nextState;

    if (stateChangeHandler) {
      stateChangeHandler(nextState, previousState);
    }
  };

  PSA.getWeaponStatValue = function getWeaponStatValue(weaponId, statId, level) {
    const weapon = WEAPON_DEFINITIONS[weaponId];
    const stat = weapon?.stats.find(candidate => candidate.id === statId);
    if (!stat) return undefined;
    const safeLevel = Number.isFinite(Number(level))
      ? Math.min(5, Math.max(1, Math.floor(Number(level))))
      : 1;
    return stat.values[safeLevel - 1];
  };

  PSA.createWeaponRuntime = function createWeaponRuntime(weaponId, weaponUpgrades, temporaryLevel = 0, pilotBonuses = {}, evolved = false) {
    const definition = WEAPON_DEFINITIONS[weaponId] || WEAPON_DEFINITIONS.laser;
    const savedLevels = weaponUpgrades?.[definition.id] || {};
    const upgradeLevels = {};
    const runtime = { ...definition };

    for (const stat of definition.stats) {
      const level = Number.isFinite(Number(savedLevels[stat.id]))
        ? Math.min(5, Math.max(1, Math.floor(Number(savedLevels[stat.id]))))
        : 1;
      upgradeLevels[stat.id] = level;
      runtime[stat.property] = stat.values[level - 1];
    }

    const runLevel = Number.isFinite(Number(temporaryLevel))
      ? Math.max(0, Math.floor(Number(temporaryLevel)))
      : 0;
    if (runLevel > 0) {
      for (const [property, bonus] of Object.entries(TEMPORARY_WEAPON_SCALING.statBonusesPerLevel)) {
        if (Number.isFinite(runtime[property])) runtime[property] *= 1 + runLevel * bonus;
      }
      // Divide by the fire-rate bonus so cooldown never approaches zero by subtraction.
      runtime.fireCooldown = Math.max(
        TEMPORARY_WEAPON_SCALING.minimumFireCooldown,
        runtime.fireCooldown / (1 + runLevel * TEMPORARY_WEAPON_SCALING.fireRateBonusPerLevel)
      );
    }

    const damageMultiplier = 1 + (pilotBonuses.damage ?? 0) / 100;
    runtime.damage *= damageMultiplier;
    if (Number.isFinite(runtime.splashDamage)) runtime.splashDamage *= damageMultiplier;
    runtime.fireCooldown = Math.max(
      TEMPORARY_WEAPON_SCALING.minimumFireCooldown,
      runtime.fireCooldown / (1 + (pilotBonuses.attackSpeed ?? 0) / 100)
    );

    // Derive the run-only bonus from the counter; never accumulate it on saved stats.
    if (runtime.id === "laser" && runLevel >= LASER_MILESTONE.temporaryLevel) {
      runtime.penetration += LASER_MILESTONE.penetrationBonus;
    }

    if (runtime.projectileSize) {
      runtime.projectileWidth = runtime.projectileSize;
      runtime.projectileHeight = runtime.projectileSize;
    }

    const evolution = evolved && Object.hasOwn(WEAPON_EVOLUTIONS, runtime.id)
      ? WEAPON_EVOLUTIONS[runtime.id] : null;
    if (evolution) {
      const stats = evolution.stats;
      runtime.evolution = evolution;
      runtime.name = evolution.name;
      runtime.shortName = evolution.name.toUpperCase();
      runtime.projectileColor = evolution.color;
      runtime.effectColor = evolution.color;
      runtime.damage *= stats.damageScale ?? 1;
      if (stats.penetrationBonus) runtime.penetration += stats.penetrationBonus;
      if (stats.pelletsBonus) runtime.pellets += stats.pelletsBonus;
      if (stats.lifeScale) runtime.projectileLife *= stats.lifeScale;
      if (stats.spreadScale) runtime.spread *= stats.spreadScale;
      if (stats.chainBonus) runtime.chain += stats.chainBonus;
    }

    runtime.upgradeLevels = Object.freeze(upgradeLevels);
    return Object.freeze(runtime);
  };

  PSA.createRunWeaponInventory = function createRunWeaponInventory(getPilotBonuses = () => ({})) {
    let weapons = Object.freeze([]);

    function has(weaponId) {
      return weapons.some(entry => entry.weapon.id === weaponId);
    }

    function add(weaponId, weaponUpgrades) {
      if (typeof weaponId !== "string"
        || !Object.prototype.hasOwnProperty.call(WEAPON_DEFINITIONS, weaponId)
        || has(weaponId)
        || weapons.length >= MAX_RUN_WEAPONS) return false;

      // Keep the saved stat snapshot separate from this run's mutable firing timer.
      const entry = {
        weapon: PSA.createWeaponRuntime(weaponId, weaponUpgrades, 0, getPilotBonuses()),
        fireCooldown: 0,
        temporaryLevel: 0
      };
      weapons = Object.freeze([...weapons, entry]);
      return true;
    }

    function collect(weaponId, weaponUpgrades) {
      const existing = weapons.find(entry => entry.weapon.id === weaponId);
      if (existing) {
        existing.temporaryLevel++;
        // Rebuild from the permanent snapshot; preserve the pending firing timer.
        existing.weapon = PSA.createWeaponRuntime(
          weaponId,
          { [weaponId]: existing.weapon.upgradeLevels },
          existing.temporaryLevel,
          getPilotBonuses(),
          Boolean(existing.weapon.evolution)
        );
        return existing;
      }
      if (!add(weaponId, weaponUpgrades)) return null;
      return weapons[weapons.length - 1];
    }

    function evolve(weaponId) {
      if (!Object.hasOwn(WEAPON_EVOLUTIONS, weaponId)) return null;
      const { partner } = WEAPON_EVOLUTIONS[weaponId];
      const entry = weapons.find(candidate => candidate.weapon.id === weaponId);
      const catalyst = weapons.find(candidate => candidate.weapon.id === partner);
      if (!entry || entry.weapon.evolution || entry.temporaryLevel < EVOLUTION_BALANCE.weaponLevel
        || !catalyst || catalyst.temporaryLevel < EVOLUTION_BALANCE.partnerLevel) return null;

      entry.weapon = PSA.createWeaponRuntime(
        weaponId, { [weaponId]: entry.weapon.upgradeLevels }, entry.temporaryLevel, getPilotBonuses(), true
      );
      return entry;
    }

    return Object.freeze({
      has,
      evolve,
      add,
      collect,
      getWeapons() {
        return weapons;
      },
      reset() {
        weapons = Object.freeze([]);
      }
    });
  };

  PSA.createDifficultyManager = function createDifficultyManager() {
    const metrics = {
      survivalTime: 0,
      distance: 0,
      difficulty: 1,
      encountersCompleted: 0,
      score: 0,
      multiplier: 1
    };

    const settings = {
      spawnInterval: 1,
      enemySpeedMultiplier: 1,
      enemyProjectileSpeed: 225,
      zigzagChance: 0.18,
      shooterChance: 0.14,
      maximumEnemies: 6,
      shooterCooldown: 1.55,
      maximumEnemyBullets: ENDLESS_BALANCE.maximumEnemyBullets
    };

    function updateSettings() {
      const pressure = metrics.difficulty - 1;
      settings.spawnInterval = Math.max(
        ENDLESS_BALANCE.minimumSpawnInterval,
        1 - pressure * 0.08
      );
      settings.enemySpeedMultiplier = Math.min(
        ENDLESS_BALANCE.maximumEnemySpeedMultiplier,
        1 + pressure * 0.07
      );
      settings.enemyProjectileSpeed = Math.min(
        ENDLESS_BALANCE.maximumEnemyProjectileSpeed,
        225 + pressure * 14
      );
      settings.zigzagChance = Math.min(0.32, 0.18 + pressure * 0.02);
      settings.shooterChance = Math.min(0.32, 0.14 + pressure * 0.025);
      settings.maximumEnemies = Math.min(
        ENDLESS_BALANCE.maximumSimultaneousEnemies,
        6 + Math.floor(pressure / 1.2)
      );
      settings.shooterCooldown = Math.max(0.72, 1.55 - pressure * 0.1);
    }

    function reset() {
      metrics.survivalTime = 0;
      metrics.distance = 0;
      metrics.difficulty = 1;
      metrics.encountersCompleted = 0;
      metrics.score = 0;
      metrics.multiplier = 1;
      updateSettings();
    }

    function update(dt) {
      const elapsed = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      metrics.survivalTime += elapsed;
      const distanceRate = ENDLESS_BALANCE.baseDistanceRate
        + (metrics.difficulty - 1) * ENDLESS_BALANCE.distanceDifficultyBonus;
      metrics.distance += distanceRate * elapsed;
      metrics.difficulty = Math.min(
        ENDLESS_BALANCE.maximumDifficulty,
        1 + metrics.distance / ENDLESS_BALANCE.distancePerDifficulty
      );
      updateSettings();
    }

    function addScore(points) {
      metrics.score += Math.round(points * metrics.multiplier);
    }

    reset();

    return Object.freeze({
      addScore,
      metrics,
      reset,
      settings,
      update
    });
  };

  PSA.createEncounterManager = function createEncounterManager(options) {
    const definitions = options.definitions;
    const metrics = options.metrics;
    const random = typeof options.random === "function" ? options.random : Math.random;
    const initialDelay = Number.isFinite(options.initialDelay) ? options.initialDelay : 1.1;
    const recentIds = [];
    let phase = "delay";
    let phaseTimer = initialDelay;
    let activeEncounter = null;

    if (!Array.isArray(definitions) || definitions.length === 0) {
      throw new Error("EncounterManager requires encounter definitions");
    }

    function effectiveWeight(definition, difficulty) {
      const pressure = Math.max(0, difficulty - 1);
      let weight = Math.max(
        0.1,
        definition.baseWeight + pressure * definition.difficultyWeight
      );

      if (recentIds[0] === definition.id && recentIds[1] === definition.id) {
        return 0;
      }

      if (recentIds[0] === definition.id) {
        weight *= 0.35;
      } else if (recentIds.includes(definition.id)) {
        weight *= 0.7;
      }

      const previousDefinition = definitions.find(candidate => candidate.id === recentIds[0]);
      if (previousDefinition?.intense && definition.intense) {
        weight *= 0.45;
      }

      return weight;
    }

    function selectNext(difficulty) {
      const weightedDefinitions = definitions.map(definition => ({
        definition,
        weight: effectiveWeight(definition, difficulty)
      }));
      const totalWeight = weightedDefinitions.reduce((total, entry) => total + entry.weight, 0);
      let roll = random() * totalWeight;

      for (const entry of weightedDefinitions) {
        roll -= entry.weight;
        if (roll <= 0 && entry.weight > 0) return entry.definition;
      }

      return weightedDefinitions.find(entry => entry.weight > 0)?.definition || definitions[0];
    }

    function beginEncounter(context) {
      const definition = selectNext(metrics.difficulty);
      activeEncounter = {
        definition,
        runtime: context.start(definition)
      };
      phase = "active";
      context.onStart?.(definition, activeEncounter.runtime);
    }

    function completeEncounter(context) {
      const completedEncounter = activeEncounter;
      metrics.encountersCompleted++;
      recentIds.unshift(completedEncounter.definition.id);
      recentIds.length = Math.min(recentIds.length, 3);
      activeEncounter = null;
      phase = "recovery";
      phaseTimer = completedEncounter.definition.recoveryTime;
      context.onComplete?.(completedEncounter.definition, completedEncounter.runtime);
    }

    function reset() {
      phase = "delay";
      phaseTimer = initialDelay;
      activeEncounter = null;
      recentIds.length = 0;
      metrics.encountersCompleted = 0;
    }

    function update(dt, context) {
      const elapsed = Number.isFinite(dt) ? Math.max(0, dt) : 0;

      if (phase === "active") {
        context.update(activeEncounter, elapsed);
        if (context.isComplete(activeEncounter)) completeEncounter(context);
        return;
      }

      phaseTimer -= elapsed;
      if (phaseTimer <= 0) beginEncounter(context);
    }

    return Object.freeze({
      get current() {
        return activeEncounter?.definition || null;
      },

      get phase() {
        return phase;
      },

      get recentEncounterIds() {
        return recentIds.slice();
      },

      reset,
      update
    });
  };

  PSA.formatRunTime = function formatRunTime(seconds) {
    const totalSeconds = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(totalSeconds / 60);
    const remainder = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  };

  PSA.formatRunDistance = function formatRunDistance(distance) {
    return `${Math.max(0, Math.floor(distance)).toLocaleString("en-US")} km`;
  };
})(window);
