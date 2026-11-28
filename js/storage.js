(function initializeStorage(global) {
  "use strict";

  const PSA = global.PSA;
  const {
    DEFAULT_SAVE,
    LEGACY_WEAPON_IDS,
    PILOT_UPGRADES,
    RUN_RECORDS,
    SAVE_KEY,
    SAVE_VERSION,
    SHOP_ITEMS,
    WEAPON_UPGRADE_COSTS,
    WEAPON_DEFINITIONS,
    WEAPON_EVOLUTIONS
  } = PSA;
  const knownOwnedItemIds = new Set([
    ...SHOP_ITEMS.map(item => item.id),
    ...Object.keys(LEGACY_WEAPON_IDS)
  ]);

  function safeInteger(value, fallback) {
    const number = Number(value);
    return Number.isSafeInteger(Math.floor(number)) && number >= 0 ? Math.floor(number) : fallback;
  }

  function itemMatchesType(itemId, type) {
    return SHOP_ITEMS.some(item => item.id === itemId && item.type === type);
  }

  function safeLevel(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(5, Math.max(1, Math.floor(number))) : 1;
  }

  function normalizeWeaponId(value) {
    if (typeof value !== "string") return DEFAULT_SAVE.selectedWeapon;
    if (Object.hasOwn(WEAPON_DEFINITIONS, value)) return value;
    return Object.hasOwn(LEGACY_WEAPON_IDS, value) ? LEGACY_WEAPON_IDS[value] : DEFAULT_SAVE.selectedWeapon;
  }

  function normalizeWeaponUpgrades(value) {
    const source = value && typeof value === "object" ? value : {};
    const normalized = {};

    for (const weapon of Object.values(WEAPON_DEFINITIONS)) {
      const savedWeapon = source[weapon.id] && typeof source[weapon.id] === "object"
        ? source[weapon.id]
        : {};
      normalized[weapon.id] = Object.fromEntries(
        weapon.stats.map(stat => [stat.id, safeLevel(savedWeapon[stat.id])])
      );
    }

    return normalized;
  }

  function load() {
    let parsed = {};

    try {
      parsed = JSON.parse(global.localStorage.getItem(SAVE_KEY) || "{}") || {};
    } catch {
      parsed = {};
    }

    const ownedItems = Array.isArray(parsed.ownedItems)
      ? [...new Set(parsed.ownedItems.filter(itemId => (
        typeof itemId === "string" && knownOwnedItemIds.has(itemId)
      )))]
      : [];

    for (const defaultItem of DEFAULT_SAVE.ownedItems) {
      if (!ownedItems.includes(defaultItem)) ownedItems.push(defaultItem);
    }

    const normalized = {
      saveVersion: SAVE_VERSION,
      coins: safeInteger(parsed.coins, DEFAULT_SAVE.coins),
      totalCoinsEarned: safeInteger(parsed.totalCoinsEarned, DEFAULT_SAVE.totalCoinsEarned),
      totalKills: safeInteger(parsed.totalKills, DEFAULT_SAVE.totalKills),
      bossesDefeated: safeInteger(parsed.bossesDefeated, DEFAULT_SAVE.bossesDefeated),
      highestStage: Math.min(5, Math.max(1, safeInteger(parsed.highestStage, DEFAULT_SAVE.highestStage))),
      highestLevel: Math.min(5, Math.max(1, safeInteger(parsed.highestLevel, DEFAULT_SAVE.highestLevel))),
      highScore: safeInteger(parsed.highScore, DEFAULT_SAVE.highScore),
      maxMulti: Math.min(3, safeInteger(parsed.maxMulti, DEFAULT_SAVE.maxMulti)),
      maxAim: Math.min(3, safeInteger(parsed.maxAim, DEFAULT_SAVE.maxAim)),
      maxRapid: Math.min(3, safeInteger(parsed.maxRapid, DEFAULT_SAVE.maxRapid)),
      ownedItems,
      selectedWeapon: normalizeWeaponId(parsed.selectedWeapon),
      weaponUpgrades: normalizeWeaponUpgrades(parsed.weaponUpgrades),
      pilotUpgrades: Object.fromEntries(PILOT_UPGRADES.map(({ id, costs }) => [
        id, Math.min(costs.length, safeInteger(parsed.pilotUpgrades?.[id], 0))
      ])),
      runRecords: Object.fromEntries(Object.keys(RUN_RECORDS).map(id => [
        id, safeInteger(parsed.runRecords?.[id], 0)
      ])),
      discoveredEvolutions: Array.isArray(parsed.discoveredEvolutions)
        ? [...new Set(parsed.discoveredEvolutions.filter(id => typeof id === "string" && Object.hasOwn(WEAPON_EVOLUTIONS, id)))]
        : [],
      selectedSkin: parsed.selectedSkin,
      selectedTrail: parsed.selectedTrail,
      selectedSupport: parsed.selectedSupport
    };

    if (!ownedItems.includes(normalized.selectedSkin) || !itemMatchesType(normalized.selectedSkin, "skin")) {
      normalized.selectedSkin = DEFAULT_SAVE.selectedSkin;
    }

    if (!ownedItems.includes(normalized.selectedSupport) || !itemMatchesType(normalized.selectedSupport, "support")) {
      normalized.selectedSupport = null;
    }

    if (!ownedItems.includes(normalized.selectedTrail) || !itemMatchesType(normalized.selectedTrail, "trail")) {
      normalized.selectedTrail = DEFAULT_SAVE.selectedTrail;
    }
    return normalized;
  }

  function save(saveData) {
    try {
      global.localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
      return true;
    } catch {
      return false;
    }
  }

  function transact(current, action) {
    const fail = message => ({ ok: false, message });
    const candidate = JSON.parse(JSON.stringify(current));
    let cost = 0;
    let message;
    if (action.kind === "buy" || action.kind === "equip") {
      const item = SHOP_ITEMS.find(item => item.id === action.id);
      if (!item) return fail("This item is unavailable.");
      const owned = candidate.ownedItems.includes(item.id);
      if (action.kind === "buy") {
        if (owned) return fail("Already owned.");
        cost = item.price;
        candidate.ownedItems.push(item.id);
        message = `${item.name} unlocked. Select Equip to use it.`;
      } else {
        if (!owned) return fail("Purchase this item before equipping it.");
        candidate[{ skin: "selectedSkin", support: "selectedSupport", trail: "selectedTrail" }[item.type]] = item.id;
        message = `${item.name} equipped.`;
      }
    } else if (action.kind === "clearSupport") {
      candidate.selectedSupport = null;
      message = "Support drone unequipped.";
    } else if (action.kind === "pilot") {
      const upgrade = PILOT_UPGRADES.find(upgrade => upgrade.id === action.id);
      if (!upgrade) return fail("Unknown pilot upgrade.");
      const level = candidate.pilotUpgrades[upgrade.id];
      if (level !== action.level) return fail("This upgrade has already changed.");
      cost = upgrade.costs[level];
      if (cost === undefined) return fail("Maximum level reached.");
      candidate.pilotUpgrades[upgrade.id]++;
      message = `${upgrade.label} upgraded to level ${level + 1}.`;
    } else if (action.kind === "weapon") {
      if (!Object.hasOwn(WEAPON_DEFINITIONS, action.id)) return fail("Unknown weapon.");
      const weapon = WEAPON_DEFINITIONS[action.id];
      const stat = weapon.stats.find(stat => stat.id === action.stat);
      if (!stat) return fail("Unknown weapon upgrade.");
      const levels = candidate.weaponUpgrades[weapon.id];
      const level = levels[stat.id];
      if (level !== action.level) return fail("This upgrade has already changed.");
      cost = WEAPON_UPGRADE_COSTS[level - 1];
      if (cost === undefined) return fail("Maximum level reached.");
      levels[stat.id]++;
      message = `${weapon.name} ${stat.label.toLowerCase()} upgraded to level ${level + 1}.`;
    } else {
      return fail("This action is unavailable.");
    }

    if (!Number.isSafeInteger(cost) || cost < 0) return fail("Invalid price.");
    if (!Number.isSafeInteger(candidate.coins) || candidate.coins < 0) return fail("Invalid balance.");
    if (candidate.coins < cost) return fail(`Requires ${cost} coins. You have ${candidate.coins}.`);
    candidate.coins -= cost;
    if (!save(candidate)) return fail("Save unavailable. No coins were spent.");
    return { ok: true, state: candidate, message };
  }

  PSA.storage = Object.freeze({ load, normalizeWeaponId, normalizeWeaponUpgrades, save, transact });
})(window);
