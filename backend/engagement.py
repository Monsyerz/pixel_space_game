"""Normalize accepted run facts, award rewards, and read player engagement."""

from sqlalchemy import func, or_, select

from backend.db import EngagementReward, Player, RunEvolution, RunSummary
from backend.economy import ITEMS, SAVE_LIMIT, WEAPONS, RuleError
from backend.engagement_catalog import (
    ACHIEVEMENTS, METRIC_LABELS, WEAPON_NAMES, challenge_rotation, period_bounds,
)

LEADERBOARD_METRICS = {
    "distance": (func.max, RunSummary.distance),
    "survival": (func.max, RunSummary.survival),
    "bosses": (func.sum, RunSummary.bosses),
    "kills": (func.max, RunSummary.kills),
}
XP_PER_LEVEL = 250
QUALIFIED_RUN = or_(RunSummary.survival >= 15, RunSummary.kills > 0)


def record_run(db, run, data, credited, now):
    survival = data["survival"]
    distance = data.get("distance", 0)
    if type(distance) is not int or not 0 <= distance <= (survival + 1) * 8:
        raise RuleError("Invalid run distance.")
    evolved = data.get("evolutions", data.get("discoveries", []))
    if (not isinstance(evolved, list) or len(evolved) > len(WEAPONS)
        or any(not isinstance(weapon, str) or weapon not in WEAPONS for weapon in evolved)
        or len(set(evolved)) != len(evolved)
        or len(evolved) > data["weapons"] + 1
        or (evolved and not (data["kills"] >= 3 or data["weapons"] >= 2))):
        raise RuleError("Invalid run evolutions.")
    discoveries = data.get("discoveries", [])
    if "evolutions" in data and (not isinstance(discoveries, list) or any(weapon not in evolved for weapon in discoveries)):
        raise RuleError("Discoveries must match this run’s evolutions.")
    kills, bosses = data["kills"], data["bosses"]
    xp = (10 if survival >= 15 else 0) + 2 * kills + 15 * bosses + survival // 30 + 10 * len(evolved)
    db.add(RunSummary(run_id=run.id, player_id=run.player_id, finished=now, starter=run.starter,
                      survival=survival, distance=distance, kills=kills, bosses=bosses, xp=xp,
                      score=data["score"], combat_coins=credited))
    db.flush()
    db.add_all(RunEvolution(run_id=run.id, weapon=weapon) for weapon in evolved)
    db.flush()
    return evolved


def run_scope(player_id, start=None, end=None):
    filters = [RunSummary.player_id == player_id]
    if start is not None:
        filters.extend((RunSummary.finished >= start, RunSummary.finished < end))
    return filters


def totals(db, scope):
    total = lambda column: func.coalesce(func.sum(column), 0)
    best = lambda column: func.coalesce(func.max(column), 0)
    stats = db.execute(select(
        func.count().label("runs"), func.count().filter(QUALIFIED_RUN).label("qualifiedRuns"),
        total(RunSummary.survival).label("survival"),
        total(RunSummary.kills).label("kills"), total(RunSummary.bosses).label("bosses"),
        total(RunSummary.xp).label("xp"), best(RunSummary.survival).label("longest"),
        total(RunSummary.distance).label("distance"), best(RunSummary.distance).label("farthest"),
        best(RunSummary.kills).label("mostKills"), total(RunSummary.combat_coins).label("combat_coins"),
    ).select_from(RunSummary).where(*scope)).mappings().one()
    return {**stats, "evolutions": db.scalar(
        select(func.count(func.distinct(RunEvolution.weapon))).join(RunSummary).where(*scope)
    )}


def achievement_status(player, metrics, rewarded):
    progress = player.progress
    metrics = {
        **metrics,
        "upgrades": sum(progress["pilotUpgrades"].values()) + sum(
            level - 1 for stats in progress["weaponUpgrades"].values() for level in stats.values()
        ),
        "collection": sum(item in ITEMS for item in progress["ownedItems"]),
    }
    return [
        {"id": goal.id, "title": goal.title, "category": goal.category, "tier": goal.tier,
         "description": METRIC_LABELS[goal.metric], "goal": goal.goal, "progress": metrics[goal.metric],
         "reward": goal.reward, "unlockedAt": rewarded.get(goal.id)}
        for goal in ACHIEVEMENTS
    ]


def challenge_status(db, player_id, now, rewarded):
    result = {}
    for period in ("daily", "weekly"):
        rotation = challenge_rotation(now, period)
        scope = run_scope(player_id, rotation[0]["startsAt"], rotation[0]["resetsAt"])
        metrics = totals(db, scope)
        result[period] = []
        for goal in rotation:
            if goal["starter"]:
                progress = db.scalar(select(func.count()).select_from(RunSummary).where(
                    *scope, QUALIFIED_RUN, RunSummary.starter == goal["starter"]
                ))
            elif goal["metric"] == "runs":
                progress = metrics["qualifiedRuns"]
            else:
                progress = metrics[goal["metric"]]
            result[period].append({**goal, "progress": progress, "unlockedAt": rewarded.get(goal["id"])})
    return result


def reward_history(db, player_id):
    return dict(db.execute(select(EngagementReward.key, EngagementReward.awarded).where(
        EngagementReward.player_id == player_id
    )).all())


def award_engagement(db, player, now, run_id=None):
    # Callers hold the player row lock. Ledger and wallet commit together.
    history = reward_history(db, player.id)
    goals = achievement_status(player, totals(db, run_scope(player.id)), history)
    if run_id:
        rotations = challenge_status(db, player.id, now, history)
        goals += rotations["daily"] + rotations["weekly"]
    added = []
    progress = {**player.progress}
    for goal in goals:
        if goal["unlockedAt"] is not None or goal["progress"] < goal["goal"]:
            continue
        credited = min(goal["reward"], SAVE_LIMIT - progress["coins"])
        progress["coins"] += credited
        progress["totalCoinsEarned"] = min(SAVE_LIMIT, progress["totalCoinsEarned"] + credited)
        reward = EngagementReward(player_id=player.id, key=goal["id"], awarded=now,
                                  title=goal["title"], coins=credited, run_id=run_id)
        db.add(reward)
        added.append(reward_message(reward))
    if added:
        player.progress = progress
    return added


def reward_message(reward):
    return {"id": reward.key, "title": reward.title, "coins": reward.coins}


def recorded_rewards(db, player_id, run_id):
    return [reward_message(reward) for reward in db.scalars(select(EngagementReward).where(
        EngagementReward.player_id == player_id, EngagementReward.run_id == run_id
    ).order_by(EngagementReward.key))]


def player_engagement(db, player, now):
    scope = run_scope(player.id)
    metrics = totals(db, scope)
    history = reward_history(db, player.id)
    achievements = achievement_status(player, metrics, history)
    favorite = db.scalar(select(RunSummary.starter).where(*scope, RunSummary.starter.is_not(None))
                         .group_by(RunSummary.starter).order_by(func.count().desc(), RunSummary.starter).limit(1))
    recent = db.scalars(select(RunSummary).where(*scope)
                        .order_by(RunSummary.finished.desc(), RunSummary.run_id).limit(10))
    unlocked = sum(goal["unlockedAt"] is not None for goal in achievements)
    return {
        "serverTime": now,
        "profile": {
            "username": player.username, "level": 1 + metrics["xp"] // XP_PER_LEVEL,
            "xp": metrics["xp"], "xpPerLevel": XP_PER_LEVEL, "playtime": metrics["survival"],
            "runs": metrics["runs"], "kills": metrics["kills"], "bosses": metrics["bosses"],
            "favoriteWeapon": WEAPON_NAMES.get(favorite), "completion": round(100 * unlocked / len(achievements)),
            "leaderboardOptIn": player.leaderboard_opt_in,
            "records": {**player.progress["runRecords"], "highScore": player.progress["highScore"],
                        "distance": metrics["farthest"], "rankedKills": metrics["mostKills"]},
            "recentRuns": [
                {"finished": run.finished, "starter": WEAPON_NAMES.get(run.starter), "survival": run.survival,
                 "distance": run.distance, "kills": run.kills, "bosses": run.bosses, "score": run.score, "xp": run.xp}
                for run in recent
            ],
        },
        "achievements": achievements,
        "challenges": challenge_status(db, player.id, now, history),
    }


def leaderboard(db, player, period, metric, page, now, size=20):
    aggregate, column = LEADERBOARD_METRICS[metric]
    filters = []
    resets = None
    if period == "weekly":
        starts, resets = period_bounds(now, period)
        filters = [RunSummary.finished >= starts, RunSummary.finished < resets]
    scores = (select(RunSummary.player_id, aggregate(column).label("score"))
              .where(*filters).group_by(RunSummary.player_id).having(aggregate(column) > 0).cte())
    ranked = (select(scores.c.player_id, Player.username, scores.c.score,
                     func.rank().over(order_by=scores.c.score.desc()).label("rank"))
              .join(Player, Player.id == scores.c.player_id)
              .where(Player.leaderboard_opt_in.is_(True)).cte())
    rows = db.execute(select(ranked).order_by(ranked.c.rank, ranked.c.player_id)
                      .limit(size).offset((page - 1) * size)).mappings()
    entries = [{**row, "isYou": row["player_id"] == player.id} for row in rows]
    for entry in entries:
        del entry["player_id"]
    personal = db.execute(select(ranked.c.rank, ranked.c.score)
                          .where(ranked.c.player_id == player.id)).mappings().one_or_none()
    if personal is None:
        score = db.scalar(select(scores.c.score).where(scores.c.player_id == player.id))
        personal = {"rank": None, "score": score or 0}
    return {"entries": entries, "personal": dict(personal), "page": page, "pageSize": size,
            "total": db.scalar(select(func.count()).select_from(ranked)), "resetsAt": resets}
