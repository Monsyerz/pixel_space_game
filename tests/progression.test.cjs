"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function fixture(legacy) {
  let stored = JSON.stringify(legacy);
  const context = vm.createContext({
    localStorage: {
      getItem: () => stored,
      setItem: (_, value) => { stored = value; }
    }
  });
  context.window = context;
  for (const name of ["config", "storage", "systems"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", name + ".js"), "utf8"), context);
  }
  return context;
}

test("legacy save keeps equipment, wallet, records and weapon levels", () => {
  const { PSA } = fixture({
    saveVersion: 3, coins: 765, highScore: 1200, selectedWeapon: "weapon-twin-laser",
    selectedSkin: "skin-crimson", selectedSupport: "support-scout-wing",
    ownedItems: ["skin-crimson", "support-scout-wing", "skin-crimson"],
    weaponUpgrades: { shotgun: { damage: 3 } }
  });
  const save = PSA.storage.load();
  assert.equal(save.coins, 765);
  assert.equal(save.highScore, 1200);
  assert.equal(save.selectedWeapon, "shotgun");
  assert.equal(save.weaponUpgrades.shotgun.damage, 3);
  assert.equal(save.selectedSkin, "skin-crimson");
  assert.equal(save.selectedSupport, "support-scout-wing");
  assert.equal(save.selectedTrail, "trail-standard");
  assert.equal(save.ownedItems.filter(id => id === "skin-crimson").length, 1);
  assert.equal(save.pilotUpgrades.health, 0);
  assert.equal(save.runRecords.bosses, 0);
});

test("purchases reject insufficient funds, duplicate ownership and save failure", () => {
  const context = fixture({ coins: 80 });
  const { storage } = context.PSA;
  const save = storage.load();
  const action = { kind: "buy", id: "skin-crimson" };
  assert.equal(storage.transact(save, { kind: "buy", id: "missing" }).ok, false);
  assert.equal(storage.transact(save, { kind: "equip", id: action.id }).ok, false);
  assert.equal(storage.transact(save, { kind: "buy", id: "skin-neon-ghost" }).ok, false);
  const result = storage.transact(save, action);
  assert.equal(result.ok, true);
  assert.equal(save.coins, 80);
  assert.equal(result.state.coins, 0);
  assert.equal(storage.transact(storage.load(), action).ok, false);
  assert.equal(storage.transact(storage.load(), { kind: "equip", id: action.id }).ok, true);
  assert.equal(storage.load().selectedSkin, action.id);
  context.localStorage.setItem = () => { throw new Error("Storage unavailable"); };
  const funded = { ...storage.load(), coins: 150 };
  assert.equal(storage.transact(funded, { kind: "buy", id: "skin-neon-ghost" }).ok, false);
  assert.equal(funded.coins, 150);
  assert.equal(funded.ownedItems.includes("skin-neon-ghost"), false);
});

test("all pilot prices increase, stale actions reject, and max levels persist", () => {
  const { PSA } = fixture({ coins: 10000 });
  const { storage } = PSA;
  let save = storage.load();
  for (const { id, costs } of PSA.PILOT_UPGRADES) {
    for (const [level, cost] of costs.entries()) {
      assert.ok(level === 0 || cost > costs[level - 1]);
      const action = { kind: "pilot", id, level };
      const result = storage.transact(save, action);
      assert.equal(result.ok, true);
      assert.equal(result.state.coins, save.coins - cost);
      save = result.state;
      assert.equal(storage.transact(save, action).ok, false);
    }
    assert.equal(storage.transact(save, { kind: "pilot", id, level: costs.length }).ok, false);
    assert.equal(storage.load().pilotUpgrades[id], costs.length);
  }
});

test("permanent weapon, temporary weapon and pilot bonuses stack once", () => {
  const { PSA } = fixture({});
  const inventory = PSA.createRunWeaponInventory(() => ({ damage: 8, attackSpeed: 6 }));
  const upgrades = { plasma: { damage: 2, fireRate: 3, splashDamage: 2 } };
  inventory.add("plasma", upgrades);
  const entry = inventory.collect("plasma");
  assert.ok(Math.abs(entry.weapon.damage - 2.4 * 1.05 * 1.08) < 1e-9);
  assert.ok(Math.abs(entry.weapon.splashDamage - 0.8 * 1.05 * 1.08) < 1e-9);
  assert.ok(Math.abs(entry.weapon.fireCooldown - 0.42 / 1.02 / 1.06) < 1e-9);
  inventory.reset();
  assert.equal(inventory.getWeapons().length, 0);
});

test("all evolution recipes require both run levels and survive later pickups only in the active run", () => {
  const { PSA } = fixture({});
  const { weaponLevel, partnerLevel } = PSA.EVOLUTION_BALANCE;
  assert.equal(Object.keys(PSA.WEAPON_EVOLUTIONS).length, Object.keys(PSA.WEAPON_DEFINITIONS).length);
  for (const recipe of Object.values(PSA.WEAPON_EVOLUTIONS)) {
    const inventory = PSA.createRunWeaponInventory(() => ({ damage: 8 }));
    assert.equal(inventory.evolve("__proto__"), null);
    assert.equal(inventory.evolve(recipe.id), null);
    const upgrades = { [recipe.id]: { damage: 5 } };
    inventory.add(recipe.id, upgrades);
    inventory.add(recipe.partner, {});
    assert.equal(inventory.evolve(recipe.id), null);
    for (let i = 0; i < weaponLevel; i++) inventory.collect(recipe.id);
    assert.equal(inventory.evolve(recipe.id), null);
    for (let i = 0; i < partnerLevel; i++) inventory.collect(recipe.partner);
    const base = inventory.getWeapons()[0];
    base.fireCooldown = 0.21;
    const entry = inventory.evolve(recipe.id);
    assert.equal(entry, base);
    assert.equal(entry.weapon.name, recipe.name);
    assert.equal(entry.weapon.upgradeLevels.damage, 5);
    assert.equal(entry.weapon.id, recipe.id);
    assert.equal(entry.fireCooldown, 0.21);
    assert.ok(entry.weapon.damage > 0);
    assert.equal(inventory.evolve(recipe.id), null);
    assert.equal(inventory.collect(recipe.id).weapon.evolution, recipe);
    assert.equal(upgrades[recipe.id].damage, 5);
    inventory.reset();
    inventory.add(recipe.id, upgrades);
    assert.equal(inventory.getWeapons()[0].weapon.evolution, undefined);
  }
});

test("discovery migration preserves known ids, filters invalid entries and retains progression", () => {
  const { PSA } = fixture({
    saveVersion: 4, discoveredEvolutions: ["laser", "laser", "__proto__", "plasma", 3],
    coins: 17, pilotUpgrades: { damage: 2 }, weaponUpgrades: { plasma: { damage: 3 } }
  });
  const save = PSA.storage.load();
  assert.deepEqual(Array.from(save.discoveredEvolutions), ["laser", "plasma"]);
  assert.equal(save.coins, 17);
  assert.equal(save.pilotUpgrades.damage, 2);
  assert.equal(save.weaponUpgrades.plasma.damage, 3);
  assert.equal(PSA.storage.save(save), true);
  assert.deepEqual(Array.from(PSA.storage.load().discoveredEvolutions), ["laser", "plasma"]);
  assert.deepEqual(Array.from(fixture({ saveVersion: 3 }).PSA.storage.load().discoveredEvolutions), []);
});
