import { CocPlayer, CocPlayerItem } from '../api/coc-api.types';
import { UNIT_ICONS } from '../game/game-assets';
import {
  EQUIPMENT_HERO,
  isSquad,
  isSuperTroop,
  PETS,
  SIEGE_MACHINES,
  SQUAD_TOWN_HALL,
} from '../game/units';
import { ClanMember } from '../models';
import { Random } from './random';

const HOME_HEROES = [
  'Barbarian King',
  'Archer Queen',
  'Minion Prince',
  'Grand Warden',
  'Royal Champion',
  'Dragon Duke',
];
/** Highest level in the game: the API reports it as `maxLevel` whatever the Town Hall. */
const HERO_MAX: Record<string, number> = {
  'Barbarian King': 115,
  'Archer Queen': 115,
  'Minion Prince': 100,
  'Grand Warden': 90,
  'Royal Champion': 60,
  'Dragon Duke': 30,
};
/** Spell of the TH19 update, unlocked at TH17. */
const HEROIC_SPELL = 'Heroic Spell';
const HEROIC_SPELL_MAX = 4;
/** Squads are upgraded only at TH19, from level 1 up to this level. */
const SQUAD_MAX = 3;
/** Town Hall that unlocks each hero. */
const HERO_TH: Record<string, number> = {
  'Barbarian King': 7,
  'Archer Queen': 8,
  'Minion Prince': 9,
  'Grand Warden': 11,
  'Royal Champion': 13,
  'Dragon Duke': 15,
};
const ACHIEVEMENTS: [name: string, target: number, info: string][] = [
  ['Sweet Victory!', 1250, 'Achieve a total of 1250 trophies in Multiplayer battles'],
  ['War Hero', 1000, 'Score 1000 stars for your clan in Clan War battles'],
  ['Friend in Need', 25000, 'Donate 25000 capacity worth of reinforcements to Clanmates'],
  ['Unbreakable', 5000, 'Successfully defend against 5000 attacks'],
  ['Conqueror', 5000, 'Win 5000 Multiplayer battles'],
  ['Aggressive Capitalism', 100000000, 'Loot 100000000 Capital Gold'],
  ['Most Valuable Clanmate', 40000, 'Contribute 40000 Capital Gold'],
  ['Well Seasoned', 15000, 'Earn 15000 points in Season Challenges'],
];

function seedOf(tag: string): number {
  let h = 2166136261;
  for (const c of tag) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Names of home village units of a kind, taken from the available icons. */
function homeNames(filter: (name: string) => boolean): string[] {
  return Object.keys(UNIT_ICONS)
    .filter((k) => k.startsWith('home|'))
    .map((k) => k.slice(5))
    .filter(filter);
}

/** Common pieces of equipment (max level 18); the others are epic (27) but for the legendary ones (33). */
const COMMON_EQUIPMENT: ReadonlySet<string> = new Set([
  'Barbarian Puppet',
  'Rage Vial',
  'Earthquake Boots',
  'Vampstache',
  'Archer Puppet',
  'Invisibility Vial',
  'Giant Arrow',
  'Healer Puppet',
  'Henchmen Puppet',
  'Dark Orb',
  'Metal Pants',
  'Noble Iron',
  'Eternal Tome',
  'Life Gem',
  'Rage Gem',
  'Healing Tome',
  'Royal Gem',
  'Seeking Shield',
  'Haste Vial',
  'Hog Rider Puppet',
  'Fire Heart',
  'Stun Blaster',
  'Flame Blower',
  'Electro Fangs',
]);
const LEGENDARY_EQUIPMENT: ReadonlySet<string> = new Set(['Blizzard Axe']);

function equipmentMaxLevel(name: string): number {
  if (LEGENDARY_EQUIPMENT.has(name)) return 33;
  return COMMON_EQUIPMENT.has(name) ? 18 : 27;
}

/**
 * Deterministic mock of `GET /players/{tag}` for a clan member: levels scale with the Town Hall
 * and with a per-player "progress" factor, so every member gets a plausible, stable profile.
 */
export function mockPlayer(
  member: ClanMember,
  clan: { tag: string; name: string; badgeUrl?: string },
): CocPlayer {
  const rnd = new Random(seedOf(member.tag));
  const th = Math.max(member.townHall, 7);
  const progress = Math.min(1, (th - 6) / 13) * rnd.range(0.75, 1);
  const level = (max: number) =>
    Math.max(1, Math.min(max, Math.round(max * progress * rnd.range(0.85, 1.05))));
  const item = (
    name: string,
    maxLevel: number,
    village: CocPlayerItem['village'] = 'home',
  ): CocPlayerItem => ({
    name,
    level: level(maxLevel),
    maxLevel,
    village,
  });
  const spells = homeNames((n) => n.endsWith(' Spell') && n !== HEROIC_SPELL);
  const equipment = homeNames((n) => n in EQUIPMENT_HERO);
  const troops = homeNames(
    (n) =>
      !n.endsWith(' Spell') &&
      !HOME_HEROES.includes(n) &&
      !equipment.includes(n) &&
      !isSuperTroop(n) &&
      !isSquad(n),
  );
  // Squads appear once the Squad Barracks is built (TH8+): many players have not built it yet.
  const squads =
    th >= 8 && rnd.chance(th >= 19 ? 0.8 : 0.5)
      ? Object.entries(SQUAD_TOWN_HALL)
          .filter(([, unlockedAt]) => th >= unlockedAt)
          .map(([name]) => ({
            name,
            level: th >= 19 ? rnd.int(1, SQUAD_MAX) : 1,
            maxLevel: SQUAD_MAX,
            village: 'home' as const,
          }))
      : [];
  // Two levels at TH17, one more at TH18 and TH19; not every player has researched it yet.
  const heroicSpell =
    th >= 17 && rnd.chance(0.7)
      ? [
          {
            name: HEROIC_SPELL,
            level: rnd.int(1, th - 15),
            maxLevel: HEROIC_SPELL_MAX,
            village: 'home' as const,
          },
        ]
      : [];
  const heroes = HOME_HEROES.filter((h) => th >= HERO_TH[h]).map((h) => ({
    ...item(h, HERO_MAX[h]),
    equipment: rnd
      .shuffle(equipment.filter((e) => EQUIPMENT_HERO[e] === h))
      .slice(0, 2)
      .map((e) => item(e, equipmentMaxLevel(e))),
  }));

  return {
    tag: member.tag,
    name: member.name,
    townHallLevel: member.townHall,
    townHallWeaponLevel: member.townHall >= 12 && member.townHall <= 17 ? rnd.int(1, 5) : undefined,
    expLevel: member.expLevel,
    trophies: member.trophies,
    bestTrophies: member.trophies + rnd.int(50, 900),
    // Legend League players (5000+ trophies): best and previous season, derived from the trophies
    // only, so the other random values stay as they were.
    legendStatistics:
      member.trophies >= 5000
        ? {
            legendTrophies: member.trophies - 4900,
            bestSeason: {
              id: '2026-06',
              rank: 90000 - member.trophies * 10,
              trophies: member.trophies + 320,
            },
            previousSeason: {
              id: '2026-11',
              rank: 150000 - member.trophies * 12,
              trophies: member.trophies + 140,
            },
          }
        : undefined,
    warStars: Math.round(progress * rnd.int(400, 2200)),
    attackWins: rnd.int(5, 120),
    defenseWins: rnd.int(0, 12),
    builderHallLevel: Math.min(10, Math.max(3, th - 6)),
    builderBaseTrophies: rnd.int(2000, 5200),
    bestBuilderBaseTrophies: rnd.int(5200, 5800),
    role: ({ leader: 'leader', coLeader: 'coLeader', elder: 'admin', member: 'member' } as const)[
      member.role
    ],
    warPreference: rnd.chance(0.8) ? 'in' : 'out',
    donations: member.donations,
    donationsReceived: member.donationsReceived,
    clanCapitalContributions: rnd.int(50_000, 4_000_000),
    clan: {
      tag: clan.tag,
      name: clan.name,
      clanLevel: 18,
      badgeUrls: clan.badgeUrl ? { medium: clan.badgeUrl } : undefined,
    },
    labels: [],
    heroes: [
      ...heroes,
      item('Battle Machine', 35, 'builderBase'),
      item('Battle Copter', 35, 'builderBase'),
    ],
    troops: [
      ...troops.filter((t) => !SIEGE_MACHINES.has(t) && !PETS.has(t)).map((t) => item(t, 12)),
      ...troops.filter((t) => SIEGE_MACHINES.has(t)).map((t) => item(t, 5)),
      ...troops.filter((t) => PETS.has(t)).map((t) => item(t, 10)),
      ...squads,
      ...['Super Barbarian', 'Super Archer', 'Super Wizard'].map((t, i) => ({
        ...item(t, 12),
        superTroopIsActive: i === 0,
      })),
    ],
    spells: [...spells.map((s) => item(s, 11)), ...heroicSpell],
    heroEquipment: equipment.map((e) => item(e, equipmentMaxLevel(e))),
    achievements: ACHIEVEMENTS.map(([name, target, info]) => {
      const value = Math.round(target * progress * rnd.range(0.4, 1.6));
      return {
        name,
        stars: value >= target ? 3 : value >= target / 2 ? 2 : value >= target / 5 ? 1 : 0,
        value,
        target,
        info,
        village: 'home' as const,
      };
    }),
  };
}
