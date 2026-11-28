"use strict";

const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { test } = require("node:test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.PSA_PLAYWRIGHT || "playwright");

const baseUrl = process.env.PSA_TEST_BASE_URL;
const saveKey = "pixelSpaceAssaultSaveV2";
const password = "integration-test-passphrase";

async function authenticate(page, username, mode) {
  await page.locator("#accountForm [name=username]").fill(username);
  await page.locator("#accountForm [name=password]").fill(password);
  await page.locator(`#accountForm button[value=${mode}]`).click();
  await page.locator("#logoutButton").waitFor();
}

test("account UI migrates guest progress, purchases online, syncs a retryable run and restores the guest", {
  skip: !baseUrl && "Set PSA_TEST_BASE_URL to the running test application."
}, async () => {
  const browser = await chromium.launch({ channel: process.env.PSA_BROWSER || "msedge" });
  try {
    const page = await browser.newPage();
    const username = "browser_" + randomBytes(5).toString("hex");
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error" && !message.text().includes("ERR_FAILED")) errors.push(message.text());
    });
    await page.goto(baseUrl);
    const legacy = JSON.stringify({
      coins: 180, selectedWeapon: "weapon-twin-laser", discoveredEvolutions: ["laser"],
      pilotUpgrades: { health: 1 }, ownedItems: ["support-scout-wing"], selectedSupport: "support-scout-wing"
    });
    await page.evaluate(({ saveKey, legacy }) => localStorage.setItem(saveKey, legacy), { saveKey, legacy });
    await page.reload();
    await page.locator("#accountButton").click();
    await authenticate(page, username, "register");
    const api = await page.request.get(new URL("/api/profile", baseUrl).href);
    assert.equal((await api.json()).progress.coins, 0);
    await page.locator("#importGuestButton").click();
    await page.locator("#accountStatus").getByText("Guest save copied.", { exact: false }).waitFor();
    assert.equal(await page.evaluate(() => save.selectedWeapon), "shotgun");
    assert.deepEqual(await page.evaluate(() => save.discoveredEvolutions), ["laser"]);
    await page.locator("#accountBackButton").click();

    await page.locator("#shopButton").click();
    const cosmetic = page.locator(".shop-card").filter({ hasText: "Crimson" });
    await cosmetic.getByRole("button", { name: "BUY 80" }).click();
    await page.locator("#shopFeedback").getByText(/Rewards unlocked.*Collector/).waitFor();
    await cosmetic.getByRole("button", { name: "EQUIP", exact: true }).click();
    await cosmetic.getByRole("button", { name: "EQUIPPED", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => save.coins), 115);
    await page.locator("#shopBackButton").click();

    await page.locator("#startButton").click();
    await page.locator("#confirmStartButton").click();
    await page.locator("#hud").waitFor();
    await page.waitForFunction(() => runMetrics.survivalTime >= 1.1);
    await page.evaluate(() => cancelAnimationFrame(animationId));
    assert.equal(await page.evaluate(() => player.maxHp), 6);
    assert.equal(await page.evaluate(() => runSupport.item.id), "support-scout-wing");

    const pattern = "**/api/runs/*/finish";
    await page.route(pattern, route => route.abort("failed"), { times: 1 });
    await page.evaluate(() => {
      enemies = [];
      bullets = [];
      spawnEnemy({ x: player.x, type: "basic", hp: 1 });
      enemies[0].y = player.y - 100;
    });
    await page.keyboard.down("Space");
    const kills = await page.evaluate(() => {
      for (let frame = 0; frame < 24; frame++) {
        updatePlayer(1 / 60);
        updatePlayerBullets(1 / 60);
        resolvePlayerBulletHits();
      }
      return runStats.kills;
    });
    await page.keyboard.up("Space");
    assert.equal(kills, 1);
    await page.evaluate(() => {
      drops = [entities.createDrop(player.x, player.y, "coin")];
      updateDrops(0);
    });
    await page.keyboard.press("p");
    await page.locator("#endRunButton").click();
    await page.locator("#runSyncStatus").getByText("Retry from Account.", { exact: false }).waitFor();
    assert.equal(await page.evaluate(() => save.coins), 115);
    await page.locator("#mainMenuButton").click();
    await page.locator("#accountButton").click();
    await page.locator("#retrySyncButton").click();
    await page.locator("#accountStatus").getByText("Run saved to your account.").waitFor();
    assert.equal(await page.evaluate(() => save.coins), 121);
    await page.reload();
    await page.getByRole("button", { name: "Account: " + username }).click();
    assert.equal(await page.evaluate(() => save.coins), 121);

    await page.locator("#logoutButton").click();
    await page.locator("#accountForm").waitFor();
    assert.equal(await page.evaluate(() => save.coins), 180);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), saveKey), legacy);
    await authenticate(page, username, "login");
    assert.equal(await page.evaluate(() => save.coins), 121);
    await page.locator("#importGuestButton").waitFor({ state: "hidden" });
    await page.locator("#accountBackButton").click();
    await page.locator("#statsButton").click();
    const records = page.locator("#engagementScreen");
    await records.getByRole("heading", { name: username }).waitFor();
    await records.getByRole("heading", { name: /Shotgun ·/ }).waitFor();
    await records.getByRole("button", { name: "ACHIEVEMENTS" }).click();
    assert.equal(await records.locator(".engagement-grid article").count(), 28);
    await records.getByRole("button", { name: "CHALLENGES" }).click();
    assert.equal(await records.locator(".engagement-grid article").count(), 8);
    assert.equal(await records.getByText(/RESET IN/).count(), 2);
    await records.getByRole("button", { name: "LEADERBOARDS" }).click();
    await records.getByText(/YOUR RESULT.*UNRANKED/).waitFor();
    await records.getByLabel("Ranking").selectOption("kills");
    await records.getByLabel("Period").selectOption("all-time");
    await records.getByRole("checkbox", { name: "Show my username on leaderboards" }).check();
    await records.locator(".leaderboard-you").getByText(username + " (you)").waitFor();
    await records.getByRole("checkbox", { name: "Show my username on leaderboards" }).uncheck();
    await records.getByText(/YOUR RESULT.*UNRANKED/).waitFor();
    await records.getByRole("button", { name: "BACK" }).click();
    await page.locator("#shopButton").click();
    await page.getByRole("button", { name: /Movement speed: UPGRADE/ }).click();
    await page.getByText("Hangar updated.").waitFor();
    await page.getByRole("button", { name: /Experience gain: UPGRADE/ }).click();
    await page.locator("#shopFeedback").getByText(/Rewards unlocked.*Hangar Engineer/).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("a standalone guest can export and a different origin can import the file", {
  skip: !baseUrl && "Set PSA_TEST_BASE_URL to the running test application."
}, async () => {
  const browser = await chromium.launch({ channel: process.env.PSA_BROWSER || "msedge" });
  try {
    const standalone = await browser.newPage();
    await standalone.goto(pathToFileURL(path.resolve(__dirname, "../index.html")).href);
    await standalone.evaluate(key => localStorage.setItem(key, JSON.stringify({ coins: 77, highScore: 2200 })), saveKey);
    await standalone.locator("#accountButton").click();
    const exported = standalone.waitForEvent("download");
    await standalone.locator("#exportGuestButton").click();
    const bytes = await readFile(await (await exported).path());

    const online = await browser.newPage({ viewport: { width: 430, height: 900 }, isMobile: true, hasTouch: true });
    await online.goto(baseUrl);
    await online.locator("#accountButton").tap();
    await authenticate(online, "import_" + randomBytes(5).toString("hex"), "register");
    await online.locator("#saveFileInput").setInputFiles({
      name: "pixel-space-assault-save.json", mimeType: "application/json", buffer: bytes
    });
    await online.locator("#accountStatus").getByText("Save imported into your account.").waitFor();
    assert.equal(await online.evaluate(() => save.coins), 77);
    assert.equal(await online.evaluate(() => save.highScore), 2200);
    assert.equal(await online.evaluate(key => localStorage.getItem(key), saveKey), null);
    await online.locator("#accountBackButton").tap();
    await online.locator("#shopButton").tap();
    await online.locator("#hangarEngagementButton").tap();
    const records = online.locator("#engagementScreen");
    await records.getByRole("heading", { name: "Recent flights" }).waitFor();
    await records.getByRole("button", { name: "CHALLENGES" }).tap();
    assert.equal(await records.locator(".engagement-grid article").count(), 8);
    assert.equal(await records.locator(".engagement-panel").evaluate(panel => panel.scrollWidth <= panel.clientWidth + 1), true);
    await records.getByRole("button", { name: "BACK" }).tap();
    await online.locator("#shopScreen").waitFor();
  } finally {
    await browser.close();
  }
});
