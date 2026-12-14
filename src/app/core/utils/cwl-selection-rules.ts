import {
  CwlOverflowPriority,
  CwlApiRole,
  CwlGradedBonus,
  CwlGradedBonusType,
  CwlLeagueBand,
  CwlLineupStarters,
  CwlSelectionRules,
  CwlSingleBonus,
  CwlSingleBonusType,
} from '../backend/backend-api.types';

/**
 * The rules of the CWL line-up ranking on the browser side: the lists the form shows and the most
 * points of each part. Twin of the backend's `cwl-selection.config.ts` (same lists, same
 * `maxPointsByPart`, same original rules): change both together.
 */

/** Starters a line-up may have. */
export const LINEUP_STARTERS: readonly CwlLineupStarters[] = [15, 30];
/** Most players of a line-up, starters and reserves together: the members of a clan. */
export const MAX_LINEUP_PLAYERS = 50;
/** Reserves that come with each number of starters by default. */
export const DEFAULT_RESERVES: Readonly<Record<CwlLineupStarters, number>> = { 15: 3, 30: 5 };

/** Most reserves with the given starters (the rest of {@link MAX_LINEUP_PLAYERS}). */
export function maxReserves(starters: CwlLineupStarters): number {
  return MAX_LINEUP_PLAYERS - starters;
}

/** Highest town hall level of the game. */
export const MAX_TOWN_HALL_LEVEL = 19;

/** Which slots come first after the main clan's starters (backend `OVERFLOW_PRIORITIES`). */
export const OVERFLOW_PRIORITIES: readonly CwlOverflowPriority[] = ['mainReserves', 'overflowStarters'];

/** Leagues with points of their own, lowest first, with their `leagueTier` id (`lower`: none). */
export const LEAGUE_BANDS: readonly { band: CwlLeagueBand; id: number | null }[] = [
  { band: 'lower', id: null },
  { band: 'dragon28', id: 105_000_028 },
  { band: 'dragon29', id: 105_000_029 },
  { band: 'dragon30', id: 105_000_030 },
  { band: 'electro31', id: 105_000_031 },
  { band: 'electro32', id: 105_000_032 },
  { band: 'electro33', id: 105_000_033 },
  { band: 'legend3', id: 105_000_034 },
  { band: 'legend2', id: 105_000_035 },
  { band: 'legend1', id: 105_000_036 },
];

/** Commendations that can add points besides those of the CWL. */
export const GRADED_BONUS_TYPES: readonly CwlGradedBonusType[] = [
  'champion',
  'perfect',
  'giantSlayer',
  'wall',
  'tireless',
  'present',
  'capitalRaider',
  'donor',
];
export const SINGLE_BONUS_TYPES: readonly CwlSingleBonusType[] = [
  'perfectWar',
  'chiefHunter',
  'fortress',
  'legendTop',
];

/** Roles of the API, lowest first. */
export const API_ROLES: readonly CwlApiRole[] = ['member', 'admin', 'coLeader', 'leader'];

/** Limits of the values (same as the backend's `RULE_LIMITS`). */
export const RULE_LIMITS = {
  points: { min: 0, max: 100 },
  share: { min: 0, max: 100 },
  league: { min: -20, max: 20 },
  cwlAttacks: { min: 0, max: 7 },
  warAttacks: { min: 0, max: 60 },
  attacksPerWar: { min: 0, max: 2 },
  windowDays: { min: 7, max: 365 },
  maxCount: { min: 1, max: 20 },
  newcomerDays: { min: 1, max: 60 },
  reserves: { min: 0, max: MAX_LINEUP_PLAYERS - LINEUP_STARTERS[0]! },
} as const;

const noBonus = (): CwlGradedBonus => ({ bronze: 0, silver: 0, gold: 0, maxCount: 1 });
const noSingleBonus = (): CwlSingleBonus => ({ points: 0, maxCount: 1 });

/** The original rules (the backend's `DEFAULT_RULES`); the backend sends them too, the demo uses these. */
export const DEFAULT_CWL_RULES: CwlSelectionRules = {
  lineup: { starters: 15, reserves: DEFAULT_RESERVES[15] },
  overflow: {
    enabled: false,
    starters: 15,
    reserves: DEFAULT_RESERVES[15],
    townHalls: [MAX_TOWN_HALL_LEVEL - 3, MAX_TOWN_HALL_LEVEL - 2],
    priority: 'mainReserves',
  },
  eligibility: {
    townHalls: [MAX_TOWN_HALL_LEVEL - 1, MAX_TOWN_HALL_LEVEL],
    minWarAttacks: 0,
    warPreferenceIn: false,
    maxCwlMissedAttacks: null,
  },
  attackQuality: { starsShare: 80 },
  cwl: {
    allAttacks: 5,
    striker: { bronze: 3, silver: 5, gold: 7 },
    performance: 13,
    fullConfidenceAttacks: 3,
  },
  commendations: {
    champion: noBonus(),
    perfect: noBonus(),
    giantSlayer: noBonus(),
    wall: noBonus(),
    tireless: noBonus(),
    present: noBonus(),
    capitalRaider: noBonus(),
    donor: noBonus(),
    perfectWar: noSingleBonus(),
    chiefHunter: noSingleBonus(),
    fortress: noSingleBonus(),
    legendTop: noSingleBonus(),
  },
  war: { points: 40, windowDays: 90, qualityShare: 75, fullConfidenceAttacks: 8 },
  heroes: { points: 20, levelsShare: 67 },
  townHall: { points: 10 },
  league: {
    lower: 0,
    dragon28: 0,
    dragon29: 0,
    dragon30: 0,
    electro31: 1,
    electro32: 2,
    electro33: 3,
    legend3: 4,
    legend2: 5,
    legend1: 5,
  },
  penalties: {
    missedAttack: 3,
    missedAttacksMax: 15,
    newcomer: 5,
    newcomerDays: 14,
    newcomerRoles: ['member'],
  },
};

/** The highest town hall picked gets points only when two or more are picked. */
export function townHallCounts(rules: CwlSelectionRules): boolean {
  return rules.eligibility.townHalls.length > 1;
}

/** Most points of a commendation: its best medal, as many times as counted. */
export function bonusMaxPoints(bonus: CwlGradedBonus | CwlSingleBonus): number {
  const best = 'points' in bonus ? bonus.points : Math.max(bonus.bronze, bonus.silver, bonus.gold);
  return Math.max(0, best || 0) * (bonus.maxCount || 0);
}

/** Most points of each part of the score: they must add up to 100. */
export interface CwlMaxPoints {
  cwl: number;
  commendations: number;
  war: number;
  heroes: number;
  townHall: number;
  league: number;
}

export function maxPointsByPart(rules: CwlSelectionRules): CwlMaxPoints {
  const { allAttacks, striker, performance } = rules.cwl;
  return {
    cwl: allAttacks + Math.max(striker.bronze, striker.silver, striker.gold) + performance,
    commendations: Object.values(rules.commendations).reduce(
      (sum, bonus) => sum + bonusMaxPoints(bonus),
      0,
    ),
    war: rules.war.points,
    heroes: rules.heroes.points,
    townHall: townHallCounts(rules) ? rules.townHall.points : 0,
    league: Math.max(0, ...Object.values(rules.league)),
  };
}

/** Most points a player can get: the rules are valid only at exactly 100. */
export function maxScore(rules: CwlSelectionRules): number {
  return Object.values(maxPointsByPart(rules)).reduce((sum, points) => sum + (points || 0), 0);
}

/** The band of a league id: its own, or `lower`; a league above Legend I counts as Legend I. */
export function leagueBandOf(leagueId: number | null | undefined): CwlLeagueBand {
  const band = LEAGUE_BANDS.find((b) => b.id !== null && b.id === leagueId)?.band;
  if (band) return band;
  return leagueId && leagueId > 105_000_036 ? 'legend1' : 'lower';
}
