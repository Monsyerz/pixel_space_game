(function initializeEngagement(global) {
  "use strict";

  const PSA = global.PSA;
  const { accountApi, formatRunTime } = PSA;
  const number = value => Number(value).toLocaleString("en-US");
  const units = (metric, score) => metric === "survival"
    ? formatRunTime(score)
    : metric === "distance" ? number(score) + " km" : number(score);

  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function action(label, callback) {
    const button = element("button", label, "secondary");
    button.type = "button";
    button.addEventListener("click", callback);
    return button;
  }

  function progressCard(item) {
    const card = element("article", undefined, "engagement-card");
    card.classList.toggle("earned", item.unlockedAt !== null);
    const label = item.unlockedAt !== null ? "REWARDED" : number(item.reward) + " COINS";
    const meter = element("progress");
    meter.max = item.goal;
    meter.value = Math.min(item.progress, item.goal);
    meter.setAttribute("aria-label", item.title + " progress");
    card.append(
      element("h4", item.title),
      element("p", item.description || (item.starter ? "Complete qualified runs with this starter." : undefined), "engagement-detail"),
      meter,
      element("p", number(Math.min(item.progress, item.goal)) + " / " + number(item.goal) + " · " + label, "engagement-detail")
    );
    if (!card.children[1].textContent) card.children[1].remove();
    return card;
  }

  function grid(cards) {
    const container = element("div", undefined, "engagement-grid");
    container.append(...cards);
    return container;
  }

  function renderProfile(body, profile) {
    const identity = element("section", undefined, "engagement-identity");
    const xp = element("progress");
    xp.value = profile.xp % profile.xpPerLevel;
    xp.max = profile.xpPerLevel;
    xp.setAttribute("aria-label", "Account level progress");
    identity.append(element("h3", profile.username), element("p", "PILOT LEVEL " + profile.level),
      xp, element("p", number(profile.xp) + " lifetime XP · " + number(xp.value) + " / " + xp.max + " to next level", "engagement-detail"));
    const stats = element("dl", undefined, "engagement-metrics");
    for (const [label, value] of [
      ["Playtime", formatRunTime(profile.playtime)], ["Runs", number(profile.runs)],
      ["Enemies", number(profile.kills)], ["Bosses", number(profile.bosses)],
      ["Favorite starter", profile.favoriteWeapon ?? "—"], ["Achievements", profile.completion + "%"]
    ]) {
      const tile = element("div");
      tile.append(element("dt", label), element("dd", value));
      stats.append(tile);
    }
    const records = element("section", undefined, "engagement-card");
    records.append(element("h3", "Personal records"), element("p", "High score " + number(profile.records.highScore)
      + " · Longest " + formatRunTime(profile.records.survival) + " · Most kills " + number(profile.records.kills)),
    element("p", "Distance " + units("distance", profile.records.distance)
      + " · Bosses " + number(profile.records.bosses) + " · Elites " + number(profile.records.elites), "engagement-detail"),
    element("p", "Damage " + number(profile.records.damage) + " · Weapons " + number(profile.records.weapons)
      + " · Coins " + number(profile.records.coins), "engagement-detail"));
    const history = element("section", undefined, "engagement-history");
    history.append(element("h3", "Recent flights"));
    if (!profile.recentRuns.length) history.append(element("p", "Complete an account run to start your flight log."));
    for (const run of profile.recentRuns) {
      const row = element("article", undefined, "engagement-card");
      row.append(
        element("h4", (run.starter || "Unknown starter") + " · " + new Date(run.finished * 1000).toISOString().slice(0, 10)),
        element("p", units("distance", run.distance) + " · " + formatRunTime(run.survival) + " · " + run.kills + " kills · " + run.bosses + " bosses"),
        element("p", number(run.score) + " score · +" + number(run.xp) + " XP", "engagement-detail")
      );
      history.append(row);
    }
    body.append(identity, stats, records, history);
  }

  function filter(label, options) {
    const wrap = element("label", label);
    const select = element("select");
    for (const [value, title] of options) {
      const option = element("option", title);
      option.value = value;
      select.append(option);
    }
    wrap.append(select);
    return { wrap, select };
  }

  PSA.createEngagementScreen = function createEngagementScreen() {
    const body = document.getElementById("engagementBody");
    const status = document.getElementById("engagementStatus");
    const nav = document.getElementById("engagementNav");
    let data;
    let tab;
    let timer;
    let epoch = 0;
    let boardEpoch = 0;
    let clockOffset = 0;
    let refreshing = false;
    let active = false;
    let boardPeriod = "weekly";
    let boardMetric = "distance";
    let boardPage = 1;

    const tabs = [["profile", "PROFILE"], ["achievements", "ACHIEVEMENTS"],
      ["challenges", "CHALLENGES"], ["leaderboards", "LEADERBOARDS"]];
    const buttons = new Map(tabs.map(([id, name]) => [id, action(name, () => {
      tab = id;
      render();
    })]));
    nav.replaceChildren(...buttons.values());

    function clear() {
      active = false;
      epoch++;
      boardEpoch++;
      refreshing = false;
      clearInterval(timer);
    }

    function open() {
      clear();
      active = true;
      data = null;
      tab = "profile";
      boardPage = 1;
      render();
      timer = setInterval(updateCountdown, 1000);
      void load();
    }

    async function load() {
      const token = ++epoch;
      refreshing = true;
      status.textContent = "Loading flight records…";
      try {
        const result = await accountApi.request("engagement");
        if (token !== epoch) return;
        data = result;
        clockOffset = data.serverTime * 1000 - Date.now();
        render();
      } catch (error) {
        if (token !== epoch) return;
        status.textContent = error.message;
        body.replaceChildren(action("RETRY", load));
      } finally {
        if (token === epoch) refreshing = false;
      }
    }

    function updateCountdown() {
      if (!data || tab !== "challenges") return;
      const now = Math.floor((Date.now() + clockOffset) / 1000);
      for (const label of body.querySelectorAll("[data-reset]")) {
        const seconds = Math.max(0, Number(label.dataset.reset) - now);
        label.textContent = "RESET IN " + formatRunTime(seconds) + " · " + label.dataset.schedule;
        if (!seconds && !refreshing) void load();
      }
    }

    function renderChallenges() {
      body.append(element("p", "Rewards are automatic when an account run is saved. A qualifying run lasts 15 seconds or includes a kill.", "engagement-detail"));
      for (const [key, schedule] of [["daily", "00:00 UTC"], ["weekly", "MON 00:00 UTC"]]) {
        const cards = data.challenges[key];
        const label = element("p", "", "engagement-detail");
        label.dataset.reset = String(cards[0].resetsAt);
        label.dataset.schedule = schedule;
        body.append(element("h3", key.toUpperCase()), label, grid(cards.map(progressCard)));
      }
      updateCountdown();
    }

    function renderAchievements() {
      for (const category of new Set(data.achievements.map(item => item.category))) {
        const cards = data.achievements.filter(item => item.category === category);
        body.append(element("h3", category), grid(cards.map(progressCard)));
      }
    }

    function renderLeaderboard() {
      const visibility = element("label", "Show my username on leaderboards");
      const toggle = element("input");
      toggle.type = "checkbox";
      toggle.checked = data.profile.leaderboardOptIn;
      visibility.prepend(toggle);
      visibility.className = "engagement-visibility";
      const period = filter("Period", [["weekly", "This week · UTC"], ["all-time", "All time"]]);
      const metric = filter("Ranking", [["distance", "Maximum distance"], ["survival", "Longest survival"],
        ["bosses", "Total bosses"], ["kills", "Most kills in one run"]]);
      period.select.value = boardPeriod;
      metric.select.value = boardMetric;
      const controls = element("div", undefined, "engagement-filters");
      controls.append(period.wrap, metric.wrap);
      const results = element("div", undefined, "leaderboard-results");
      results.setAttribute("aria-live", "polite");
      body.append(
        element("p", "Rankings use plausibility-checked client reports. Imported guest records are excluded.", "engagement-detail"),
        visibility, controls, results
      );

      async function refresh(page) {
        const token = ++boardEpoch;
        boardPage = page;
        results.replaceChildren(element("p", "Loading rankings…"));
        try {
          const query = new URLSearchParams({ period: boardPeriod, metric: boardMetric, page: String(page) });
          const result = await accountApi.request("leaderboards?" + query);
          if (token !== boardEpoch) return;
          const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
          if (page > pages) {
            void refresh(pages);
            return;
          }
          const personal = result.personal;
          results.replaceChildren(element("p", "YOUR RESULT · " + units(boardMetric, personal.score)
            + " · " + (personal.rank === null ? "UNRANKED" : "RANK " + personal.rank), "engagement-personal"));
          if (!result.entries.length) results.append(element("p", "No ranked flights for this selection."));
          const list = element("ol", undefined, "leaderboard-list");
          for (const entry of result.entries) {
            const row = element("li");
            row.classList.toggle("leaderboard-you", entry.isYou);
            row.append(element("span", "#" + entry.rank), element("strong", entry.username + (entry.isYou ? " (you)" : "")),
              element("span", units(boardMetric, entry.score)));
            list.append(row);
          }
          results.append(list);
          const pager = element("div", undefined, "engagement-pager");
          const previous = action("PREVIOUS", () => refresh(boardPage - 1));
          const next = action("NEXT", () => refresh(boardPage + 1));
          previous.disabled = boardPage <= 1;
          next.disabled = boardPage >= pages;
          pager.append(previous, element("span", boardPage + " / " + pages), next);
          results.append(pager);
        } catch (error) {
          if (token === boardEpoch) results.replaceChildren(element("p", error.message), action("RETRY", () => refresh(page)));
        }
      }

      toggle.addEventListener("change", async () => {
        const requestEpoch = epoch;
        toggle.disabled = true;
        try {
          const { visible } = await accountApi.request("engagement/privacy", { visible: toggle.checked });
          if (epoch !== requestEpoch) return;
          data.profile.leaderboardOptIn = visible;
          if (tab === "leaderboards") {
            toggle.checked = visible;
            status.textContent = visible ? "Leaderboard visibility enabled." : "Leaderboard visibility disabled.";
            void refresh(1);
          }
        } catch (error) {
          if (epoch === requestEpoch && tab === "leaderboards") {
            toggle.checked = data.profile.leaderboardOptIn;
            status.textContent = error.message;
          }
        } finally {
          toggle.disabled = false;
        }
      });
      function updateFilters() {
        boardPeriod = period.select.value;
        boardMetric = metric.select.value;
        void refresh(1);
      }
      period.select.addEventListener("change", updateFilters);
      metric.select.addEventListener("change", updateFilters);
      void refresh(boardPage);
    }

    function render() {
      boardEpoch++;
      body.replaceChildren();
      for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(id === tab));
      if (!data) return;
      status.textContent = "";
      if (tab === "profile") renderProfile(body, data.profile);
      else if (tab === "achievements") renderAchievements();
      else if (tab === "challenges") renderChallenges();
      else renderLeaderboard();
    }

    return Object.freeze({ open, close: () => { if (active) clear(); } });
  };
})(window);
