"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(path.join(root, "js/config.js"), "utf8"), context);
const { PSA } = context.window;
const catalog = {
  defaults: {
    ...PSA.DEFAULT_SAVE,
    runRecords: Object.fromEntries(Object.keys(PSA.RUN_RECORDS).map(id => [id, 0])),
    discoveredEvolutions: []
  },
  items: Object.fromEntries(PSA.SHOP_ITEMS.map(({ id, type, price }) => [id, { type, price }])),
  pilots: Object.fromEntries(PSA.PILOT_UPGRADES.map(({ id, costs, step }) => [id, { costs, step }])),
  weaponCosts: PSA.WEAPON_UPGRADE_COSTS,
  legacyWeapons: PSA.LEGACY_WEAPON_IDS,
  evolutions: Object.keys(PSA.WEAPON_EVOLUTIONS),
  bossDistance: PSA.ENDLESS_BALANCE.firstBossDistance,
  bossInterval: PSA.ENDLESS_BALANCE.bossDistanceInterval
};
const content = JSON.stringify(catalog, null, 2) + "\n";
const file = path.join(root, "backend/catalog.json");
if (process.argv.includes("--write")) fs.writeFileSync(file, content);
else require("node:assert/strict").equal(fs.readFileSync(file, "utf8"), content);
