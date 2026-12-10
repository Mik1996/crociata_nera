import { Village } from '../models';
import { TOWN_HALL_IMAGES, UNIT_ICONS } from './game-assets';

/** Siege machines: the API lists them among the troops. */
export const SIEGE_MACHINES: ReadonlySet<string> = new Set([
  'Wall Wrecker',
  'Battle Blimp',
  'Stone Slammer',
  'Siege Barracks',
  'Log Launcher',
  'Flame Flinger',
  'Battle Drill',
  'Troop Launcher',
  'Sky Wagon',
]);

/**
 * Base troop of each super troop. In the game a super troop has the level of its base troop,
 * while the API reports a fixed level (usually 1).
 */
export const SUPER_TROOP_BASE: Readonly<Record<string, string>> = {
  'Super Barbarian': 'Barbarian',
  'Super Archer': 'Archer',
  'Super Giant': 'Giant',
  'Sneaky Goblin': 'Goblin',
  'Super Wall Breaker': 'Wall Breaker',
  'Rocket Balloon': 'Balloon',
  'Super Wizard': 'Wizard',
  'Super Dragon': 'Dragon',
  'Inferno Dragon': 'Baby Dragon',
  'Super Minion': 'Minion',
  'Super Valkyrie': 'Valkyrie',
  'Super Witch': 'Witch',
  'Ice Hound': 'Lava Hound',
  'Super Bowler': 'Bowler',
  'Super Miner': 'Miner',
  'Super Hog Rider': 'Hog Rider',
  'Super Yeti': 'Yeti',
};

/**
 * The API lists super troops among the troops and only sometimes adds `superTroopIsActive`,
 * so they are recognised by name (future ones are caught by the "Super " prefix).
 */
export function isSuperTroop(name: string): boolean {
  return name in SUPER_TROOP_BASE || name.startsWith('Super ');
}

/** Hero pets: the API lists them among the troops. */
export const PETS: ReadonlySet<string> = new Set([
  'L.A.S.S.I',
  'Mighty Yak',
  'Electro Owl',
  'Unicorn',
  'Phoenix',
  'Poison Lizard',
  'Diggy',
  'Frosty',
  'Spirit Fox',
  'Angry Jelly',
  'Sneezy',
  'Greedy Raven',
]);

/**
 * Squads (TH19 update) by the Town Hall that unlocks them. The API lists them among the troops;
 * below TH19 they stay at level 1.
 */
export const SQUAD_TOWN_HALL: Readonly<Record<string, number>> = {
  'Barch Squad': 8,
  'Giant Wizard Squad': 9,
  'Wall Breaker Squad': 10,
  'Minion Squad': 11,
  'Balloon Squad': 12,
  'Golem Witch Squad': 13,
  'Hog Rider Squad': 14,
  'Miner Squad': 15,
  'Healer Squad': 16,
  'P.E.K.K.A Titan Squad': 17,
  'Dragons Squad': 18,
  'Baby Dragon Squad': 19,
};

/** Squads are recognised by name (future ones are caught by the " Squad" suffix). */
export function isSquad(name: string): boolean {
  return name in SQUAD_TOWN_HALL || name.endsWith(' Squad');
}

/** Icon of a unit, if the game assets include it. */
export function unitIcon(village: Village, name: string): string | undefined {
  return UNIT_ICONS[`${village}|${name}`];
}

/** Town Hall image (falls back to the highest available level). */
export function townHallImage(level: number): string | undefined {
  const levels = Object.keys(TOWN_HALL_IMAGES).map(Number);
  const best = Math.min(Math.max(level, Math.min(...levels)), Math.max(...levels));
  return TOWN_HALL_IMAGES[best];
}

/** Ids of the home village league tiers saved in `public/game/league-tiers/` (Unranked to Legend I). */
const FIRST_LEAGUE_TIER = 105000000;
const LAST_LEAGUE_TIER = 105000036;

/**
 * Local copy of a home village league badge (`leagueTier.id`), for the code that must read the
 * picture itself (PDF export: the official host sends no CORS headers); `null` for an unknown tier.
 */
export function leagueTierImage(id: number | null | undefined): string | null {
  if (!id || id < FIRST_LEAGUE_TIER || id > LAST_LEAGUE_TIER) return null;
  return `game/league-tiers/${id}.webp`;
}

/** Home village heroes, in the order of the game's hero list. */
export const HOME_HERO_ORDER: readonly string[] = [
  'Barbarian King',
  'Archer Queen',
  'Minion Prince',
  'Grand Warden',
  'Royal Champion',
  'Dragon Duke',
];

/**
 * Hero of each piece of equipment: the API lists every piece in one `heroEquipment` array without
 * saying who wears it. A piece missing here is placed under the hero wearing it, if any.
 */
export const EQUIPMENT_HERO: Readonly<Record<string, string>> = {
  'Barbarian Puppet': 'Barbarian King',
  'Rage Vial': 'Barbarian King',
  'Earthquake Boots': 'Barbarian King',
  Vampstache: 'Barbarian King',
  'Giant Gauntlet': 'Barbarian King',
  'Spiky Ball': 'Barbarian King',
  'Snake Bracelet': 'Barbarian King',
  'Stick Horse': 'Barbarian King',
  'Blizzard Axe': 'Barbarian King',
  'Archer Puppet': 'Archer Queen',
  'Invisibility Vial': 'Archer Queen',
  'Giant Arrow': 'Archer Queen',
  'Healer Puppet': 'Archer Queen',
  'Frozen Arrow': 'Archer Queen',
  'Magic Mirror': 'Archer Queen',
  'Action Figure': 'Archer Queen',
  'Monolith Arrow': 'Archer Queen',
  'Henchmen Puppet': 'Minion Prince',
  'Dark Orb': 'Minion Prince',
  'Metal Pants': 'Minion Prince',
  'Noble Iron': 'Minion Prince',
  'Dark Crown': 'Minion Prince',
  'Meteor Staff': 'Minion Prince',
  'Portal Pendant': 'Minion Prince',
  'Eternal Tome': 'Grand Warden',
  'Life Gem': 'Grand Warden',
  'Rage Gem': 'Grand Warden',
  'Healing Tome': 'Grand Warden',
  Fireball: 'Grand Warden',
  'Lavaloon Puppet': 'Grand Warden',
  'Heroic Torch': 'Grand Warden',
  'Royal Gem': 'Royal Champion',
  'Seeking Shield': 'Royal Champion',
  'Haste Vial': 'Royal Champion',
  'Hog Rider Puppet': 'Royal Champion',
  'Rocket Spear': 'Royal Champion',
  'Electro Boots': 'Royal Champion',
  'Frost Flake': 'Royal Champion',
  'Fire Heart': 'Dragon Duke',
  'Stun Blaster': 'Dragon Duke',
  'Flame Blower': 'Dragon Duke',
  'Electro Fangs': 'Dragon Duke',
  'Rocket Backpack': 'Dragon Duke',
  'Revenge Deck': 'Dragon Duke',
};

export type EquipmentRarity = 'common' | 'epic' | 'legendary';

export const EQUIPMENT_RARITY_ORDER: readonly EquipmentRarity[] = ['common', 'epic', 'legendary'];

/** Rarity of a piece of equipment, read from its highest level: 18 common, 27 epic, 33 legendary. */
export function equipmentRarity(maxLevel: number): EquipmentRarity {
  if (maxLevel >= 33) return 'legendary';
  return maxLevel >= 27 ? 'epic' : 'common';
}

/** Translation key of a unit's name (`unit.barbarianking`), from the English name of the API. */
export function unitNameKey(name: string): string {
  return `unit.${name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
}

/**
 * Name of a unit in the language of `translate` (instant translation of a key); a unit without
 * translation keeps the English name of the API.
 */
export function translateUnitName(name: string, translate: (key: string) => string): string {
  const key = unitNameKey(name);
  const translated = translate(key);
  return translated && translated !== key ? translated : name;
}
