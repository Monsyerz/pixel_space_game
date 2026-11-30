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
    await touch.locator("#shopButton").tap();
    await touch.locator("#codexButton").tap();
    assert.equal(await touch.locator("#codexGrid .evolution-card").count(), 6);
    assert.equal(await touch.locator("#codexGrid .evolution-state").filter({ hasText: "UNDISCOVERED" }).count(), 6);
    await touch.locator("#codexBackButton").tap();
    await touch.locator("#shopBackButton").tap();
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

test("weapon evolution impacts, discovery, and extended starter simulations", async () => {
  const browser = await chromium.launch({ channel: process.env.PSA_BROWSER || "msedge" });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.addInitScript(() => {
      let seed = 1337;
      window.setSimulationSeed = value => { seed = value; };
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto(url);
    await page.evaluate(() => cancelAnimationFrame(animationId));
    await page.locator("#startButton").click();
    await page.locator("#confirmStartButton").click();
    const checks = await page.evaluate(() => {
      const check = (condition, name) => {
        if (!condition) throw new Error(name);
      };
      const near = (left, right) => Math.abs(left - right) < 1e-8;
      const random = Math.random;
      function evolve(id) {
        save.selectedWeapon = id;
        startRun();
        const recipe = WEAPON_EVOLUTIONS[id];
        gainExperience(XP_PER_STARTER_LEVEL * (EVOLUTION_BALANCE.weaponLevel - 1));
        applyDrop("weapon", recipe.partner);
        const entry = runWeaponInventory.getWeapons()[0];
        check(!entry.weapon.evolution, "Premature evolution");
        gainExperience(XP_PER_STARTER_LEVEL);
        check(entry.weapon.evolution === recipe, "Starter XP and partner evolve " + id);
        check(runWeaponInventory.getWeapons()[1].temporaryLevel === 1, "Partner trained once");
        return entry.weapon;
      }
      function enemy(x, y, hp = 100) {
        spawnEnemy({ x, hp });
        const target = enemies.at(-1);
        target.y = y;
        target.speed = 0;
        return target;
      }
      function collide(weapon, target) {
        const bullet = entities.createPlayerProjectile(player, weapon);
        Object.assign(bullet, { x: target.x, y: target.y });
        bullets.push(bullet);
        resolvePlayerBulletHits();
        return bullet;
      }

      const laser = evolve("laser");
      player.y = 300;
      const laserTarget = enemy(player.x, player.y - 18);
      fireProjectileWeapon(laser);
      check(bullets.length === 2 && bullets[0].x < player.x && bullets[1].x > player.x, "Twin offset");
      resolvePlayerBulletHits();
      check(near(laserTarget.hp, 100 - 2 * laser.damage), "Both pulse bolts collide");

      const shotgun = evolve("shotgun");
      fireProjectileWeapon(shotgun);
      check(bullets.length === 5 && bullets.every(shot => shot.remainingHits === 2), "Nova piercing fan");

      const lightning = evolve("lightning");
      const primary = enemy(player.x, player.y - 120);
      const second = enemy(player.x + 40, player.y - 140);
      const third = enemy(player.x + 90, player.y - 160);
      fireLightningWeapon(lightning);
      check(near(primary.hp, 100 - lightning.damage * 1.5)
        && near(second.hp, 100 - lightning.damage) && near(third.hp, second.hp), "Feedback and extra chains");

      const rocket = evolve("rocket");
      const blastTarget = enemy(400, 200);
      const shrapnelTarget = enemy(400, 120);
      collide(rocket, blastTarget);
      check(bullets.length === 3 && bullets.every(shot => !shot.evolution), "Three nonrecursive fragments");
      check(near(blastTarget.hp, 100 - rocket.damage), "Rocket blast");
      for (let i = 0; i < 11; i++) {
        updatePlayerBullets(1 / 60);
        resolvePlayerBulletHits();
      }
      check(near(shrapnelTarget.hp, 100 - rocket.damage * 0.4), "Fresh target hit by shrapnel");
      const largeTarget = enemy(400, 200);
      largeTarget.w = 150;
      largeTarget.h = 50;
      const edgeRocket = entities.createPlayerProjectile(player, rocket);
      Object.assign(edgeRocket, { x: 475, y: 220 });
      bullets = [edgeRocket];
      resolvePlayerBulletHits();
      check(near(largeTarget.hp, 100 - rocket.damage) && bullets.every(fragment => fragment.hitTargets.includes(largeTarget)),
        "Edge contacts deal rocket damage once and cannot be hit by their own shrapnel");

      const rail = evolve("railgun");
      const first = enemy(400, 200);
      const followup = enemy(400, 200);
      const thirdRail = enemy(400, 200);
      const fourthRail = enemy(400, 200);
      const bullet = collide(rail, first);
      check(near(first.hp, 100 - rail.damage) && near(followup.hp, 100 - rail.damage * 1.15)
        && near(thirdRail.hp, 100 - rail.damage * 1.30) && near(fourthRail.hp, 100 - rail.damage * 1.45), "Rail charge");
      resolvePlayerBulletHits();
      check(bullet.hitTargets.length === 4 && near(fourthRail.hp, 100 - rail.damage * 1.45), "No repeated rail hits");

      const plasma = evolve("plasma");
      spawnBoss();
      const target = boss;
      collide(plasma, target);
      check(near(target.hp, target.maxHp - plasma.damage) && plasmaPulses.length === 1, "Plasma registers one field");
      togglePause();
      update(1);
      check(plasmaPulses.length === 1 && near(target.hp, target.maxHp - plasma.damage), "Pause freezes delayed hit");
      togglePause();
      updatePlasmaPulses(0.3);
      updatePlasmaPulses(0.3);
      check(near(target.hp, target.maxHp - plasma.damage * 1.55) && !plasmaPulses.length, "One plasma aftershock");
      damageImmediateTarget(target, target.hp - target.maxHp / 2);
      updateBoss(0.01);
      check(target.phase === 2 && enemyBullets.length === 0, "Overdrive telegraph");
      updateBoss(1.25);
      check(enemyBullets.length === 3, "Overdrive volley");
      damageImmediateTarget(target, target.hp);
      const elite = enemy(player.x, 120);
      elite.elite = true;
      elite.shootTimer = 0;
      updateEliteAttack(elite, 0.01);
      const lockedX = elite.lockedTarget.x;
      player.x += 100;
      updateEliteAttack(elite, 0.55);
      check(player.x !== lockedX && enemyBullets.length === 6, "Elite lock-on volley");
      damagePlayer(100);
      check(gameState.is(GAME_STATE.GAME_OVER) && !runWeaponInventory.getWeapons().length, "Death resets evolution");
      startRun();
      check(!runWeaponInventory.getWeapons()[0].weapon.evolution, "Starter reset");
      check(storage.load().discoveredEvolutions.length === 6, "Discovery persisted");

      runMetrics.distance = ENDLESS_BALANCE.firstBossDistance;
      encounterContext.onComplete();
      check(boss && boss.phase === 1, "Boss starts at a completed encounter after the distance threshold");
      const scheduledBoss = boss;
      encounterContext.onComplete();
      check(boss === scheduledBoss, "Only one boss at a time");
      startRun();

      Math.random = () => 0.99;
      const milestone = EVOLUTION_BALANCE.partnerDropEveryKills;
      for (let i = 0; i < milestone; i++) damageImmediateTarget(enemy(400, 200, 1), 1);
      check(drops.some(drop => drop.weaponId === WEAPON_EVOLUTIONS[runStarter].partner), "Guaranteed compatible drop");

      const balance = [];
      for (const recipe of Object.values(WEAPON_EVOLUTIONS)) {
        const profile = { id: recipe.id, boss: {}, crowd: {} };
        for (const evolved of [false, true]) {
          for (const scenario of ["boss", "crowd"]) {
            startRun();
            const weapon = PSA.createWeaponRuntime(recipe.id, save.weaponUpgrades, EVOLUTION_BALANCE.weaponLevel, {}, evolved);
            player.x = 400;
            player.y = 325;
            if (scenario === "boss") spawnBoss();
            else for (const [index, x] of [368, 400, 432, 390, 410].entries()) enemy(x, 130 + index * 20, 12);

            let cooldown = 0;
            for (let frame = 0; frame < 360; frame++) {
              cooldown -= 1 / 60;
              if (cooldown <= 0) {
                const fired = weapon.kind === "lightning" ? fireLightningWeapon(weapon) : fireProjectileWeapon(weapon);
                if (fired) cooldown += weapon.fireCooldown;
                else cooldown = 0;
              }
              updatePlayerBullets(1 / 60);
              resolvePlayerBulletHits();
              updatePlasmaPulses(1 / 60);
              if (boss) {
                updateBoss(1 / 60);
                const lead = weapon.kind === "projectile" ? (player.y - 18 - boss.y) / weapon.projectileSpeed : 0;
                player.x = Math.max(90, Math.min(710, boss.x + boss.dir * boss.speed * lead));
              }
            }
            profile[scenario][evolved ? "evolved" : "base"] = Number(runStats.damage.toFixed(1));
          }
        }
        check(profile.boss.evolved >= profile.boss.base, "Evolution maintains boss damage at test range");
        check(profile.crowd.evolved >= profile.crowd.base, "Evolution maintains crowd damage at test range");
        balance.push(profile);
      }
      const simulations = [];
      Math.random = random;
      for (const [index, id] of Object.keys(WEAPON_DEFINITIONS).entries()) {
        window.setSimulationSeed(1337);
        initStars();
        save.selectedWeapon = id;
        save.selectedSupport = [null, "support-scout-wing", "support-guardian", "support-collector"][index % 4];
        startRun();
        player.invincible = 181;
        let secondAt = null;
        let evolvedAt = null;
        const peak = { bullets: 0, particles: 0, hostile: 0, patches: 0 };
        const started = performance.now();
        for (let frame = 0; frame < 10800; frame++) {
          const pickup = drops.find(drop => drop.type === "weapon");
          const enemy = validTargets().find(target => !target.dead && target.y > 0);
          pointer.active = true;
          pointer.x = pickup?.x ?? enemy?.x ?? 400;
          pointer.y = pickup ? pickup.y + 20 : (enemy?.y ?? 300) + (id === "shotgun" ? 225 : 330);
          update(1 / 60);
          if (frame % 12 === 0) draw();
          if (runWeaponInventory.getWeapons().length >= 2) secondAt ??= Math.round(frame / 60);
          if (runWeaponInventory.getWeapons()[0].weapon.evolution) evolvedAt ??= Math.round(frame / 60);
          peak.bullets = Math.max(peak.bullets, bullets.length);
          peak.particles = Math.max(peak.particles, particles.length);
          peak.hostile = Math.max(peak.hostile, enemyBullets.length);
          peak.patches = Math.max(peak.patches, plasmaPulses.length, lightningEffects.length, blastEffects.length);
        }
        check(peak.bullets <= EVOLUTION_BALANCE.maximumPlayerBullets
          && peak.particles <= EVOLUTION_BALANCE.maximumParticles
          && peak.hostile <= difficultyManager.settings.maximumEnemyBullets
          && peak.patches <= EVOLUTION_BALANCE.maximumEffects, "Performance caps");
        simulations.push({ id, secondAt, evolvedAt, kills: runStats.kills, bosses: runStats.bosses,
          damage: Math.round(runStats.damage), peak, milliseconds: Math.round(performance.now() - started) });
      }
      check(simulations.every(run => run.bosses >= 1 && run.evolvedAt !== null && run.secondAt !== null),
        "Starter pacing regression: " + JSON.stringify(simulations));
      startRun();
      for (const recipe of Object.values(WEAPON_EVOLUTIONS)) {
        for (let level = 0; level < 22; level++) applyDrop("weapon", recipe.id);
      }
      check(runWeaponInventory.getWeapons().every(entry => entry.weapon.evolution), "All evolutions active");
      const limits = EVOLUTION_BALANCE;
      const weapon = runWeaponInventory.getWeapons().find(entry => entry.weapon.id === "shotgun").weapon;
      for (let volley = 0; volley < limits.maximumPlayerBullets; volley++) fireProjectileWeapon(weapon);
      check(bullets.length <= limits.maximumPlayerBullets
        && bullets.length > limits.maximumPlayerBullets - weapon.pellets, "Volley cap enforced at saturation");
      explode(400, 200, limits.maximumParticles + 1);
      check(particles.length === limits.maximumParticles, "Particle cap enforced at saturation");
      for (let i = 0; i <= limits.maximumEffects; i++) addBlastEffect(400, 200, 10, "#ffffff");
      check(blastEffects.length === limits.maximumEffects, "Effect cap enforced at saturation");
      draw();
      return { simulations, balance };
    });
    assert.equal(checks.simulations.length, 6);
    console.log("180-second synthetic starter runs (scripted steering and invulnerability):", JSON.stringify(checks.simulations));
    console.log("Six-second single-weapon damage at +3, base and evolved:", JSON.stringify(checks.balance));
    await page.reload();
    assert.equal(await page.evaluate(() => save.discoveredEvolutions.length), 6);
    await page.locator("#shopButton").click();
    await page.locator("#codexButton").click();
    const cards = page.locator("#codexGrid .evolution-card");
    assert.equal(await cards.count(), 6);
    assert.equal(await page.locator("#codexGrid .evolution-state.discovered").count(), 6);
    assert.match(await cards.filter({ hasText: "Twin Pulse" }).textContent(), /Laser \+3 and Lightning Strike \+1/);
    await page.locator("#codexBackButton").click();
    await page.locator("#shopScreen").waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("account feedback, duplicate protection, and responsive account and loadout layouts", async () => {
  const fs = require("node:fs");
  const root = path.resolve(__dirname, "..");
  const browser = await chromium.launch({ channel: process.env.PSA_BROWSER || "msedge" });
  try {
    for (const [width, height] of [[320, 568], [375, 667], [390, 844], [464, 812], [768, 1024], [1920, 1080]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 800 });
      let posts = 0;
      let respond;
      const pending = new Promise(resolve => { respond = resolve; });
      await page.route("http://phase6.test/**", async route => {
        const resource = new URL(route.request().url()).pathname;
        if (resource === "/api/session") return route.fulfill({ json: { profile: null } });
        if (resource === "/api/register") {
          posts++;
          await pending;
          return route.fulfill({ status: 429, headers: { "Retry-After": "2" }, json: { error: "Rate limited" } });
        }
        if (resource === "/api/login") {
          const attempt = route.request().postDataJSON().username;
          if (attempt === "network_error") return route.abort();
          return route.fulfill({ status: 401, json: { error: "Generic login failure" } });
        }
        if (resource === "/") {
          const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
          return route.fulfill({ contentType: "text/html", body: html.replace('content="disabled"', 'content="enabled"') });
        }
        return route.fulfill({ path: path.join(root, resource) });
      });
      await page.goto("http://phase6.test/");
      await page.locator("#accountButton").click();
      assert.equal(await page.evaluate(() => document.activeElement.id), "accountTitle");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.name), "username");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.name), "password");
      const username = page.locator("#accountForm [name=username]");
      const password = page.locator("#accountForm [name=password]");
      const register = page.locator("#accountForm [value=register]");
      const signIn = page.locator("#accountForm [value=login]");
      const feedback = page.locator("#authFeedback");
      await username.fill("test_pilot");
      await password.fill("short");
      await register.click();
      await feedback.getByText("Use a password of 12–128 characters.").waitFor();
      assert.equal(posts, 0);
      assert.equal(await feedback.evaluate(node => {
        const panel = node.closest(".account-panel");
        const bounds = panel.getBoundingClientRect();
        const rect = node.getBoundingClientRect();
        return rect.top >= bounds.top && rect.bottom <= bounds.bottom && panel.scrollWidth <= panel.clientWidth;
      }), true);
      await password.fill("test-only-password");
      await register.click();
      await page.waitForFunction(() => document.querySelector("[value=register]").disabled);
      assert.equal(await signIn.isDisabled(), true);
      await page.locator("#accountForm").evaluate(form => form.requestSubmit(form.querySelector("[value=register]")));
      respond();
      await feedback.getByText(/Try again in [12] seconds/).waitFor();
      assert.equal(posts, 1);
      assert.equal(await signIn.isEnabled(), true);
      await feedback.getByText("You can try again now.").waitFor();
      assert.equal(await register.isEnabled(), true);
      await signIn.click();
      await feedback.getByText("Invalid username or password.").waitFor();
      await username.fill("network_error");
      await signIn.click();
      await feedback.getByText(/Could not reach the account service/).waitFor();

      await page.locator("#accountBackButton").click();
      await page.locator("#accountButton").click();
      assert.equal(await page.locator(".account-panel").evaluate(panel => panel.scrollTop), 0);
      await page.locator("#accountBackButton").click();
      await page.locator("#startButton").click();
      const layout = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const start = rect("#confirmStartButton"), back = rect("#weaponSelectionBackButton");
        const drones = rect("#startingSupportChoices"), actions = rect(".loadout-actions");
        return { equal: Math.abs(start.width - back.width) <= 1,
          aligned: Math.abs(drones.left - actions.left) <= 1 && Math.abs(drones.right - actions.right) <= 1,
          stacked: back.top > start.top };
      });
      assert.deepEqual(layout, { equal: true, aligned: true, stacked: width <= 360 });
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
