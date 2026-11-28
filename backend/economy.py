import json
from copy import deepcopy
from pathlib import Path

CATALOG = json.loads(Path(__file__).with_name("catalog.json").read_text(encoding="utf-8"))
DEFAULTS = CATALOG["defaults"]
ITEMS = CATALOG["items"]
PILOTS = CATALOG["pilots"]
WEAPONS = DEFAULTS["weaponUpgrades"]
EQUIPMENT = {"skin": "selectedSkin", "trail": "selectedTrail", "support": "selectedSupport"}
SAVE_LIMIT = 2**53 - 1


class RuleError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def object_value(value):
    return value if isinstance(value, dict) else {}


def identifier(value, catalog):
    return isinstance(value, str) and value in catalog


def integer(value, fallback=0, minimum=0, maximum=SAVE_LIMIT):
    return max(minimum, min(maximum, value)) if type(value) is int else fallback


def members(value, allowed):
    return list(dict.fromkeys(item for item in value if identifier(item, allowed))) if isinstance(value, list) else []


def legacy_weapon(value):
    if not isinstance(value, str):
        return DEFAULTS["selectedWeapon"]
    return value if value in WEAPONS else CATALOG["legacyWeapons"].get(value, DEFAULTS["selectedWeapon"])


def import_legacy(data):
    result = deepcopy(DEFAULTS)
    for name in ("coins", "totalCoinsEarned", "totalKills", "bossesDefeated", "highScore"):
        result[name] = integer(data.get(name), maximum=1_000_000 if name == "coins" else SAVE_LIMIT)
    for name in ("highestStage", "highestLevel"):
        result[name] = integer(data.get(name), fallback=1, minimum=1, maximum=5)
    for name in ("maxMulti", "maxAim", "maxRapid"):
        result[name] = integer(data.get(name), maximum=3)
    result["ownedItems"] = list(dict.fromkeys(result["ownedItems"] + members(data.get("ownedItems"), ITEMS)))
    result["selectedWeapon"] = legacy_weapon(data.get("selectedWeapon"))
    for item_type, key in EQUIPMENT.items():
        item_id = data.get(key)
        if identifier(item_id, ITEMS) and item_id in result["ownedItems"] and ITEMS[item_id]["type"] == item_type:
            result[key] = item_id
    weapon_upgrades = object_value(data.get("weaponUpgrades"))
    for weapon, stats in result["weaponUpgrades"].items():
        source = object_value(weapon_upgrades.get(weapon))
        for stat in stats:
            stats[stat] = integer(source.get(stat), fallback=1, minimum=1, maximum=5)
    pilot_upgrades = object_value(data.get("pilotUpgrades"))
    for pilot, settings in PILOTS.items():
        result["pilotUpgrades"][pilot] = integer(pilot_upgrades.get(pilot), maximum=len(settings["costs"]))
    records = object_value(data.get("runRecords"))
    for record in result["runRecords"]:
        result["runRecords"][record] = integer(records.get(record))
    result["discoveredEvolutions"] = members(data.get("discoveredEvolutions"), CATALOG["evolutions"])
    return result


def hangar_action(current, action):
    progress = deepcopy(current)
    kind, item_id = action.get("kind"), action.get("id")
    cost = 0
    if kind in ("buy", "equip"):
        if not identifier(item_id, ITEMS):
            raise RuleError("This item is unavailable.")
        item = ITEMS[item_id]
        owned = item_id in progress["ownedItems"]
        if kind == "buy":
            if owned:
                raise RuleError("Already owned.", 409)
            cost = item["price"]
            progress["ownedItems"].append(item_id)
        else:
            if not owned:
                raise RuleError("Purchase this item before equipping it.", 409)
            progress[EQUIPMENT[item["type"]]] = item_id
    elif kind == "clearSupport":
        progress["selectedSupport"] = None
    elif kind == "selectWeapon" and identifier(item_id, WEAPONS):
        progress["selectedWeapon"] = item_id
    elif kind == "pilot" and identifier(item_id, PILOTS):
        level = progress["pilotUpgrades"][item_id]
        costs = PILOTS[item_id]["costs"]
        if level >= len(costs):
            raise RuleError("Maximum level reached.", 409)
        cost = costs[level]
        progress["pilotUpgrades"][item_id] += 1
    elif kind == "weapon" and identifier(item_id, WEAPONS):
        stat = action.get("stat")
        stats = progress["weaponUpgrades"][item_id]
        if not identifier(stat, stats):
            raise RuleError("Unknown weapon stat.")
        level = stats[stat]
        if level > len(CATALOG["weaponCosts"]):
            raise RuleError("Maximum level reached.", 409)
        cost = CATALOG["weaponCosts"][level - 1]
        stats[stat] += 1
    else:
        raise RuleError("This action is unavailable.")
    if progress["coins"] < cost:
        raise RuleError(f"Requires {cost} coins. You have {progress['coins']}.", 409)
    progress["coins"] -= cost
    return progress


def run_results(progress, data, elapsed, coin_bonus):
    limits = {
        "survival": min(7200, elapsed + 2), "kills": (elapsed + 2) * 5, "bosses": elapsed // 55 + 1,
        "elites": (elapsed + 2) * 2, "pickups": (elapsed + 2) * 5,
        "score": 20_000_000, "damage": 10_000_000, "weapons": len(WEAPONS) - 1,
    }
    stats = {}
    for name, limit in limits.items():
        value = data.get(name)
        if type(value) is not int or not 0 <= value <= limit:
            raise RuleError(f"Invalid run result for {name}.")
        stats[name] = value
    survival, kills, bosses = (stats[key] for key in ("survival", "kills", "bosses"))
    if (bosses + stats["elites"] > kills or kills > (survival + 2) * 5
        or bosses > (survival + 8) // 60 or stats["elites"] > survival // 2 + 1
        or stats["pickups"] > kills + survival // 3 + 2 or stats["score"] > kills * 5000):
        raise RuleError("Run totals exceed plausible combat limits.")
    earned = ((kills - bosses) + bosses * 10 + stats["pickups"] * 5) * (100 + coin_bonus) // 100
    updated = deepcopy(progress)
    credited = min(earned, SAVE_LIMIT - updated["coins"])
    for key, amount in (("coins", credited), ("totalCoinsEarned", credited),
                        ("totalKills", kills), ("bossesDefeated", bosses)):
        updated[key] = min(SAVE_LIMIT, updated[key] + amount)
    updated["highScore"] = max(updated["highScore"], stats["score"])
    stats["coins"] = credited
    for name in updated["runRecords"]:
        updated["runRecords"][name] = max(updated["runRecords"][name], stats[name])
    discoveries = members(data.get("discoveries"), CATALOG["evolutions"])
    if discoveries and not (kills >= 3 or bosses or stats["weapons"] >= 2):
        raise RuleError("Run totals cannot support evolution discoveries.")
    updated["discoveredEvolutions"] = list(dict.fromkeys(updated["discoveredEvolutions"] + discoveries))
    return updated, credited
