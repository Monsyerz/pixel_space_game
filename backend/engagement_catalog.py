"""Stable, data-driven award definitions and deterministic UTC rotations."""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from hashlib import sha256

from backend.economy import WEAPONS

TIERS = ("Bronze", "Silver", "Gold", "Platinum")


@dataclass(frozen=True)
class Achievement:
    id: str
    category: str
    title: str
    metric: str
    tier: str
    goal: int
    reward: int


ACHIEVEMENTS = tuple(
    Achievement(f"{metric}-{tier.lower()}", category, f"{title} · {tier}", metric, tier, goal, reward)
    for category, title, metric, goals in (
        ("Combat", "Enemy Ace", "kills", (10, 50, 250, 1000)),
        ("Survival", "Deep Flight", "longest", (60, 180, 300, 600)),
        ("Boss Battles", "Dreadnought Hunter", "bosses", (2, 5, 15, 40)),
        ("Weapon Evolution", "Arsenal Alchemist", "evolutions", (1, 2, 4, 6)),
        ("Permanent Progression", "Hangar Engineer", "upgrades", (3, 8, 18, 35)),
        ("Economy", "Salvage Captain", "combat_coins", (50, 250, 1000, 5000)),
        ("Collection", "Collector", "collection", (4, 6, 8, 10)),
    )
    for tier, goal, reward in zip(TIERS, goals, (15, 35, 75, 150))
)

METRIC_LABELS = {
    "kills": "Enemies defeated", "longest": "Seconds in one run",
    "bosses": "Bosses defeated", "evolutions": "Distinct weapons evolved",
    "upgrades": "Permanent upgrade levels purchased or restored",
    "combat_coins": "Coins earned from runs", "collection": "Owned Hangar items",
    "survival": "Seconds flown", "runs": "Qualified runs completed",
    "distance": "Kilometres flown", "starter": "Runs with selected starter",
}
WEAPON_NAMES = {
    "laser": "Laser", "shotgun": "Shotgun", "lightning": "Lightning Strike",
    "rocket": "Rocket Launcher", "railgun": "Railgun", "plasma": "Plasma Cannon",
}
ROTATION = {
    "daily": (
        ("kills", 40, 30), ("survival", 240, 25), ("bosses", 2, 35),
        ("evolutions", 1, 35), ("runs", 3, 25), ("starter", 2, 25),
        ("distance", 1200, 30),
    ),
    "weekly": (
        ("kills", 300, 100), ("survival", 1800, 90), ("bosses", 8, 115),
        ("evolutions", 3, 120), ("runs", 12, 85), ("starter", 5, 90),
        ("distance", 8500, 100),
    ),
}


def period_bounds(now, period):
    day = datetime.fromtimestamp(now, timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "weekly":
        day -= timedelta(days=day.weekday())
    days = 7 if period == "weekly" else 1
    return int(day.timestamp()), int((day + timedelta(days=days)).timestamp())


def challenge_rotation(now, period):
    start, end = period_bounds(now, period)
    seed = f"{period}:{start}"
    shuffled = sorted(ROTATION[period], key=lambda entry: sha256(f"{seed}:{entry[0]}".encode()).digest())
    starter = tuple(sorted(WEAPONS))[int.from_bytes(sha256(seed.encode()).digest()[:4], "big") % len(WEAPONS)]
    return [
        {"id": f"{seed}:{metric}", "metric": metric, "goal": goal, "reward": reward,
         "title": f"Fly with {WEAPON_NAMES[starter]}" if metric == "starter" else METRIC_LABELS[metric],
         "starter": starter if metric == "starter" else None, "startsAt": start, "resetsAt": end}
        for metric, goal, reward in shuffled[:3 if period == "daily" else 5]
    ]
