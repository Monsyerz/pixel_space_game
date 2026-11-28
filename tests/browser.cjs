"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.PSA_PLAYWRIGHT || "playwright");

const url = pathToFileURL(path.resolve(__dirname, "../index.html")).href;
const selector = "#startingSupportChoices";
const storageKey = "pixelSpaceAssaultSaveV2";

test("desktop Hangar, combat, results and emulated touch controls", async () => {
  const browser = await chromium.launch({ channel: process.env.PSA_BROWSER || "msedge" });
  const errors = [];
  const watch = page => {
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  };
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    watch(page);
    page.setDefaultTimeout(5000);
    await page.goto(url);
    await page.evaluate(key => localStorage.setItem(key, JSON.stringify({
      saveVersion: 3, coins: 1000, ownedItems: ["support-scout-wing"],
      selectedSupport: "support-scout-wing", highScore: 123
    })), storageKey);
    await page.reload();
    await page.locator("#shopButton").click();
    const card = name => page.locator(".shop-card").filter({ has: page.getByText(name, { exact: true }) });
    for (const [name, price] of [["Crimson", 80], ["Ion", 65], ["Guardian Drone", 135], ["Collector Drone", 75]]) {
      assert.equal(await card(name).locator("canvas").count(), 1);
      await card(name).getByRole("button", { name: "BUY " + price }).click();
      assert.match(await page.locator("#shopFeedback").textContent(), /unlocked/);
      await card(name).getByRole("button", { name: "EQUIP", exact: true }).click();
    }
    for (const [name, price] of [["Hull", 35], ["Damage", 45], ["Attack speed", 45],
      ["Movement speed", 25], ["Starting shield", 70], ["Experience gain", 30], ["Coin rewards", 35]]) {
      await page.getByRole("button", { name: name + ": UPGRADE — " + price + " COINS", exact: true }).click();
    }
    assert.equal(await page.locator("#shopScreen .coinValue").textContent(), "360");
    await page.reload();
    await page.evaluate(() => cancelAnimationFrame(animationId));
    await page.locator("#startButton").click();
    assert.equal(await page.locator(selector + " [aria-pressed=true]").textContent(), "Collector Drone");
    await page.locator(selector).getByRole("button", { name: "Attack Drone" }).click();
    await page.locator("#confirmStartButton").click();
    await page.keyboard.down("ArrowRight");
    assert.equal(await page.evaluate(() => {
      const x = player.x;
      updatePlayer(0.1);
      return player.x > x && player.hp === 6 && player.speed > 330
        && runSkin.id === "skin-crimson" && runTrail.id === "trail-ion";
    }), true);
    await page.keyboard.up("ArrowRight");
    const summary = await page.evaluate(() => {
      enemies = [entities.createEnemy(W, difficultyManager.settings, { hp: 1, elite: true, x: player.x })];
      enemies[0].y = player.y - 75;
      updateSupport(0.9);
      applyDrop("weapon", "plasma");
      applyDrop("weapon", "plasma");
      gainExperience(19);
      return [enemies.length, runStats.elites, runStats.damage, runStats.weapons.join(),
        runWeaponInventory.getWeapons()[0].temporaryLevel, bullets.length];
    });
    assert.deepEqual(summary, [0, 1, 1, "PLASMA", 1, 0]);
    await page.keyboard.press("Escape");
    await page.locator("#pauseScreen").waitFor();
    assert.equal(await page.evaluate(() => {
      const cooldown = runSupport.cooldown;
      update(2);
      return cooldown === runSupport.cooldown;
    }), true);
    await page.locator("#resumeButton").click();
    await page.evaluate(() => {
      spawnBoss();
      damageImmediateTarget(boss, boss.hp);
      damagePlayer(10);
      endRun();
    });
    await page.locator("#gameOverScreen").waitFor();
    assert.match(await page.locator("#runKillsText").textContent(), /KILLS: 2.*ELITES: 1.*BOSSES: 1/);
    assert.match(await page.locator("#runRecordsText").textContent(), /Most elite kills/);

    await page.locator("#retryButton").click();
    await page.locator(selector).getByRole("button", { name: "Guardian Drone" }).click();
    await page.locator("#confirmStartButton").click();
    assert.equal(await page.evaluate(() => {
      updateSupport(12);
      damagePlayer(1);
      return player.hp === 6 && player.shield === 1 && runSupport.protection === 0;
    }), true);
    await page.keyboard.press("p");
    await page.locator("#endRunButton").click();
    await page.locator("#retryButton").click();
    await page.locator(selector).getByRole("button", { name: "Collector Drone" }).click();
    await page.locator("#confirmStartButton").click();
    assert.equal(await page.evaluate(() => {
      const drop = entities.createDrop(player.x + 80, player.y, "coin");
      drops.push(drop);
      updateDrops(0.25);
      updateDrops(0);
      const saved = storage.load();
      return drops.length === 0 && runCoins === 5 && saved.runRecords.elites === 1 && saved.runRecords.bosses === 1;
    }), true);
    const perf = await page.evaluate(() => {
      const started = performance.now();
      for (let frame = 0; frame < 600; frame++) {
        if (!gameState.is(GAME_STATE.PLAYING)) break;
        update(1 / 60);
        draw();
      }
      return { milliseconds: Math.round(performance.now() - started), enemyBullets: enemyBullets.length };
    });
    assert.ok(perf.enemyBullets <= 80);
    console.log("Collector synthetic combat smoke:", perf);

    const mobile = await browser.newContext({ viewport: { width: 430, height: 900 }, isMobile: true, hasTouch: true });
    const touch = await mobile.newPage();
    watch(touch);
    touch.setDefaultTimeout(5000);
    await touch.goto(url);
    await touch.evaluate(() => cancelAnimationFrame(animationId));
    await touch.locator("#startButton").tap();
    await touch.locator("#confirmStartButton").tap();
    const box = await touch.locator("#game").boundingBox();
    const cdp = await mobile.newCDPSession(touch);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + box.width * 0.7, y: box.y + box.height * 0.7 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: box.x + box.width * 0.2, y: box.y + box.height * 0.6 }] });
    assert.equal(await touch.evaluate(() => {
      const x = player.x;
      updatePlayer(0.05);
      return pointer.active && player.x < x && bullets.length > 0;
    }), true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await touch.locator("#pauseButton").tap();
    await touch.locator("#resumeButton").tap();
    assert.equal(await touch.evaluate(() => gameState.is(GAME_STATE.PLAYING) && !pointer.active), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
