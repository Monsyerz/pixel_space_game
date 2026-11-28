(function initializeEntities(global) {
  "use strict";

  const PSA = global.PSA;

  function createPlayer(width, height) {
    return {
      x: width / 2,
      y: height - 80,
      w: 30,
      h: 28,
      hp: 5,
      maxHp: 5,
      speed: 330,
      invincible: 0
    };
  }

  function createPlayerProjectile(player, weapon, angle = 0) {
    return {
      x: player.x,
      y: player.y - 18,
      vx: Math.sin(angle) * weapon.projectileSpeed,
      vy: -Math.cos(angle) * weapon.projectileSpeed,
      w: weapon.projectileWidth,
      h: weapon.projectileHeight,
      damage: weapon.damage,
      color: weapon.projectileColor,
      life: weapon.projectileLife,
      homing: 0,
      projectileType: weapon.projectileType || "laser",
      remainingHits: weapon.penetration || 1,
      hitTargets: [],
      evolution: weapon.evolution,
      blastRadius: weapon.blastRadius || 0,
      splashDamage: weapon.splashDamage || 0,
      splashRadius: weapon.splashRadius || 0
    };
  }

  function createEnemy(width, settings, options = {}) {
    const typeRoll = Math.random();
    const randomType = typeRoll < settings.zigzagChance
      ? "zigzag"
      : typeRoll < settings.zigzagChance + settings.shooterChance
        ? "shooter"
        : "basic";
    const type = options.type || randomType;
    const hp = options.hp ?? 2;
    const x = options.x ?? 40 + Math.random() * (width - 80);

    return {
      x,
      y: -30,
      baseX: x,
      w: options.w ?? (type === "shooter" ? 28 : 24),
      h: options.h ?? 22,
      hp,
      maxHp: hp,
      speed: (86 + Math.random() * 35)
        * settings.enemySpeedMultiplier
        * (options.speedMultiplier ?? 1),
      type,
      age: 0,
      shootTimer: options.shootTimer ?? 1.1 + Math.random() * 1.5,
      fireRateMultiplier: options.fireRateMultiplier ?? 1,
      scoreValue: options.scoreValue ?? 100,
      elite: Boolean(options.elite),
      lockedTarget: null
    };
  }

  function createBoss(width, difficulty) {
    const hp = 58;
    return {
      x: width / 2,
      y: 92,
      w: 112,
      h: 58,
      hp,
      maxHp: hp,
      dir: 1,
      speed: 100 * Math.min(1.25, 1 + (difficulty - 1) * 0.03),
      phase: 1,
      narrowVolley: false,
      shootTimer: 0.8,
      age: 0
    };
  }

  function createEnemyBullet(source, player, speed, spread) {
    const angle = Math.atan2(player.y - source.y, player.x - source.x) + spread;
    return {
      x: source.x,
      y: source.y + source.h / 2,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      w: 7,
      h: 7
    };
  }

  function createDrop(x, y, type, weaponId = null) {
    return { x, y, type, weaponId, w: 20, h: 20, speed: 95, age: 0 };
  }

  function createParticle(x, y, color) {
    return {
      x,
      y,
      vx: (Math.random() - 0.5) * 220,
      vy: (Math.random() - 0.5) * 220,
      life: 0.25 + Math.random() * 0.5,
      maxLife: 0.75,
      color,
      size: 2 + Math.random() * 5
    };
  }

  function hit(a, b) {
    return Math.abs(a.x - b.x) * 2 < a.w + b.w
      && Math.abs(a.y - b.y) * 2 < a.h + b.h;
  }

  PSA.entities = Object.freeze({
    createBoss,
    createDrop,
    createEnemy,
    createEnemyBullet,
    createParticle,
    createPlayer,
    createPlayerProjectile,
    hit
  });
})(window);
