"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d", { alpha: false });
ctx.imageSmoothingEnabled = false;

const W = canvas.width;
const H = canvas.height;
const screens = [...document.querySelectorAll(".screen")];
const hud = document.getElementById("hud");
const shopContent = document.getElementById("shopContent");
const statsList = document.getElementById("statsList");
const {
  accountApi,
  createDifficultyManager,
  createEncounterManager,
  createRunWeaponInventory,
  ENCOUNTER_DEFINITIONS,
  ENDLESS_BALANCE,
  EVOLUTION_BALANCE,
  formatRunDistance,
  formatRunTime,
  GAME_STATE,
  MAX_RUN_WEAPONS,
  PILOT_UPGRADES,
  RUN_RECORDS,
  XP_PER_STARTER_LEVEL,
  SHOP_ITEMS,
  entities,
  gameState,
  setGameState,
  storage,
  WEAPON_DEFINITIONS,
  WEAPON_EVOLUTIONS,
  WEAPON_DROP_CHANCE,
  WEAPON_UPGRADE_COSTS
} = window.PSA;

const difficultyManager = createDifficultyManager();
const runMetrics = difficultyManager.metrics;
const encounterManager = createEncounterManager({
  definitions: ENCOUNTER_DEFINITIONS,
  metrics: runMetrics
});
let save = storage.load();
let account = null;
let accountBusy = false;
let runId = null;
let pendingClaim = null;
let runPickups = 0;
let animationId = 0;
let lastTime = performance.now();
const keys = new Set();
const pointer = { active: false, x: W / 2, y: H - 90 };
let stars = [];
let bullets = [];
let enemyBullets = [];
let enemies = [];
let drops = [];
let particles = [];
let lightningEffects = [];
let blastEffects = [];
let plasmaPulses = [];
let boss = null;
let nextBossDistance;
let player = null;
let runBonuses = {};
let runStarter;
let runSupport;
let runSkin;
let runTrail;
let experience = 0;
let coinRemainder = 0;
const runWeaponInventory = createRunWeaponInventory(() => runBonuses);
let arsenalWeaponId = save.selectedWeapon;
let runCoins = 0;
let runStats;
let message = "";
let messageTimer = 0;
const engagementScreen = PSA.createEngagementScreen();
let engagementFromHangar = false;
let evolutionNotice = null;
let audioContext;

function persistSave() {
  const saved = account ? true : storage.save(save);
  updateCoinDisplays();
  return saved;
}

function showScreen(id) {
  screens.forEach(screen => screen.classList.add("hidden"));
  if (id) document.getElementById(id).classList.remove("hidden");
  hud.classList.toggle("hidden", id !== null);
}

const SCREEN_BY_STATE = Object.freeze({
  [GAME_STATE.MENU]: "menuScreen",
  [GAME_STATE.WEAPON_SELECTION]: "weaponSelectionScreen",
  [GAME_STATE.PLAYING]: null,
  [GAME_STATE.PAUSED]: "pauseScreen",
  [GAME_STATE.UPGRADE_SELECTION]: null,
  [GAME_STATE.EVENT]: null,
  [GAME_STATE.GAME_OVER]: "gameOverScreen",
  [GAME_STATE.SHOP]: "shopScreen",
  [GAME_STATE.CODEX]: "codexScreen",
  [GAME_STATE.ACCOUNT]: "accountScreen",
  [GAME_STATE.ENGAGEMENT]: "engagementScreen",
  [GAME_STATE.STATS]: "statsScreen",
  [GAME_STATE.VICTORY]: "winScreen",
  [GAME_STATE.QUIT]: "quitScreen"
});

gameState.onChange((nextState, previousState) => {
  if (previousState === GAME_STATE.ENGAGEMENT) engagementScreen.close();
  if (nextState !== GAME_STATE.PLAYING) clearInput();
  showScreen(SCREEN_BY_STATE[nextState] ?? null);
  if (nextState === GAME_STATE.PAUSED) document.getElementById("resumeButton").focus();
  if (nextState === GAME_STATE.PLAYING && previousState === GAME_STATE.PAUSED) canvas.focus();
});

function updateCoinDisplays() {
  document.querySelectorAll(".coinValue").forEach(element => {
    element.textContent = String(save.coins);
  });
}

function openMenu() {
  runWeaponInventory.reset();
  drops = drops.filter(drop => drop.type !== "weapon");
  setGameState(GAME_STATE.MENU);
  updateCoinDisplays();
}

const accountForm = document.getElementById("accountForm");
const accountStatus = document.getElementById("accountStatus");

function claimKey(id) {
  return "pixelSpaceAssaultPendingRun:" + id;
}

function localValue(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function useAccount(profile) {
  if (account?.id !== profile?.id) {
    pendingClaim = null;
    if (profile) {
      try {
        pendingClaim = JSON.parse(localValue(claimKey(profile.id)));
      } catch {
        // An unreadable pending record cannot be submitted.
      }
    }
  }
  account = profile;
  document.getElementById("statsButton").textContent = profile ? "PILOT RECORDS" : "STATS";
  save = profile ? structuredClone(profile.progress) : storage.load();
  arsenalWeaponId = save.selectedWeapon;
  updateCoinDisplays();
  renderAccount();
}

function renderAccount() {
  const button = document.getElementById("accountButton");
  button.textContent = account ? account.username : "ACCOUNT";
  button.setAttribute("aria-label", account ? "Account: " + account.username : "Account");
  accountForm.classList.toggle("hidden", Boolean(account) || !accountApi.available);
  document.getElementById("logoutButton").classList.toggle("hidden", !account);
  const guestSave = localValue(PSA.SAVE_KEY);
  document.getElementById("importGuestButton").classList.toggle("hidden", !(account?.canImport && guestSave));
  document.getElementById("exportGuestButton").classList.toggle("hidden", !guestSave);
  document.getElementById("importFileButton").classList.toggle("hidden", !account?.canImport);
  document.getElementById("retrySyncButton").classList.toggle("hidden", !(account && pendingClaim));
}

function openEngagement(fromHangar) {
  if (!account) {
    if (fromHangar) openAccount();
    else openStats();
    return;
  }
  engagementFromHangar = fromHangar;
  setGameState(GAME_STATE.ENGAGEMENT);
  document.getElementById("engagementTitle").focus();
  engagementScreen.open();
}

function engagementNotice(rewards) {
  if (!rewards?.length) return "";
  const coins = rewards.reduce((sum, reward) => sum + reward.coins, 0);
  const names = rewards.slice(0, 2).map(reward => reward.title).join(", ");
  const additional = rewards.length > 2 ? " +" + (rewards.length - 2) + " more" : "";
  return " Rewards unlocked · " + names + additional + " · +" + coins + " coins.";
}

function openAccount() {
  accountStatus.textContent = account
    ? "Signed in as " + account.username + ". Guest saves stay on this device."
    : accountApi.available
      ? "Sign in to save progress to your account."
      : "You’re playing as a guest. Export your save to move it to an account.";
  renderAccount();
  setGameState(GAME_STATE.ACCOUNT);
  const panel = accountForm.closest(".account-panel");
  panel.scrollTop = 0;
  document.getElementById("accountTitle").focus({ preventScroll: true });
}

async function restoreAccount() {
  if (!accountApi.available) return;
  accountBusy = true;
  try {
    const { profile } = await accountApi.request("session");
    useAccount(profile);
    if (gameState.is(GAME_STATE.WEAPON_SELECTION)) renderStartingWeaponSelection();
    if (gameState.is(GAME_STATE.SHOP)) renderShop();
    if (gameState.is(GAME_STATE.STATS)) openStats();
    if (gameState.is(GAME_STATE.CODEX)) openEvolutionCodex();
  } catch (error) {
    if (error.status !== 401) accountStatus.textContent = error.message;
  } finally {
    accountBusy = false;
  }
}

async function accountAction(action, body, successMessage, feedback = accountStatus) {
  if (accountBusy) {
    feedback.textContent = "Please wait for the current account request.";
    return;
  }
  accountBusy = true;
  try {
    const profile = await accountApi.request(action, body);
    useAccount(action === "logout" ? null : profile);
    accountForm.reset();
    accountStatus.textContent = successMessage;
  } catch (error) {
    if (feedback === accountStatus) feedback.textContent = error.message;
    return error;
  } finally {
    accountBusy = false;
  }
}

function exportGuestSave() {
  const data = new Blob([JSON.stringify(storage.load(), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = "pixel-space-assault-save.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importSaveFile(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    if (file.size > 48 * 1024) throw new Error("Save file exceeds the 48 KiB import limit.");
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Expected a save object.");
    if (!account?.canImport) throw new Error("Sign in to a new account to import a save.");
    await accountAction("import", { save: data }, "Save imported into your account.");
  } catch (error) {
    accountStatus.textContent = "Could not read the save file. " + error.message;
  }
}

function savePendingClaim(claim) {
  pendingClaim = claim;
  try {
    if (claim) window.localStorage.setItem(claimKey(account.id), JSON.stringify(claim));
    else window.localStorage.removeItem(claimKey(account.id));
  } catch {
    // The claim stays available in memory if local storage is unavailable.
  }
  renderAccount();
}

async function syncFinishedRun(status) {
  if (!pendingClaim) return true;
  if (accountBusy) {
    status.textContent = "Run save pending. Try again from Account.";
    return false;
  }
  accountBusy = true;
  try {
    const claim = pendingClaim;
    const result = await accountApi.request("runs/" + claim.id + "/finish", claim.results);
    useAccount(result.profile);
    savePendingClaim(null);
    status.textContent = "Run saved to your account." + engagementNotice(result.engagementRewards);
    document.getElementById("runCoinsText").textContent = "RUN COINS: " + result.credited;
    document.getElementById("totalCoinsText").textContent = "TOTAL COINS: " + save.coins;
    return true;
  } catch (error) {
    if ([400, 404, 409].includes(error.status)) {
      savePendingClaim(null);
      status.textContent = "Run could not be credited. " + error.message;
    } else {
      status.textContent = error.message + " Retry from Account.";
    }
    return false;
  } finally {
    accountBusy = false;
  }
}

async function startFromSelection() {
  const feedback = document.getElementById("supportFeedback");
  if (accountBusy) {
    feedback.textContent = "Please wait for the current account request.";
    return;
  }
  if (!account) {
    startRun();
    return;
  }
  if (!await syncFinishedRun(feedback) || accountBusy || !gameState.is(GAME_STATE.WEAPON_SELECTION)) return;
  accountBusy = true;
  try {
    const started = await accountApi.request("runs", {});
    useAccount(started.profile);
    if (!gameState.is(GAME_STATE.WEAPON_SELECTION)) return;
    runId = started.runId;
    startRun();
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    accountBusy = false;
  }
}

function selectedItemIdForType(type) {
  if (type === "skin") return save.selectedSkin;
  if (type === "trail") return save.selectedTrail;
  return save.selectedSupport;
}

async function applyProgressAction(action) {
  if (!account) return storage.transact(save, action);
  if (accountBusy) return { ok: false, message: "Please wait for the current account request." };
  accountBusy = true;
  try {
    const result = await accountApi.request("hangar", { revision: account.revision, action });
    useAccount(result);
    return { ok: true, state: save, message: "Hangar updated." + engagementNotice(result.engagementRewards) };
  } catch (error) {
    if (error.status === 409) {
      try {
        useAccount(await accountApi.request("profile"));
        if (gameState.is(GAME_STATE.SHOP)) renderShop();
      } catch {
        // Retain the last account state until a later request succeeds.
      }
    }
    return { ok: false, message: error.message };
  } finally {
    accountBusy = false;
  }
}

async function completeHangarAction(action) {
  const result = await applyProgressAction(action);
  if (result.ok) {
    save = result.state;
    updateCoinDisplays();
  }
  document.getElementById("shopFeedback").textContent = result.message;
  return result.ok;
}

function upgradeCostForLevel(level) {
  return WEAPON_UPGRADE_COSTS[level - 1] ?? null;
}

function formatWeaponStatValue(stat, level) {
  const value = stat.values[level - 1] * stat.displayScale;
  return `${value.toFixed(stat.decimals)}${stat.suffix}`;
}

async function equipWeapon(weaponId) {
  if (!Object.hasOwn(WEAPON_DEFINITIONS, weaponId)) return;
  if (account) {
    const result = await applyProgressAction({ kind: "selectWeapon", id: weaponId });
    if (!result.ok) {
      document.getElementById(gameState.is(GAME_STATE.SHOP) ? "shopFeedback" : "supportFeedback").textContent = result.message;
      return;
    }
  } else {
    save.selectedWeapon = weaponId;
  }
  arsenalWeaponId = weaponId;
  persistSave();
}

function renderStartingWeaponSelection() {
  const choices = document.getElementById("startingWeaponChoices");
  choices.replaceChildren();

  for (const weapon of Object.values(WEAPON_DEFINITIONS)) {
    const selected = save.selectedWeapon === weapon.id;
    const button = document.createElement("button");
    button.type = "button";
    button.className = `arsenal-weapon${selected ? " selected" : ""}`;
    button.textContent = weapon.shortName;
    button.setAttribute("aria-label", weapon.name);
    button.setAttribute("aria-pressed", String(selected));
    button.addEventListener("click", async () => {
      await equipWeapon(weapon.id);
      renderStartingWeaponSelection();
      choices.querySelector('[aria-pressed="true"]').focus();
    });
    choices.append(button);
  }

  const weapon = WEAPON_DEFINITIONS[save.selectedWeapon];
  const recipe = WEAPON_EVOLUTIONS[weapon.id];
  document.getElementById("startingEvolutionText").textContent = `${recipe.name} requires ${recipeRequirements(recipe)}.`;
  document.getElementById("startingWeaponName").textContent = weapon.name.toUpperCase();
  document.getElementById("startingWeaponDescription").textContent = weapon.description;
  const stats = document.getElementById("startingWeaponStats");
  stats.replaceChildren();
  for (const stat of weapon.stats) {
    const level = save.weaponUpgrades[weapon.id][stat.id];
    const row = document.createElement("li");
    row.textContent = `${stat.label} — Lv.${level}: ${formatWeaponStatValue(stat, level)}`;
    stats.append(row);
  }
  renderSupportSelection();
  document.getElementById("confirmStartButton").textContent = `START WITH ${weapon.shortName}`;
}

function renderSupportSelection() {
  const choices = document.getElementById("startingSupportChoices");
  const feedback = document.getElementById("supportFeedback");
  choices.replaceChildren();
  const owned = SHOP_ITEMS.filter(item => item.type === "support" && save.ownedItems.includes(item.id));
  for (const item of [{ id: null, name: "None" }, ...owned]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "arsenal-weapon";
    button.textContent = item.name;
    button.setAttribute("aria-pressed", String(item.id === save.selectedSupport));
    button.addEventListener("click", async () => {
      const result = await applyProgressAction(item.id
        ? { kind: "equip", id: item.id }
        : { kind: "clearSupport" });
      feedback.textContent = result.message;
      if (!result.ok) return;
      save = result.state;
      renderSupportSelection();
      choices.querySelector('[aria-pressed="true"]').focus();
    });
    choices.append(button);
  }
}

function openStartingWeaponSelection() {
  document.getElementById("supportFeedback").textContent = "";
  renderStartingWeaponSelection();
  setGameState(GAME_STATE.WEAPON_SELECTION);
  document.querySelector('#startingWeaponChoices [aria-pressed="true"]').focus();
}

function renderArsenal() {
  const selector = document.createElement("div");
  selector.className = "arsenal-selector";

  for (const weapon of Object.values(WEAPON_DEFINITIONS)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `arsenal-weapon${arsenalWeaponId === weapon.id ? " selected" : ""}`;
    button.textContent = weapon.shortName;
    button.setAttribute("aria-pressed", String(arsenalWeaponId === weapon.id));
    button.addEventListener("click", () => {
      arsenalWeaponId = weapon.id;
      renderShop();
    });
    selector.append(button);
  }

  const weapon = WEAPON_DEFINITIONS[arsenalWeaponId] || WEAPON_DEFINITIONS.laser;
  const detail = document.createElement("section");
  detail.className = "arsenal-detail";

  const title = document.createElement("h3");
  title.textContent = weapon.name.toUpperCase();

  const description = document.createElement("p");
  description.className = "arsenal-description";
  description.textContent = weapon.description;

  const statList = document.createElement("div");
  statList.className = "arsenal-stats";

  for (const stat of weapon.stats) {
    const level = save.weaponUpgrades[weapon.id][stat.id];
    const cost = upgradeCostForLevel(level);
    const row = document.createElement("div");
    row.className = "arsenal-stat";

    const statInfo = document.createElement("div");
    const label = document.createElement("strong");
    label.textContent = stat.label;
    const levels = document.createElement("span");
    levels.className = "arsenal-level";
    levels.textContent = `${"★".repeat(level)}${"☆".repeat(5 - level)}  Lv.${level}`;
    const value = document.createElement("small");
    value.textContent = `CURRENT ${formatWeaponStatValue(stat, level)}`
      + (cost === null ? "" : ` → NEXT ${formatWeaponStatValue(stat, level + 1)}`);
    statInfo.append(label, levels, value);

    const upgrade = document.createElement("button");
    upgrade.type = "button";
    upgrade.disabled = cost === null;
    upgrade.textContent = cost === null ? "MAX LEVEL" : `UPGRADE — ${cost} COINS`;
    upgrade.setAttribute("aria-label", `${weapon.name} ${stat.label} ${upgrade.textContent}`);
    upgrade.addEventListener("click", async () => {
      if (await completeHangarAction({ kind: "weapon", id: weapon.id, stat: stat.id, level })) renderShop();
    });

    row.append(statInfo, upgrade);
    statList.append(row);
  }

  const equip = document.createElement("button");
  const equipped = save.selectedWeapon === weapon.id;
  equip.type = "button";
  equip.className = "arsenal-equip";
  equip.disabled = equipped;
  equip.textContent = equipped ? "EQUIPPED" : "EQUIP — FREE";
  equip.setAttribute("aria-label", `${equip.textContent} ${weapon.name}`);
  equip.addEventListener("click", async () => {
    await equipWeapon(weapon.id);
    renderShop();
  });

  detail.append(title, description, statList, equip);
  shopContent.append(selector, detail);
}

function renderPilotUpgrades() {
  const heading = document.createElement("h3");
  heading.textContent = "PERMANENT PILOT UPGRADES";
  const list = document.createElement("div");
  list.className = "arsenal-stats";
  for (const upgrade of PILOT_UPGRADES) {
    const { id, label, step, unit, costs } = upgrade;
    const level = save.pilotUpgrades[id];
    const row = document.createElement("div");
    row.className = "arsenal-stat";
    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = `${label} • LV ${level}/${costs.length}`;
    const values = document.createElement("small");
    values.textContent = `+${level * step}${unit}`
      + (level < costs.length ? ` → +${(level + 1) * step}${unit}` : "");
    info.append(title, values);
    const button = document.createElement("button");
    button.type = "button";
    button.disabled = level === costs.length;
    button.textContent = button.disabled ? "MAX LEVEL" : `UPGRADE — ${costs[level]} COINS`;
    button.setAttribute("aria-label", `${label}: ${button.textContent}`);
    button.addEventListener("click", async () => {
      if (await completeHangarAction({ kind: "pilot", id, level })) renderShop();
    });
    row.append(info, button);
    list.append(row);
  }
  shopContent.append(heading, list);
}

function renderShop() {
  shopContent.replaceChildren();
  renderPilotUpgrades();
  renderArsenal();
  const categories = ["Support Ships", "Skins", "Engine Trails"];

  for (const category of categories) {
    const heading = document.createElement("h3");
    heading.textContent = category.toUpperCase();

    const grid = document.createElement("div");
    grid.className = "shop-grid";

    for (const item of SHOP_ITEMS.filter(candidate => candidate.category === category)) {
      const card = document.createElement("article");
      card.className = "shop-card";

      const name = document.createElement("strong");
      name.textContent = item.name;

      const description = document.createElement("small");
      description.textContent = item.description;

      const price = document.createElement("span");
      price.className = "price";
      price.textContent = `${item.price} COINS`;

      const owned = save.ownedItems.includes(item.id);
      const equipped = selectedItemIdForType(item.type) === item.id;
      const status = document.createElement("span");
      status.className = `item-status${owned ? " owned" : ""}${equipped ? " equipped" : ""}`;
      status.textContent = equipped ? "EQUIPPED" : owned ? "OWNED" : "LOCKED";

      const action = document.createElement("button");
      action.type = "button";
      action.textContent = equipped ? "EQUIPPED" : owned ? "EQUIP" : `BUY ${item.price}`;
      action.disabled = equipped;
      action.addEventListener("click", async () => {
        if (await completeHangarAction({ kind: owned ? "equip" : "buy", id: item.id })) renderShop();
      });

      const preview = document.createElement("canvas");
      preview.width = 64;
      preview.height = 48;
      preview.className = "hangar-preview";
      preview.setAttribute("aria-hidden", "true");
      const context = preview.getContext("2d");
      if (item.type === "support") {
        drawDrone(context, item, 32, 24);
      } else {
        const skin = item.type === "skin" ? item : SHOP_ITEMS.find(item => item.id === save.selectedSkin);
        const trail = item.type === "trail" ? item : SHOP_ITEMS.find(item => item.id === save.selectedTrail);
        drawShip(context, 32, 22, skin, trail, 3);
      }
      card.append(name, preview, description, price, status, action);
      grid.append(card);
    }

    shopContent.append(heading, grid);
  }
}

function openShop() {
  document.getElementById("shopFeedback").textContent = "";
  if (!WEAPON_DEFINITIONS[arsenalWeaponId]) arsenalWeaponId = save.selectedWeapon;
  renderShop();
  setGameState(GAME_STATE.SHOP);
  updateCoinDisplays();
}

function recipeRequirements(recipe) {
  return `${WEAPON_DEFINITIONS[recipe.id].name} +${EVOLUTION_BALANCE.weaponLevel} and ${WEAPON_DEFINITIONS[recipe.partner].name} +${EVOLUTION_BALANCE.partnerLevel}`;
}

function evolutionStats(recipe) {
  const stats = recipe.stats;
  const percent = value => Math.round(value * 100);
  switch (recipe.id) {
    case "laser": return `2 bolts, ${percent(stats.damageScale)}% damage each, +${stats.penetrationBonus} pierce per bolt`;
    case "shotgun": return `+${stats.pelletsBonus} pellets, +${stats.penetrationBonus} pierce, ${percent(stats.damageScale)}% damage per pellet, +${percent(stats.spreadScale - 1)}% spread, +${percent(stats.lifeScale - 1)}% travel time`;
    case "lightning": return `+${stats.chainBonus} chain targets, ${percent(stats.echoScale)}% damage return hit`;
    case "rocket": return `${stats.fragments} fragments, ${percent(stats.fragmentDamageScale)}% rocket damage each`;
    case "railgun": return `+${stats.penetrationBonus} pierce, +${percent(stats.damageScale - 1)}% base damage, +${percent(stats.chargePerHit)}% per prior hit up to +${percent(stats.chargePerHit * stats.maximumChargeHits)}%`;
    case "plasma": return `${stats.pulseDelay.toFixed(2)} s delay, ${percent(stats.pulseDamageScale)}% direct damage, ${percent(stats.pulseRadiusScale)}% splash radius`;
  }
}

function openEvolutionCodex() {
  const grid = document.getElementById("codexGrid");
  grid.replaceChildren();
  for (const recipe of Object.values(WEAPON_EVOLUTIONS)) {
    const weapon = WEAPON_DEFINITIONS[recipe.id];
    const discovered = save.discoveredEvolutions.includes(recipe.id);
    const card = document.createElement("article");
    card.className = "evolution-card";
    card.style.setProperty("--evolution-color", recipe.color);
    const base = document.createElement("p");
    base.textContent = weapon.name;
    const baseDescription = document.createElement("p");
    baseDescription.className = "arsenal-description";
    baseDescription.textContent = weapon.description;
    const name = document.createElement("h3");
    name.textContent = recipe.name;
    const state = document.createElement("p");
    state.className = discovered ? "evolution-state discovered" : "evolution-state";
    state.textContent = discovered ? "DISCOVERED" : "UNDISCOVERED";
    const requirement = document.createElement("p");
    requirement.textContent = recipeRequirements(recipe);
    const description = document.createElement("p");
    description.className = "arsenal-description";
    description.textContent = recipe.description;
    const stats = document.createElement("p");
    stats.textContent = evolutionStats(recipe);
    card.append(base, baseDescription, name, state, requirement, description, stats);
    grid.append(card);
  }
  setGameState(GAME_STATE.CODEX);
  document.getElementById("codexTitle").focus();
}

function appendStat(label, value) {
  const labelElement = document.createElement("span");
  labelElement.textContent = label;
  const valueElement = document.createElement("span");
  valueElement.textContent = String(value);
  statsList.append(labelElement, valueElement);
}

function openStats() {
  statsList.replaceChildren();
  appendStat("HIGH SCORE", save.highScore);
  for (const [id, label] of Object.entries(RUN_RECORDS)) {
    const value = id === "survival" ? formatRunTime(save.runRecords[id]) : save.runRecords[id];
    appendStat(label.toUpperCase(), value);
  }
  appendStat("TOTAL KILLS", save.totalKills);
  appendStat("BOSSES DEFEATED", save.bossesDefeated);
  appendStat("HIGHEST STAGE", save.highestStage);
  appendStat("HIGHEST LEVEL", save.highestLevel);
  appendStat("TOTAL COINS EARNED", save.totalCoinsEarned);
  appendStat("CURRENT COINS", save.coins);
  appendStat("EQUIPPED WEAPON", WEAPON_DEFINITIONS[save.selectedWeapon].name.toUpperCase());
  setGameState(GAME_STATE.STATS);
}

function initStars() {
  stars = Array.from({ length: 90 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    speed: 20 + Math.random() * 70,
    size: Math.random() < 0.2 ? 3 : Math.random() < 0.5 ? 2 : 1
  }));
}

function startRun() {
  if (window.AudioContext && navigator.userActivation?.isActive) {
    try {
      audioContext ??= new AudioContext();
      audioContext.resume().catch(() => {});
    } catch {
      audioContext = null;
    }
  }
  difficultyManager.reset();
  encounterManager.reset();
  nextBossDistance = ENDLESS_BALANCE.firstBossDistance;
  runWeaponInventory.reset();
  runBonuses = Object.fromEntries(PILOT_UPGRADES.map(({ id, step }) => [
    id, save.pilotUpgrades[id] * step
  ]));
  runStarter = save.selectedWeapon;
  runSkin = SHOP_ITEMS.find(item => item.id === save.selectedSkin);
  runTrail = SHOP_ITEMS.find(item => item.id === save.selectedTrail);
  const support = SHOP_ITEMS.find(item => item.id === save.selectedSupport);
  runSupport = support ? { item: support, cooldown: support.interval ?? 0, protection: 0 } : null;
  experience = 0;
  coinRemainder = 0;
  runWeaponInventory.add(runStarter, save.weaponUpgrades);
  runCoins = 0;
  runPickups = 0;
  runStats = { kills: 0, elites: 0, bosses: 0, damage: 0, weapons: [], evolutions: [], previousHighScore: save.highScore };
  player = entities.createPlayer(W, H);
  player.maxHp += runBonuses.health;
  player.hp = player.maxHp;
  player.speed *= 1 + runBonuses.movement / 100;
  player.shield = runBonuses.shield;
  pointer.active = false;
  pointer.x = player.x;
  pointer.y = player.y;
  keys.clear();
  resetRunObjects();
  updateHud();
  setGameState(GAME_STATE.PLAYING);
  message = "ENDLESS RUN";
  messageTimer = 1.8;
}

function resetRunObjects() {
  bullets = [];
  enemyBullets = [];
  enemies = [];
  drops = [];
  particles = [];
  lightningEffects = [];
  blastEffects = [];
  plasmaPulses = [];
  evolutionNotice = null;
  boss = null;
}

function addCoins(base) {
  const scaled = base * (100 + runBonuses.coins) + coinRemainder;
  const amount = Math.min(Math.floor(scaled / 100), Number.MAX_SAFE_INTEGER - save.coins);
  if (base === 5) runPickups++;
  coinRemainder = scaled % 100;
  if (!account) {
    save.coins += amount;
    save.totalCoinsEarned = Math.min(Number.MAX_SAFE_INTEGER, save.totalCoinsEarned + amount);
  }
  runCoins += amount;
  persistSave();
  return amount;
}

function gainExperience(base) {
  experience += base * (100 + runBonuses.experience);
  const threshold = XP_PER_STARTER_LEVEL * 100;
  while (experience >= threshold) {
    experience -= threshold;
    const entry = runWeaponInventory.collect(runStarter, save.weaponUpgrades);
    message = `PILOT LEVEL UP • ${entry.weapon.shortName} +${entry.temporaryLevel}`;
    messageTimer = 1.8;
    upgradeStarterPartner();
    checkWeaponEvolutions();
  }
}

function upgradeStarterPartner() {
  const starter = runWeaponInventory.getWeapons().find(entry => entry.weapon.id === runStarter);
  if (starter.temporaryLevel < EVOLUTION_BALANCE.weaponLevel) return;
  const { partner } = WEAPON_EVOLUTIONS[runStarter];
  const entry = runWeaponInventory.getWeapons().find(candidate => candidate.weapon.id === partner);
  if (entry && entry.temporaryLevel < EVOLUTION_BALANCE.partnerLevel) {
    runWeaponInventory.collect(partner, save.weaponUpgrades);
  }
}

function checkWeaponEvolutions() {
  let discoveryChanged = false;
  for (const entry of runWeaponInventory.getWeapons()) {
    if (!runWeaponInventory.evolve(entry.weapon.id)) continue;
    const { id, name, color } = entry.weapon.evolution;
    runStats.evolutions.push(id);
    evolutionNotice = { name, color, life: 2.6 };
    explode(player.x, player.y, 24, color);
    playEvolutionSound();
    if (!save.discoveredEvolutions.includes(id)) {
      save.discoveredEvolutions.push(id);
      discoveryChanged = true;
    }
  }
  if (discoveryChanged) persistSave();
}

function playEvolutionSound() {
  if (audioContext?.state !== "running") return;
  const tone = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  tone.type = "triangle";
  tone.frequency.setValueAtTime(440, now);
  tone.frequency.setValueAtTime(660, now + 0.08);
  tone.frequency.setValueAtTime(880, now + 0.16);
  gain.gain.setValueAtTime(0.09, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
  tone.connect(gain).connect(audioContext.destination);
  tone.start(now);
  tone.stop(now + 0.35);
}

function fireProjectileWeapon(weapon) {
  const twinOffset = weapon.evolution?.stats.offset;
  const count = twinOffset ? 2 : weapon.pellets;
  if (bullets.length + count > EVOLUTION_BALANCE.maximumPlayerBullets) return false;
  for (let i = 0; i < count; i++) {
    const progress = weapon.pellets === 1 ? 0.5 : i / (weapon.pellets - 1);
    const angle = (progress - 0.5) * weapon.spread;
    const bullet = entities.createPlayerProjectile(player, weapon, angle);
    if (twinOffset) bullet.x += i === 0 ? -twinOffset : twinOffset;
    bullets.push(bullet);
  }

  return true;
}

function damageImmediateTarget(target, damage) {
  if (!target || target.dead) return;
  if (target.hp <= 0) return;
  runStats.damage += Math.min(target.hp, damage);
  target.hp -= damage;

  if (target === boss) {
    if (target.hp <= 0) defeatBoss();
    return;
  }

  const index = enemies.indexOf(target);
  if (index >= 0 && target.hp <= 0) killEnemy(index);
}

function fireLightningWeapon(weapon) {
  const struckTargets = new Set();
  let firstTarget;
  let sourceX = player.x;
  let sourceY = player.y - 18;

  for (let index = 0; index < weapon.chain; index++) {
    const maximumDistance = index === 0 ? weapon.range : weapon.chainJumpRange;
    const target = nearestTarget(sourceX, sourceY, maximumDistance, struckTargets);
    if (!target) break;

    const targetX = target.x;
    const targetY = target.y;
    firstTarget ??= target;
    if (lightningEffects.length < EVOLUTION_BALANCE.maximumEffects) lightningEffects.push({
      x1: sourceX,
      y1: sourceY,
      x2: targetX,
      y2: targetY,
      life: weapon.effectDuration,
      maxLife: weapon.effectDuration,
      color: weapon.effectColor
    });
    struckTargets.add(target);
    damageImmediateTarget(target, weapon.damage);
    sourceX = targetX;
    sourceY = targetY;
  }

  const echo = weapon.evolution?.stats.echoScale;
  if (echo && firstTarget?.hp > 0) {
    damageImmediateTarget(firstTarget, weapon.damage * echo);
    addBlastEffect(firstTarget.x, firstTarget.y, 24, weapon.effectColor);
  }
  return struckTargets.size > 0;
}

function firePlayer() {
  let fired = false;
  for (const entry of runWeaponInventory.getWeapons()) {
    if (entry.fireCooldown > 0) continue;
    const weapon = entry.weapon;
    const didFire = weapon.kind === "lightning"
      ? fireLightningWeapon(weapon)
      : fireProjectileWeapon(weapon);
    if (didFire) {
      entry.fireCooldown = weapon.fireCooldown;
      fired = true;
    }
  }
  return fired;
}

function validTargets() {
  return boss ? [boss] : enemies;
}

function nearestTarget(x, y, maximumDistance = Infinity, excludedTargets = null) {
  const candidates = validTargets();
  let best = null;
  let bestDistance = maximumDistance * maximumDistance;

  for (const target of candidates) {
    if (target.dead || excludedTargets?.has(target)) continue;
    const dx = target.x - x;
    const dy = target.y - y;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = target;
    }
  }

  return best;
}

function spawnEnemy(options = {}) {
  enemies.push(entities.createEnemy(W, difficultyManager.settings, options));
}

function spawnBoss() {
  boss = entities.createBoss(W, runMetrics.difficulty);
  message = "BOSS";
  messageTimer = 1.5;
}

function shootAtPlayer(source, speed = 230, spread = 0, target = player) {
  enemyBullets.push(entities.createEnemyBullet(source, target, speed, spread));
}

function encounterEnemyCount(definition) {
  const pressure = Math.max(0, runMetrics.difficulty - 1);
  return Math.min(
    definition.maximumCount,
    Math.floor(definition.baseCount + pressure * definition.countPerDifficulty)
  );
}

function encounterSpawnX(definition, index) {
  if (definition.pattern === "fast") {
    if (index === 0) return W / 2;
    const step = Math.ceil(index / 2);
    const direction = index % 2 === 0 ? 1 : -1;
    return Math.max(50, Math.min(W - 50, W / 2 + direction * step * 82));
  }

  if (definition.pattern === "heavy") {
    return [W * 0.25, W * 0.5, W * 0.75][index % 3];
  }

  if (definition.pattern === "elite") return W / 2;

  const column = index % 5;
  const rowOffset = Math.floor(index / 5) % 2 === 0 ? -18 : 34;
  return Math.max(50, Math.min(W - 50, W * (0.18 + column * 0.16) + rowOffset));
}

function encounterEnemyType(definition, index, total) {
  if (definition.pattern === "elite") return "shooter";
  if (definition.pattern === "heavy") return index % 3 === 1 ? "basic" : "shooter";
  if (definition.pattern === "fast") {
    if (runMetrics.difficulty >= 4 && index === total - 1) return "shooter";
    return index % 2 === 0 ? "zigzag" : "basic";
  }
  if (runMetrics.difficulty >= 5 && index % 5 === 4) return "shooter";
  return index % 4 === 3 ? "zigzag" : "basic";
}

function spawnEncounterEnemy(definition, runtime) {
  const elite = definition.pattern === "elite";
  spawnEnemy({
    x: encounterSpawnX(definition, runtime.spawned),
    type: encounterEnemyType(definition, runtime.spawned, runtime.total),
    speedMultiplier: definition.speedMultiplier,
    hp: elite ? 3 : 2,
    w: elite ? 34 : undefined,
    h: elite ? 28 : undefined,
    shootTimer: elite ? 0.85 : undefined,
    fireRateMultiplier: definition.pattern === "heavy" ? 0.85 : 1,
    scoreValue: elite ? 350 : 100,
    elite
  });
}

function startEncounter(definition) {
  if (definition.kind === "quiet") {
    return { remaining: definition.duration };
  }

  if (definition.kind === "supply") {
    const rewardType = player.hp < player.maxHp ? "heal" : "coin";
    const reward = entities.createDrop(W / 2, 145, rewardType);
    reward.encounterReward = true;
    drops.push(reward);
    return { remaining: definition.duration, reward };
  }

  return {
    spawned: 0,
    spawnTimer: 0,
    total: encounterEnemyCount(definition)
  };
}

function updateEncounter(activeEncounter, dt) {
  const { definition, runtime } = activeEncounter;

  if (definition.kind === "quiet") {
    runtime.remaining -= dt;
    return;
  }

  if (definition.kind === "supply") {
    runtime.remaining -= dt;
    if (runtime.remaining <= 0) runtime.reward.dead = true;
    return;
  }

  runtime.spawnTimer -= dt;

  if (
    runtime.spawned < runtime.total
    && runtime.spawnTimer <= 0
    && enemies.length < difficultyManager.settings.maximumEnemies
  ) {
    spawnEncounterEnemy(definition, runtime);
    runtime.spawned++;
    runtime.spawnTimer = definition.spawnSpacing;
  }
}

function isEncounterComplete(activeEncounter) {
  const { definition, runtime } = activeEncounter;
  if (definition.kind === "quiet") return runtime.remaining <= 0;
  if (definition.kind === "supply") {
    return runtime.remaining <= 0 || !drops.includes(runtime.reward);
  }
  return runtime.spawned >= runtime.total && enemies.length === 0;
}

const encounterContext = Object.freeze({
  isComplete: isEncounterComplete,
  onStart(definition) {
    message = definition.name;
    messageTimer = 1.05;
  },
  onComplete() {
    if (runMetrics.distance < nextBossDistance) return;
    spawnBoss();
    nextBossDistance = runMetrics.distance + ENDLESS_BALANCE.bossDistanceInterval;
  },
  start: startEncounter,
  update: updateEncounter
});

function dropUpgrade(x, y) {
  if (Math.random() > 0.18) return;

  const type = player.hp < player.maxHp && Math.random() < 0.5 ? "heal" : "coin";
  drops.push(entities.createDrop(x, y, type));
}

function dropWeapon(x, y, guaranteed = false) {
  const { partner } = WEAPON_EVOLUTIONS[runStarter];
  const milestone = (runStats.kills + 1) % EVOLUTION_BALANCE.partnerDropEveryKills === 0;
  const needsPartner = milestone && !runWeaponInventory.has(partner) && !drops.some(drop => drop.weaponId === partner);
  if (!needsPartner && !guaranteed && Math.random() >= WEAPON_DROP_CHANCE) return;
  const weaponIds = Object.keys(WEAPON_DEFINITIONS);
  const weaponId = needsPartner ? partner : weaponIds[Math.floor(Math.random() * weaponIds.length)];
  // Leave any coin/heal pickup from the same enemy visible beside the weapon.
  const offsetX = x > W - 38 ? x - 24 : x + 24;
  const dropX = Math.max(14, Math.min(W - 14, offsetX));
  drops.push(entities.createDrop(dropX, Math.max(30, y), "weapon", weaponId));
}

function applyDrop(type, weaponId = null) {
  if (!gameState.is(GAME_STATE.PLAYING)) return;

  if (type === "weapon") {
    const alreadyOwned = runWeaponInventory.has(weaponId);
    const entry = runWeaponInventory.collect(weaponId, save.weaponUpgrades);
    if (!entry) return;
    if (!alreadyOwned) runStats.weapons.push(entry.weapon.shortName);
    message = alreadyOwned
      ? `${entry.weapon.shortName} +${entry.temporaryLevel} (DUPLICATE)`
      : `NEW WEAPON: ${entry.weapon.shortName}`;
    messageTimer = 1.8;
    upgradeStarterPartner();
    checkWeaponEvolutions();
    updateHud();
    return;
  }

  if (type === "coin") {
    message = `+${addCoins(5)} COINS`;
    messageTimer = 0.8;
    return;
  }

  if (type === "heal") {
    player.hp = Math.min(player.maxHp, player.hp + 1);
    message = "+1 HP";
    messageTimer = 0.8;
  }
}

function explode(x, y, count = 10, color) {
  const available = Math.min(count, EVOLUTION_BALANCE.maximumParticles - particles.length);
  for (let i = 0; i < available; i++) {
    particles.push(entities.createParticle(x, y, color));
  }
}

function addBlastEffect(x, y, radius, color) {
  if (blastEffects.length >= EVOLUTION_BALANCE.maximumEffects) return;
  blastEffects.push({
    x,
    y,
    radius,
    color,
    life: 0.24,
    maxLife: 0.24
  });
}

function damageArea(x, y, radius, damage, excludedTarget = null) {
  const radiusSquared = radius * radius;
  const targets = [...validTargets()];

  for (const target of targets) {
    if (target === excludedTarget || target.dead) continue;
    const dx = target.x - x;
    const dy = target.y - y;
    if (dx * dx + dy * dy <= radiusSquared) damageImmediateTarget(target, damage);
  }
}

function launchFragments(bullet, impactTarget) {
  const stats = bullet.evolution.stats;
  const fragment = {
    damage: bullet.damage * stats.fragmentDamageScale,
    projectileColor: bullet.color,
    projectileSpeed: stats.fragmentSpeed,
    projectileLife: stats.fragmentLife,
    projectileWidth: 5,
    projectileHeight: 8
  };
  if (bullets.length + stats.fragments > EVOLUTION_BALANCE.maximumPlayerBullets) return;
  const blastTargets = validTargets().filter(target =>
    target === impactTarget || Math.hypot(target.x - bullet.x, target.y - bullet.y) <= bullet.blastRadius
  );
  for (let i = 0; i < stats.fragments; i++) {
    const angle = (i / (stats.fragments - 1) - 0.5) * stats.fragmentSpread;
    const shot = entities.createPlayerProjectile({ x: bullet.x, y: bullet.y + 18 }, fragment, angle);
    // Only targets that escaped the initial blast can be hit by its fragments.
    shot.hitTargets.push(...blastTargets);
    bullets.push(shot);
  }
}

function updatePlasmaPulses(dt) {
  for (let i = plasmaPulses.length - 1; i >= 0; i--) {
    const pulse = plasmaPulses[i];
    pulse.life -= dt;
    if (pulse.life > 0) continue;
    plasmaPulses.splice(i, 1);
    damageArea(pulse.x, pulse.y, pulse.radius, pulse.damage);
    addBlastEffect(pulse.x, pulse.y, pulse.radius, pulse.color);
    explode(pulse.x, pulse.y, 12, pulse.color);
  }
}

function resolveProjectileImpact(bullet, target) {
  if (bullet.hitTargets.includes(target)) return false;
  bullet.hitTargets.push(target);
  const stats = bullet.evolution?.stats;

  if (bullet.projectileType === "rocket") {
    addBlastEffect(bullet.x, bullet.y, bullet.blastRadius, bullet.evolution?.color ?? "#ff9a5b");
    explode(bullet.x, bullet.y, 26, bullet.evolution?.color);
    if (stats?.fragments) launchFragments(bullet, target);
    damageImmediateTarget(target, bullet.damage);
    damageArea(bullet.x, bullet.y, bullet.blastRadius, bullet.damage, target);
    return true;
  }

  if (bullet.projectileType === "plasma") {
    damageImmediateTarget(target, bullet.damage);
    addBlastEffect(bullet.x, bullet.y, bullet.splashRadius, bullet.evolution?.color ?? "#d278ff");
    explode(bullet.x, bullet.y, 16, bullet.evolution?.color);
    if (stats?.pulseDelay && plasmaPulses.length < EVOLUTION_BALANCE.maximumEffects) {
      plasmaPulses.push({
        x: bullet.x, y: bullet.y, color: bullet.color, life: stats.pulseDelay,
        radius: bullet.splashRadius * stats.pulseRadiusScale,
        damage: bullet.damage * stats.pulseDamageScale
      });
    }
    damageArea(bullet.x, bullet.y, bullet.splashRadius, bullet.splashDamage, target);
    return true;
  }

  const charge = stats?.chargePerHit
    ? Math.min(bullet.hitTargets.length - 1, stats.maximumChargeHits) * stats.chargePerHit
    : 0;
  damageImmediateTarget(target, bullet.damage * (1 + charge));
  if (bullet.evolution) explode(bullet.x, bullet.y, 4, bullet.color);
  bullet.remainingHits--;
  return bullet.remainingHits <= 0;
}

function damagePlayer(amount = 1) {
  if (player.invincible > 0 || !gameState.is(GAME_STATE.PLAYING)) return;
  if (runSupport?.protection > 0) {
    runSupport.protection = 0;
    amount--;
  }
  const absorbed = Math.min(player.shield, amount);
  player.shield -= absorbed;
  player.hp -= amount - absorbed;
  player.invincible = 1.1;
  explode(player.x, player.y, 18);
  if (player.hp <= 0) endRun();
}

function killEnemy(index) {
  const enemy = enemies[index];
  explode(enemy.x, enemy.y, 12);
  dropUpgrade(enemy.x, enemy.y);
  dropWeapon(enemy.x, enemy.y, enemy.elite);
  enemy.dead = true;
  enemies.splice(index, 1);
  runStats.kills++;
  if (enemy.elite) runStats.elites++;
  save.totalKills++;
  difficultyManager.addScore(enemy.scoreValue);
  addCoins(1);
  gainExperience(1);
}

function defeatBoss() {
  explode(boss.x, boss.y, 55);
  boss = null;
  runStats.kills++;
  runStats.bosses++;
  save.bossesDefeated++;
  save.totalKills++;
  difficultyManager.addScore(2500);
  const reward = addCoins(10);
  gainExperience(5);
  save.highScore = Math.max(save.highScore, runMetrics.score);
  persistSave();
  message = `BOSS DEFEATED +${reward}`;
  messageTimer = 2;
}

function endRun() {
  if (!gameState.is(GAME_STATE.PLAYING) && !gameState.is(GAME_STATE.PAUSED)) return;
  const records = [];
  if (runMetrics.score > runStats.previousHighScore) records.push("High score");
  const values = {
    survival: Math.floor(runMetrics.survivalTime),
    kills: runStats.kills,
    elites: runStats.elites,
    bosses: runStats.bosses,
    damage: Math.round(runStats.damage),
    weapons: runStats.weapons.length,
    coins: runCoins
  };
  for (const [id, value] of Object.entries(values)) {
    if (value > save.runRecords[id]) {
      save.runRecords[id] = value;
      records.push(RUN_RECORDS[id]);
    }
  }
  save.highScore = Math.max(save.highScore, runMetrics.score);
  persistSave();

  document.getElementById("gameOverScoreText").textContent = `SCORE: ${runMetrics.score.toLocaleString("en-US")}`;
  document.getElementById("gameOverDistanceText").textContent = `DISTANCE: ${formatRunDistance(runMetrics.distance)}`;
  document.getElementById("gameOverTimeText").textContent = `SURVIVAL TIME: ${formatRunTime(runMetrics.survivalTime)}`;
  document.getElementById("runCoinsText").textContent = `RUN COINS: ${runCoins}`;
  document.getElementById("runKillsText").textContent =
    `KILLS: ${values.kills} • ELITES: ${values.elites} • BOSSES: ${values.bosses}`;
  document.getElementById("runDamageText").textContent = `DAMAGE DEALT: ${values.damage}`;
  document.getElementById("runWeaponsText").textContent =
    `WEAPONS ACQUIRED: ${runStats.weapons.join(", ") || "None"}`;
  document.getElementById("runRecordsText").textContent =
    `PERSONAL RECORDS: ${records.join(", ") || "None this run"}`;
  document.getElementById("totalCoinsText").textContent = `TOTAL COINS: ${save.coins}`;
  runWeaponInventory.reset();
  drops = drops.filter(drop => drop.type !== "weapon");
  setGameState(GAME_STATE.GAME_OVER);
  const syncStatus = document.getElementById("runSyncStatus");
  syncStatus.classList.toggle("hidden", !runId);
  if (account && runId) {
    savePendingClaim({
      id: runId,
      results: {
        ...values, pickups: runPickups, score: runMetrics.score, distance: Math.floor(runMetrics.distance),
        evolutions: runStats.evolutions,
        discoveries: runStats.evolutions.filter(id => !account.progress.discoveredEvolutions.includes(id))
      }
    });
    runId = null;
    syncStatus.textContent = "Saving run to your account…";
    void syncFinishedRun(syncStatus);
  }
}

function updateStars(dt) {
  for (const star of stars) {
    star.y += star.speed * dt;
    if (star.y > H) {
      star.y = -2;
      star.x = Math.random() * W;
    }
  }
}

function updatePlayer(dt) {
  for (const entry of runWeaponInventory.getWeapons()) entry.fireCooldown -= dt;
  player.invincible -= dt;
  messageTimer -= dt;
  if (evolutionNotice) evolutionNotice.life -= dt;

  let dx = 0;
  let dy = 0;
  if (keys.has("ArrowLeft") || keys.has("a")) dx--;
  if (keys.has("ArrowRight") || keys.has("d")) dx++;
  if (keys.has("ArrowUp") || keys.has("w")) dy--;
  if (keys.has("ArrowDown") || keys.has("s")) dy++;

  if (pointer.active) {
    const follow = Math.min(1, dt * 12 * (1 + runBonuses.movement / 100));
    player.x += (pointer.x - player.x) * follow;
    player.y += (pointer.y - player.y) * follow;
  } else if (dx || dy) {
    const length = Math.hypot(dx, dy) || 1;
    player.x += dx / length * player.speed * dt;
    player.y += dy / length * player.speed * dt;
  }

  player.x = Math.max(22, Math.min(W - 22, player.x));
  player.y = Math.max(115, Math.min(H - 42, player.y));

  if (pointer.active || keys.has("Space")) {
    firePlayer();
  }
}

function updatePlayerBullets(dt) {
  for (const bullet of bullets) {
    if (Number.isFinite(bullet.life)) bullet.life -= dt;
    if (bullet.homing > 0) {
      const target = nearestTarget(bullet.x, bullet.y);
      if (target) {
        const desired = Math.atan2(target.y - bullet.y, target.x - bullet.x);
        const speed = Math.hypot(bullet.vx, bullet.vy);
        const strength = 0.8 + bullet.homing * 0.55;
        bullet.vx += Math.cos(desired) * strength * 220 * dt;
        bullet.vy += Math.sin(desired) * strength * 220 * dt;
        const newSpeed = Math.hypot(bullet.vx, bullet.vy) || 1;
        bullet.vx = bullet.vx / newSpeed * speed;
        bullet.vy = bullet.vy / newSpeed * speed;
      }
    }

    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
  }

  bullets = bullets.filter(bullet => (
    (!Number.isFinite(bullet.life) || bullet.life > 0)
    && bullet.y > -30
    && bullet.y < H + 30
    && bullet.x > -30
    && bullet.x < W + 30
  ));
}

function updateLightningEffects(dt) {
  for (const effect of lightningEffects) effect.life -= dt;
  lightningEffects = lightningEffects.filter(effect => effect.life > 0);
}

function updateBlastEffects(dt) {
  for (const effect of blastEffects) effect.life -= dt;
  blastEffects = blastEffects.filter(effect => effect.life > 0);
}

function updateEnemyBullets(dt) {
  for (const bullet of enemyBullets) {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    if (entities.hit(bullet, player)) {
      bullet.dead = true;
      damagePlayer(1);
    }
  }

  enemyBullets = enemyBullets.filter(bullet => (
    !bullet.dead
    && bullet.y > -40
    && bullet.y < H + 40
    && bullet.x > -40
    && bullet.x < W + 40
  ));
}

function updateEliteAttack(enemy, dt) {
  if (enemy.y <= 36 || enemy.y >= player.y - 52) {
    enemy.lockedTarget = null;
    enemy.shootTimer = Math.max(enemy.shootTimer, 0.45);
    return;
  }

  enemy.shootTimer -= dt;
  if (enemy.shootTimer > 0) return;

  if (!enemy.lockedTarget) {
    enemy.lockedTarget = { x: player.x, y: player.y };
    enemy.shootTimer = 0.55;
    return;
  }

  const { maximumEnemyBullets, enemyProjectileSpeed } = difficultyManager.settings;
  if (enemyBullets.length + 3 <= maximumEnemyBullets) {
    for (const spread of [-0.12, 0, 0.12]) {
      shootAtPlayer(enemy, enemyProjectileSpeed, spread, enemy.lockedTarget);
    }
  }
  enemy.lockedTarget = null;
  enemy.shootTimer = 1.15;
}

function updateEnemies(dt) {
  for (const enemy of enemies) {
    enemy.age += dt;
    enemy.y += enemy.speed * dt;

    if (enemy.type === "zigzag") {
      enemy.x = enemy.baseX + Math.sin(enemy.age * 4.2) * 75;
    }

    if (enemy.elite) {
      updateEliteAttack(enemy, dt);
    } else if (enemy.type === "shooter") {
      enemy.shootTimer -= dt;
      if (enemy.shootTimer <= 0 && enemy.y > 20) {
        if (enemyBullets.length < difficultyManager.settings.maximumEnemyBullets) {
          shootAtPlayer(enemy, difficultyManager.settings.enemyProjectileSpeed);
        }
        enemy.shootTimer = difficultyManager.settings.shooterCooldown * enemy.fireRateMultiplier;
      }
    }

    if (entities.hit(enemy, player)) {
      enemy.dead = true;
      damagePlayer(1);
      explode(enemy.x, enemy.y, 10);
      if (!gameState.is(GAME_STATE.PLAYING)) break;
    }

    if (enemy.y > H + 35) enemy.dead = true;
  }
}

function resolvePlayerBulletHits() {
  const targets = [...enemies];
  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    let consumed = false;

    for (const enemy of targets) {
      if (
        !enemy.dead
        && !bullet.hitTargets.includes(enemy)
        && entities.hit(bullet, enemy)
      ) {
        consumed = resolveProjectileImpact(bullet, enemy);
        if (consumed) break;
      }
    }

    if (!consumed && boss && !bullet.hitTargets.includes(boss) && entities.hit(bullet, boss)) {
      consumed = resolveProjectileImpact(bullet, boss);
    }

    if (consumed) {
      bullets.splice(i, 1);
    }
  }

  enemies = enemies.filter(enemy => !enemy.dead);
}

function updateBoss(dt) {
  if (!boss) return;

  if (boss.phase === 1 && boss.hp <= boss.maxHp / 2) {
    boss.phase = 2;
    boss.shootTimer = 1.25;
    message = "BOSS OVERDRIVE";
    messageTimer = 1.25;
  }

  boss.age += dt;
  const speedMultiplier = boss.phase === 2 ? 1.25 : 1;
  boss.x = Math.max(90, Math.min(W - 90, boss.x + boss.dir * boss.speed * speedMultiplier * dt));
  if (boss.x === 90 || boss.x === W - 90) boss.dir = boss.x === 90 ? 1 : -1;
  boss.shootTimer -= dt;

  if (boss.shootTimer <= 0) {
    const narrow = boss.phase === 2 && boss.narrowVolley;
    const count = narrow ? 3 : 3 + Math.min(4, Math.floor(runMetrics.difficulty / 2));
    const step = narrow ? 0.09 : boss.phase === 2 ? 0.27 : 0.18;
    const projectileSpeed = difficultyManager.settings.enemyProjectileSpeed * (narrow ? 1.12 : 1);
    for (let i = 0; i < count && enemyBullets.length < difficultyManager.settings.maximumEnemyBullets; i++) {
      shootAtPlayer(boss, projectileSpeed, (i - (count - 1) / 2) * step);
    }
    boss.narrowVolley = !boss.narrowVolley && boss.phase === 2;
    const cooldown = Math.max(0.5, 1.05 - (runMetrics.difficulty - 1) * 0.06);
    boss.shootTimer = boss.phase === 2 ? Math.max(0.5, cooldown * 0.85) : cooldown;
  }

  if (entities.hit(boss, player)) damagePlayer(2);
}

function updateDrops(dt) {
  if (!gameState.is(GAME_STATE.PLAYING)) return;
  for (const drop of drops) {
    if (drop.dead) continue;
    drop.age += dt;
    drop.y += drop.speed * dt;
    drop.x += Math.sin(drop.age * 5) * 28 * dt;
    let collected = entities.hit(drop, player);
    if (runSupport?.item.id === "support-collector") {
      const dx = player.x - drop.x;
      const dy = player.y - drop.y;
      const distance = Math.hypot(dx, dy);
      const { range, collectRange, pullSpeed } = runSupport.item;
      collected ||= distance <= collectRange;
      if (!collected && distance <= range) {
        const travel = Math.min(distance, pullSpeed * dt);
        drop.x += dx / distance * travel;
        drop.y += dy / distance * travel;
      }
    }
    if (collected) {
      drop.dead = true;
      applyDrop(drop.type, drop.weaponId);
    }
  }

  drops = drops.filter(drop => !drop.dead && drop.y < H + 30);
}

function updateSupport(dt) {
  if (!runSupport) return;
  const { item } = runSupport;
  if (item.id === "support-collector") return;
  runSupport.cooldown -= dt;
  runSupport.protection = Math.max(0, runSupport.protection - dt);
  if (runSupport.cooldown > 0) return;

  if (item.id === "support-guardian") {
    runSupport.protection = item.duration;
  } else {
    const x = player.x + 35;
    const y = player.y + 3;
    const target = nearestTarget(x, y, item.range);
    if (!target) {
      runSupport.cooldown = 0.1;
      return;
    }
    if (lightningEffects.length < EVOLUTION_BALANCE.maximumEffects) lightningEffects.push({ x1: x, y1: y, x2: target.x, y2: target.y,
      life: 0.12, maxLife: 0.12, color: item.color });
    damageImmediateTarget(target, item.damage);
  }
  runSupport.cooldown = item.interval;
}

function updateParticles(dt) {
  for (const particle of particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= 0.97;
    particle.vy *= 0.97;
    particle.life -= dt;
  }

  particles = particles.filter(particle => particle.life > 0);
}

function update(dt) {
  if (gameState.is(GAME_STATE.PAUSED)) return;
  updateStars(dt);

  if (!gameState.is(GAME_STATE.PLAYING) || !player) return;

  difficultyManager.update(dt);
  updatePlayer(dt);
  updatePlayerBullets(dt);
  updateLightningEffects(dt);
  updateBlastEffects(dt);
  updateEnemyBullets(dt);
  if (!gameState.is(GAME_STATE.PLAYING)) return;
  if (!boss) encounterManager.update(dt, encounterContext);
  updateEnemies(dt);
  if (!gameState.is(GAME_STATE.PLAYING)) return;
  resolvePlayerBulletHits();
  updatePlasmaPulses(dt);
  updateBoss(dt);
  if (!gameState.is(GAME_STATE.PLAYING)) return;
  updateSupport(dt);
  updateDrops(dt);
  updateParticles(dt);
  updateHud();
}

function drawBackground() {
  ctx.fillStyle = "#03050d";
  ctx.fillRect(0, 0, W, H);

  for (const star of stars) {
    ctx.fillStyle = star.speed > 65 ? "#bdefff" : "#4d6b91";
    ctx.fillRect(Math.floor(star.x), Math.floor(star.y), star.size, star.size);
  }

  ctx.fillStyle = "rgba(33, 68, 109, 0.12)";
  for (let y = 0; y < H; y += 32) ctx.fillRect(0, y, W, 1);
}

function drawShip(context, x, y, skin, trail, flame) {
  context.fillStyle = skin.color;
  context.fillRect(x - 5, y - 17, 10, 8);
  context.fillRect(x - 11, y - 9, 22, 14);
  context.fillRect(x - 18, y - 2, 36, 9);
  context.fillStyle = "#d6fbff";
  context.fillRect(x - 3, y - 11, 6, 7);
  context.fillStyle = skin.accent;
  context.fillRect(x - 15, y + 7, 8, 6);
  context.fillRect(x + 7, y + 7, 8, 6);
  context.fillStyle = trail.color;
  context.fillRect(x - 11, y + 13, 6, 7 + flame);
  context.fillRect(x + 5, y + 13, 6, 7 + flame);
}

function drawDrone(context, item, x, y) {
  context.fillStyle = item.color;
  if (item.id === "support-scout-wing") {
    context.fillRect(x - 3, y - 9, 6, 17);
    context.fillRect(x - 11, y - 2, 22, 5);
  } else if (item.id === "support-guardian") {
    context.fillRect(x - 8, y - 7, 16, 10);
    context.fillRect(x - 4, y + 3, 8, 5);
  } else {
    context.fillRect(x - 9, y - 5, 5, 11);
    context.fillRect(x + 4, y - 5, 5, 11);
    context.fillRect(x - 4, y + 2, 8, 6);
  }
  context.fillStyle = "#e9fbff";
  context.fillRect(x - 2, y - 2, 4, 4);
}

function drawPlayer() {
  if (!player) return;
  const x = Math.round(player.x);
  const y = Math.round(player.y);
  if (runSupport) drawDrone(ctx, runSupport.item, x + 35, y + 3);
  if (player.shield || runSupport?.protection > 0) {
    ctx.strokeStyle = runSupport?.protection > 0 ? "#88b8ff" : "#68ecda";
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (player.invincible > 0 && Math.floor(player.invincible * 14) % 2 === 0) return;
  drawShip(ctx, x, y, runSkin, runTrail, Math.floor(runMetrics.survivalTime * 32) % 5);
}

function drawEnemy(enemy) {
  const x = Math.round(enemy.x);
  const y = Math.round(enemy.y);
  ctx.fillStyle = enemy.type === "zigzag"
    ? "#f762ff"
    : enemy.type === "shooter"
      ? "#ffb13b"
      : "#ff4f6f";
  ctx.fillRect(x - 12, y - 8, 24, 14);
  ctx.fillRect(x - 18, y - 2, 8, 8);
  ctx.fillRect(x + 10, y - 2, 8, 8);
  ctx.fillStyle = "#ffe5eb";
  ctx.fillRect(x - 5, y - 5, 4, 4);
  ctx.fillRect(x + 2, y - 5, 4, 4);

  if (enemy.elite) {
    if (enemy.lockedTarget) {
      ctx.strokeStyle = "#ffab55";
      ctx.setLineDash([6, 9]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(enemy.lockedTarget.x, enemy.lockedTarget.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = "#ffe45c";
    ctx.lineWidth = 3;
    ctx.strokeRect(x - enemy.w / 2 - 4, y - enemy.h / 2 - 4, enemy.w + 8, enemy.h + 8);
    ctx.lineWidth = 1;
  }

  if (enemy.maxHp > 1) {
    ctx.fillStyle = "#42111b";
    ctx.fillRect(x - 12, y - 14, 24, 3);
    ctx.fillStyle = "#68f093";
    ctx.fillRect(x - 12, y - 14, Math.max(0, 24 * enemy.hp / enemy.maxHp), 3);
  }
}

function drawBoss() {
  if (!boss) return;

  const x = Math.round(boss.x);
  const y = Math.round(boss.y);
  ctx.fillStyle = boss.phase === 2 ? "#ff6b42" : "#bc3fff";
  ctx.fillRect(x - 42, y - 20, 84, 40);
  ctx.fillRect(x - 56, y - 8, 112, 25);
  ctx.fillStyle = "#f8d7ff";
  ctx.fillRect(x - 17, y - 12, 34, 15);
  ctx.fillStyle = "#ff3c73";
  ctx.fillRect(x - 8, y - 8, 16, 7);
  ctx.fillStyle = "#5e167c";
  ctx.fillRect(x - 52, y + 17, 20, 10);
  ctx.fillRect(x + 32, y + 17, 20, 10);
  ctx.fillStyle = "#2b0a3c";
  ctx.fillRect(150, 54, 500, 12);
  ctx.fillStyle = "#ff477e";
  ctx.fillRect(150, 54, Math.max(0, 500 * boss.hp / boss.maxHp), 12);
  ctx.strokeStyle = "#ffd7e4";
  ctx.strokeRect(149.5, 53.5, 501, 13);
  ctx.fillStyle = "#ffd7e4";
  ctx.fillRect(399, 54, 2, 12);
}

function drawDrop(drop) {
  const labels = { heal: "+", coin: "$" };
  const colors = { heal: "#ff6a87", coin: "#ffd34e" };
  const weapon = drop.type === "weapon" ? WEAPON_DEFINITIONS[drop.weaponId] : null;
  if (drop.type === "weapon" && !weapon) return;
  const color = weapon ? weapon.projectileColor || weapon.effectColor : colors[drop.type];
  ctx.fillStyle = "#07101e";
  ctx.fillRect(Math.round(drop.x - 10), Math.round(drop.y - 10), 20, 20);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(Math.round(drop.x - 10), Math.round(drop.y - 10), 20, 20);
  ctx.fillStyle = color;
  ctx.font = "bold 15px Courier New";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(weapon ? "W" : labels[drop.type], Math.round(drop.x), Math.round(drop.y + 1));
  if (weapon) {
    ctx.font = "bold 11px Courier New";
    const width = ctx.measureText(weapon.shortName).width;
    const x = Math.round(Math.max(width / 2 + 2, Math.min(W - width / 2 - 2, drop.x)));
    const y = Math.round(drop.y - 20);
    ctx.fillStyle = "#07101e";
    ctx.fillRect(x - width / 2 - 2, y - 7, width + 4, 14);
    ctx.fillStyle = color;
    ctx.fillText(weapon.shortName, x, y);
  }
}

function drawProjectiles() {
  for (const bullet of bullets) {
    const x = Math.round(bullet.x);
    const y = Math.round(bullet.y);

    if (bullet.evolution) {
      ctx.fillStyle = bullet.color;
      ctx.globalAlpha = 0.30;
      ctx.fillRect(x - bullet.w / 2 - 2, y - bullet.h / 2, bullet.w + 4, bullet.h + 7);
      ctx.globalAlpha = 1;
    }

    if (bullet.projectileType === "rocket") {
      ctx.fillStyle = "#ffdf72";
      ctx.fillRect(x - 3, y + 7, 6, 7);
      ctx.fillStyle = bullet.color;
      ctx.fillRect(x - 5, y - 8, 10, 16);
      ctx.fillStyle = "#fff0d0";
      ctx.fillRect(x - 2, y - 10, 4, 5);
      continue;
    }

    if (bullet.projectileType === "railgun") {
      ctx.fillStyle = "rgba(89, 236, 255, 0.35)";
      ctx.fillRect(x - bullet.w / 2 - 3, y - bullet.h / 2, bullet.w + 6, bullet.h);
      ctx.fillStyle = bullet.color;
      ctx.fillRect(x - bullet.w / 2, y - bullet.h / 2, bullet.w, bullet.h);
      continue;
    }

    if (bullet.projectileType === "plasma") {
      ctx.fillStyle = "rgba(210, 120, 255, 0.35)";
      ctx.fillRect(x - bullet.w / 2 - 3, y - bullet.h / 2 - 3, bullet.w + 6, bullet.h + 6);
      ctx.fillStyle = bullet.color;
      ctx.fillRect(x - bullet.w / 2, y - bullet.h / 2, bullet.w, bullet.h);
      ctx.fillStyle = "#f4d8ff";
      ctx.fillRect(x - bullet.w / 4, y - bullet.h / 4, bullet.w / 2, bullet.h / 2);
      continue;
    }

    ctx.fillStyle = bullet.color || "#7ff8ff";
    ctx.fillRect(
      Math.round(x - bullet.w / 2),
      Math.round(y - bullet.h / 2),
      bullet.w,
      bullet.h
    );
  }

  for (const bullet of enemyBullets) {
    ctx.fillStyle = "#ff4568";
    ctx.fillRect(Math.round(bullet.x - 4), Math.round(bullet.y - 4), 8, 8);
  }
}

function drawLightningEffects() {
  for (const effect of lightningEffects) {
    ctx.globalAlpha = Math.max(0, effect.life / effect.maxLife);
    ctx.fillStyle = effect.color;

    const segments = 22;
    for (let i = 0; i <= segments; i++) {
      const progress = i / segments;
      const jitter = i === 0 || i === segments
        ? 0
        : Math.sin(i * 2.4 + effect.life * 95) * 6;
      const x = effect.x1 + (effect.x2 - effect.x1) * progress + jitter;
      const y = effect.y1 + (effect.y2 - effect.y1) * progress;
      ctx.fillRect(Math.round(x - 2), Math.round(y - 2), 4, 4);
    }
  }
  ctx.globalAlpha = 1;
}

function drawBlastEffects() {
  for (const pulse of plasmaPulses) {
    ctx.strokeStyle = pulse.color;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  for (const effect of blastEffects) {
    const progress = 1 - effect.life / effect.maxLife;
    const radius = Math.max(4, effect.radius * progress);
    ctx.globalAlpha = Math.max(0, effect.life / effect.maxLife);
    ctx.fillStyle = effect.color;
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, radius * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = effect.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
}

function drawParticles() {
  for (const particle of particles) {
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.fillStyle = particle.color ?? "#ffcf57";
    ctx.fillRect(Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
  }
  ctx.globalAlpha = 1;
}

function drawMessage() {
  if (messageTimer > 0) drawBanner(message, 260, "#59ecff");
  if (evolutionNotice?.life > 0) {
    drawBanner(`EVOLVED: ${evolutionNotice.name.toUpperCase()}`, messageTimer > 0 ? 174 : 260, evolutionNotice.color);
  }
}

function drawBanner(text, y, color) {
  ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
  ctx.fillRect(170, y, 460, 72);
  ctx.strokeStyle = color;
  ctx.strokeRect(170.5, y + 0.5, 459, 71);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 30px Courier New";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, W / 2, y + 36, 435);
}

function draw() {
  drawBackground();

  if (![GAME_STATE.PLAYING, GAME_STATE.PAUSED, GAME_STATE.GAME_OVER, GAME_STATE.VICTORY].includes(gameState.current)) return;

  drawProjectiles();
  for (const enemy of enemies) drawEnemy(enemy);
  for (const drop of drops) drawDrop(drop);
  drawBoss();
  drawLightningEffects();
  drawBlastEffects();
  drawPlayer();
  drawParticles();
  drawMessage();
}

function updateHud() {
  if (!player) return;
  document.getElementById("distanceText").textContent = `DISTANCE ${formatRunDistance(runMetrics.distance)}`;
  document.getElementById("hpText").textContent = `HP ${Math.max(0, player.hp)}/${player.maxHp}${player.shield ? ` • SHIELD ${player.shield}` : ""}`;
  document.getElementById("scoreText").textContent = `SCORE ${runMetrics.score.toLocaleString("en-US")}`;
  document.getElementById("multiplierText").textContent = `MULTIPLIER x${runMetrics.multiplier}`;
  const weaponNames = runWeaponInventory.getWeapons().map(entry => (
    `${entry.weapon.name.toUpperCase()} +${entry.temporaryLevel}`
  ));
  const weaponText = document.getElementById("upgradeText");
  weaponText.textContent = weaponNames.length === 1
    ? `WEAPON ${weaponNames[0]}`
    : `WEAPONS ${weaponNames.length}/${MAX_RUN_WEAPONS}`;
  weaponText.title = weaponNames.join(", ");
  const starter = runWeaponInventory.getWeapons().find(entry => entry.weapon.id === runStarter);
  const recipe = WEAPON_EVOLUTIONS[runStarter];
  const partner = runWeaponInventory.getWeapons().find(entry => entry.weapon.id === recipe.partner);
  const progress = document.getElementById("evolutionProgress");
  const partnerStatus = partner ? `+${Math.min(partner.temporaryLevel, EVOLUTION_BALANCE.partnerLevel)}/${EVOLUTION_BALANCE.partnerLevel}` : "NEEDED";
  const label = starter?.weapon.evolution
    ? recipe.name.toUpperCase()
    : `EVOLVE +${Math.min(starter?.temporaryLevel ?? 0, EVOLUTION_BALANCE.weaponLevel)}/${EVOLUTION_BALANCE.weaponLevel} • ${WEAPON_DEFINITIONS[recipe.partner].shortName} ${partnerStatus}`;
  if (progress.textContent !== label) progress.textContent = label;
  document.getElementById("runStatusText").textContent = `TIME ${formatRunTime(runMetrics.survivalTime)} • COINS ${save.coins} • XP ${Math.floor(experience / 100)}/${XP_PER_STARTER_LEVEL}`;
}

function loop(now) {
  const dt = Math.min(0.033, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  update(dt);
  draw();
  animationId = requestAnimationFrame(loop);
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * W / rect.width,
    y: (event.clientY - rect.top) * H / rect.height
  };
}

function releasePointer(event) {
  if (event?.cancelable) event.preventDefault();
  pointer.active = false;
}

function keyboardToken(event) {
  if (event.code === "Space") return "Space";
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

function clearInput() {
  keys.clear();
  pointer.active = false;
}

canvas.addEventListener("pointerdown", event => {
  if (!gameState.is(GAME_STATE.PLAYING)) return;
  event.preventDefault();
  canvas.setPointerCapture?.(event.pointerId);
  const point = canvasPoint(event);
  pointer.active = true;
  pointer.x = point.x;
  pointer.y = point.y;
}, { passive: false });

canvas.addEventListener("pointermove", event => {
  if (!gameState.is(GAME_STATE.PLAYING) || !pointer.active) return;
  event.preventDefault();
  const point = canvasPoint(event);
  pointer.x = point.x;
  pointer.y = point.y;
}, { passive: false });

canvas.addEventListener("pointerup", releasePointer, { passive: false });
canvas.addEventListener("pointercancel", releasePointer, { passive: false });
canvas.addEventListener("lostpointercapture", releasePointer);
canvas.addEventListener("contextmenu", event => event.preventDefault());

function togglePause() {
  if (gameState.is(GAME_STATE.PLAYING)) setGameState(GAME_STATE.PAUSED);
  else if (gameState.is(GAME_STATE.PAUSED)) setGameState(GAME_STATE.PLAYING);
}

window.addEventListener("keydown", event => {
  const token = keyboardToken(event);
  keys.add(token);

  if (gameState.is(GAME_STATE.PLAYING)
    && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(token)) {
    event.preventDefault();
  }

  if (!event.repeat && (token === "p" || token === "Escape")) {
    if (token === "Escape" && gameState.is(GAME_STATE.WEAPON_SELECTION)) openMenu();
    else togglePause();
  }
});

window.addEventListener("keyup", event => {
  keys.delete(keyboardToken(event));
});

window.addEventListener("blur", clearInput);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && gameState.is(GAME_STATE.PLAYING)) {
    setGameState(GAME_STATE.PAUSED);
  }
});

document.getElementById("accountButton").addEventListener("click", openAccount);
document.getElementById("accountBackButton").addEventListener("click", openMenu);
document.getElementById("logoutButton").addEventListener("click", () => accountAction("logout", {}, "Signed out."));
document.getElementById("importGuestButton").addEventListener("click", () =>
  accountAction("import", { save: storage.load() }, "Guest save copied. The local copy is still available."));
document.getElementById("exportGuestButton").addEventListener("click", exportGuestSave);
const saveFileInput = document.getElementById("saveFileInput");
document.getElementById("importFileButton").addEventListener("click", () => saveFileInput.click());
saveFileInput.addEventListener("change", importSaveFile);
document.getElementById("retrySyncButton").addEventListener("click", () => syncFinishedRun(accountStatus));
const authFeedback = document.getElementById("authFeedback");
const authButtons = [...accountForm.querySelectorAll("button[type=submit]")];
const authRetry = new Map();
let authPending = false;
let authCountdown;
let displayedCooldown = null;

function updateAuthButtons() {
  for (const button of authButtons) {
    button.disabled = authPending || (authRetry.get(button.value) || 0) > Date.now();
  }
}

function showAuthFeedback(message) {
  displayedCooldown = null;
  authFeedback.textContent = message;
  if (gameState.is(GAME_STATE.ACCOUNT)) authFeedback.scrollIntoView({ block: "nearest" });
}

function authMessage(error, mode) {
  if (error.status === 401) return "Invalid username or password.";
  if (mode === "register" && error.status === 409) return "That username is unavailable. Choose another.";
  if (!error.status || error.status >= 500) return "Could not reach the account service. Try again.";
  return error.message;
}

accountForm.addEventListener("submit", async event => {
  event.preventDefault();
  const mode = event.submitter?.value === "register" ? "register" : "login";
  if (authPending || (authRetry.get(mode) || 0) > Date.now()) return;
  const fields = new FormData(accountForm);
  const username = fields.get("username");
  const password = fields.get("password");
  if (mode === "register" && !/^[a-z0-9_]{3,32}$/i.test(username)) {
    showAuthFeedback("Use 3–32 letters, digits or underscores for the username.");
    return;
  }
  const length = [...password].length;
  if (mode === "register" && (length < 12 || length > 128)) {
    showAuthFeedback("Use a password of 12–128 characters.");
    return;
  }
  if (!username || !password) {
    showAuthFeedback("Enter your username and password.");
    return;
  }
  if (accountBusy) {
    showAuthFeedback("Please wait for the current account request.");
    return;
  }
  authPending = true;
  updateAuthButtons();
  showAuthFeedback(mode === "register" ? "Creating account…" : "Signing in…");
  try {
    const error = await accountAction(mode, { username, password }, "Signed in.", authFeedback);
    if (!error) {
      authFeedback.textContent = "";
    } else if (error.status === 429) {
      if (error.retryAt > Date.now()) {
        authRetry.set(mode, error.retryAt);
        showAuthFeedback("Too many attempts. Try again in " + Math.ceil((error.retryAt - Date.now()) / 1000) + " seconds.");
        displayedCooldown = mode;
        authCountdown ??= setInterval(() => {
          const now = Date.now();
          if (displayedCooldown) {
            const seconds = Math.max(0, Math.ceil((authRetry.get(displayedCooldown) - now) / 1000));
            authFeedback.textContent = seconds
              ? "Too many attempts. Try again in " + seconds + " seconds."
              : "You can try again now.";
            if (!seconds) displayedCooldown = null;
          }
          updateAuthButtons();
          if (![...authRetry.values()].some(deadline => deadline > now)) {
            clearInterval(authCountdown);
            authCountdown = null;
          }
        }, 250);
      } else {
        showAuthFeedback("Too many attempts. Try again later.");
      }
    } else {
      showAuthFeedback(authMessage(error, mode));
    }
  } finally {
    authPending = false;
    updateAuthButtons();
  }
});

document.getElementById("startButton").addEventListener("click", openStartingWeaponSelection);
document.getElementById("confirmStartButton").addEventListener("click", startFromSelection);
document.getElementById("weaponSelectionBackButton").addEventListener("click", openMenu);
document.getElementById("shopButton").addEventListener("click", openShop);
document.getElementById("statsButton").addEventListener("click", () => openEngagement(false));
document.getElementById("hangarEngagementButton").addEventListener("click", () => openEngagement(true));
document.getElementById("engagementBackButton").addEventListener("click", () => {
  if (engagementFromHangar) openShop();
  else openMenu();
  document.getElementById(engagementFromHangar ? "hangarEngagementButton" : "statsButton").focus();
});
document.getElementById("quitButton").addEventListener("click", () => {
  setGameState(GAME_STATE.QUIT);
});
document.getElementById("codexButton").addEventListener("click", openEvolutionCodex);
document.getElementById("codexBackButton").addEventListener("click", () => {
  openShop();
  document.getElementById("codexButton").focus();
});
document.getElementById("shopBackButton").addEventListener("click", openMenu);
document.getElementById("statsBackButton").addEventListener("click", openMenu);
document.getElementById("quitBackButton").addEventListener("click", openMenu);
const pauseButton = document.getElementById("pauseButton");
function pauseFromButton() {
  if (gameState.is(GAME_STATE.PLAYING)) setGameState(GAME_STATE.PAUSED);
}

pauseButton.addEventListener("click", pauseFromButton);
pauseButton.addEventListener("pointerup", event => {
  if (event.pointerType === "touch"
    && document.elementFromPoint(event.clientX, event.clientY) === pauseButton) {
    pauseFromButton();
  }
});
document.getElementById("resumeButton").addEventListener("click", togglePause);
document.getElementById("endRunButton").addEventListener("click", endRun);
document.getElementById("retryButton").addEventListener("click", openStartingWeaponSelection);
document.getElementById("gameOverShopButton").addEventListener("click", openShop);
document.getElementById("mainMenuButton").addEventListener("click", openMenu);
document.getElementById("winMenuButton").addEventListener("click", openMenu);
document.getElementById("winShopButton").addEventListener("click", openShop);
initStars();
void restoreAccount();
updateCoinDisplays();
openMenu();
cancelAnimationFrame(animationId);
animationId = requestAnimationFrame(loop);
