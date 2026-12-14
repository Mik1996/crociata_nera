import { CommendationTier, GradedCommendationType, SingleCommendationType } from '@/modules/commendations/commendation-rules';

/**
 * The rules of the CWL line-up ranking, set by administrators and the leader of the main clan
 * (`CwlSelectionRules`, one document). They are not tied to a season: the open selection always
 * follows the rules saved, and a closed one keeps the rules it was ranked with. {@link DEFAULT_RULES}
 * are the original ones ("Restore the originals").
 *
 * Points are whole numbers; shares are percentages (0–100) of the part they split. The most points a
 * player can get ({@link maxScore}) must be exactly 100.
 */

/** Highest town hall level of the game. */
export const MAX_TOWN_HALL_LEVEL = 19;

/** Roles of the Clash of Clans API (`admin` is the elder). */
export const CLAN_ROLES = ['member', 'admin', 'coLeader', 'leader'] as const;
export type ClanRole = (typeof CLAN_ROLES)[number];

/**
 * Home village leagues with points of their own (`leagueTier` ids), lowest first; `lower` is every
 * league below Dragon League 28 and players without a league.
 */
export const LEAGUE_BANDS = {
  lower: null,
  dragon28: 105_000_028,
  dragon29: 105_000_029,
  dragon30: 105_000_030,
  electro31: 105_000_031,
  electro32: 105_000_032,
  electro33: 105_000_033,
  legend3: 105_000_034,
  legend2: 105_000_035,
  legend1: 105_000_036,
} as const;
export type LeagueBand = keyof typeof LEAGUE_BANDS;
export const LEAGUE_BAND_KEYS = Object.keys(LEAGUE_BANDS) as LeagueBand[];

/** The band of a league id: its own, or `lower` (below Dragon League 28, unknown or unranked). */
export function leagueBandOf(leagueId: number | null | undefined): LeagueBand {
  const band = LEAGUE_BAND_KEYS.find((key) => LEAGUE_BANDS[key] === leagueId);
  if (band) return band;
  // A league above Legend I (a new one) counts as Legend I.
  return leagueId && leagueId > LEAGUE_BANDS.legend1 ? 'legend1' : 'lower';
}

/** Starters of the line-up: a CWL war is 15 or 30 a side. */
export const LINEUP_STARTERS = [15, 30] as const;
export type LineupStarters = (typeof LINEUP_STARTERS)[number];
/** Most players of a line-up, starters and reserves together: the members of a clan. */
export const MAX_LINEUP_PLAYERS = 50;
/** Reserves that come with each number of starters by default. */
export const DEFAULT_RESERVES: Readonly<Record<LineupStarters, number>> = { 15: 3, 30: 5 };

/** Most reserves with the given starters (the rest of {@link MAX_LINEUP_PLAYERS}). */
export function maxReserves(starters: LineupStarters): number {
  return MAX_LINEUP_PLAYERS - starters;
}

/** Commendations that can add points besides those of the last CWL, earned in the window of the wars. */
export const GRADED_BONUS_COMMENDATIONS = [
  'champion',
  'perfect',
  'giantSlayer',
  'wall',
  'tireless',
  'present',
  'capitalRaider',
  'donor',
] as const satisfies readonly GradedCommendationType[];
export const SINGLE_BONUS_COMMENDATIONS = ['perfectWar', 'chiefHunter', 'fortress', 'legendTop'] as const satisfies readonly SingleCommendationType[];
export type GradedBonusCommendation = (typeof GRADED_BONUS_COMMENDATIONS)[number];
export type SingleBonusCommendation = (typeof SINGLE_BONUS_COMMENDATIONS)[number];
export type BonusCommendation = GradedBonusCommendation | SingleBonusCommendation;

/** Points of a graded commendation per tier, each medal counted at most `maxCount` times. */
export interface GradedBonus {
  bronze: number;
  silver: number;
  gold: number;
  maxCount: number;
}
/** Points of a one-off commendation, each medal counted at most `maxCount` times. */
export interface SingleBonus {
  points: number;
  maxCount: number;
}

/**
 * Which slots are filled first after the main clan's starters: `mainReserves` (the main clan's
 * reserves, then the overflow clan's starters) or `overflowStarters` (the other way round).
 */
export const OVERFLOW_PRIORITIES = ['mainReserves', 'overflowStarters'] as const;
export type OverflowPriority = (typeof OVERFLOW_PRIORITIES)[number];

/**
 * The line-up of the clan with the `cwlOverflow` role (the second clan of the CWL): it takes the best
 * players left by the main clan's line-up among its own town halls (they may overlap the main clan's).
 */
export interface OverflowLineup {
  enabled: boolean;
  starters: LineupStarters;
  reserves: number;
  /** Town hall levels whose players may take a slot in it (at least one when enabled). */
  townHalls: number[];
  priority: OverflowPriority;
}

export interface SelectionRules {
  /** Size of the main clan's line-up: the first `starters` eligible players start, the next `reserves` are reserves. */
  lineup: { starters: LineupStarters; reserves: number };
  /** Line-up of the overflow clan, filled from the players the main clan's line-up leaves. */
  overflow: OverflowLineup;
  eligibility: {
    /** Town hall levels whose players may take a slot in the main clan's line-up (at least one); they also decide the town hall points. */
    townHalls: number[];
    /** Attacks in the regular wars of the window needed to be eligible; 0: no minimum. */
    minWarAttacks: number;
    /** Only players whose war preference is "in" (an unread preference does not exclude). */
    warPreferenceIn: boolean;
    /** Most league attacks missed in the last CWL to stay eligible; `null`: no limit. */
    maxCwlMissedAttacks: number | null;
  };
  /** Stars and destruction of an attack (regular and league wars): share of the stars, the rest is destruction. */
  attackQuality: { starsShare: number };
  cwl: {
    /** Certezza di Lega (`cwlAllAttacks`). */
    allAttacks: number;
    /** Guerriero / Campione / Leggenda della Lega (`cwlStriker`): only the tier earned counts. */
    striker: Record<CommendationTier, number>;
    /** Stars per attack and destruction of the league attacks. */
    performance: number;
    /** League attacks needed for the performance to count in full (fewer scale it down); 0: never scaled. */
    fullConfidenceAttacks: number;
  };
  /** Commendations earned in the window of the wars, besides those of the last CWL. */
  commendations: Record<GradedBonusCommendation, GradedBonus> & Record<SingleBonusCommendation, SingleBonus>;
  war: {
    points: number;
    /** Days of regular wars counted. */
    windowDays: number;
    /** Share of the quality of the attacks; the rest is the attacks used. */
    qualityShare: number;
    /** Attacks needed for the score to count in full (fewer scale it down); 0: never scaled. */
    fullConfidenceAttacks: number;
  };
  heroes: {
    points: number;
    /** Share of the hero levels; the rest is the equipped equipment. */
    levelsShare: number;
  };
  /** Points to the highest of the town halls picked; only with two or more picked. */
  townHall: { points: number };
  /** Points of each league band, negative ones too (a penalty). */
  league: Record<LeagueBand, number>;
  penalties: {
    /** Points lost for each league attack missed in the last CWL. */
    missedAttack: number;
    /** Most points lost for missed league attacks. */
    missedAttacksMax: number;
    /** Points lost by a new arrival. */
    newcomer: number;
    /** Days in the clans of the alliance below which a player is a new arrival. */
    newcomerDays: number;
    /** Roles penalised as new arrivals (elders and above usually come back after a while). */
    newcomerRoles: ClanRole[];
  };
}

const noBonus = (): GradedBonus => ({ bronze: 0, silver: 0, gold: 0, maxCount: 1 });
const noSingleBonus = (): SingleBonus => ({ points: 0, maxCount: 1 });

/** The original rules of the site (the ranking before the rules could be changed). */
export const DEFAULT_RULES: SelectionRules = {
  lineup: { starters: 15, reserves: DEFAULT_RESERVES[15] },
  overflow: {
    enabled: false,
    starters: 15,
    reserves: DEFAULT_RESERVES[15],
    townHalls: [MAX_TOWN_HALL_LEVEL - 3, MAX_TOWN_HALL_LEVEL - 2],
    priority: 'mainReserves',
  },
  eligibility: { townHalls: [MAX_TOWN_HALL_LEVEL - 1, MAX_TOWN_HALL_LEVEL], minWarAttacks: 0, warPreferenceIn: false, maxCwlMissedAttacks: null },
  attackQuality: { starsShare: 80 },
  cwl: { allAttacks: 5, striker: { bronze: 3, silver: 5, gold: 7 }, performance: 13, fullConfidenceAttacks: 3 },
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
  penalties: { missedAttack: 3, missedAttacksMax: 15, newcomer: 5, newcomerDays: 14, newcomerRoles: ['member'] },
};

/** The town halls picked give points to the highest one only when there are two or more. */
export function townHallCounts(rules: SelectionRules): boolean {
  return rules.eligibility.townHalls.length > 1;
}

/** Highest of the town halls picked; `null` when none is. */
export function topTownHall(rules: SelectionRules): number | null {
  return rules.eligibility.townHalls.length ? Math.max(...rules.eligibility.townHalls) : null;
}

/** Most points of the last CWL: Certezza di Lega, the best tier of `cwlStriker` and the performance. */
export function cwlMaxPoints(rules: SelectionRules): number {
  const { allAttacks, striker, performance } = rules.cwl;
  return allAttacks + Math.max(striker.bronze, striker.silver, striker.gold) + performance;
}

/** Most points of a commendation besides those of the CWL: its best medal, as many times as counted. */
export function bonusMaxPoints(bonus: GradedBonus | SingleBonus): number {
  const best = 'points' in bonus ? bonus.points : Math.max(bonus.bronze, bonus.silver, bonus.gold);
  return Math.max(0, best) * bonus.maxCount;
}

/** Most points of the other commendations. */
export function commendationsMaxPoints(rules: SelectionRules): number {
  return Object.values(rules.commendations).reduce((sum, bonus) => sum + bonusMaxPoints(bonus), 0);
}

/** Most points of the league: its best band (0 when every band takes points away). */
export function leagueMaxPoints(rules: SelectionRules): number {
  return Math.max(0, ...Object.values(rules.league));
}

/** Most points of each part of the score: they must add up to 100 ({@link maxScore}). */
export function maxPointsByPart(rules: SelectionRules) {
  return {
    cwl: cwlMaxPoints(rules),
    commendations: commendationsMaxPoints(rules),
    war: rules.war.points,
    heroes: rules.heroes.points,
    townHall: townHallCounts(rules) ? rules.townHall.points : 0,
    league: leagueMaxPoints(rules),
  };
}

/** Most points a player can get with the rules: the form is valid only at exactly 100. */
export function maxScore(rules: SelectionRules): number {
  return Object.values(maxPointsByPart(rules)).reduce((sum, points) => sum + points, 0);
}

/**
 * The rules of a ranking frozen before they could be changed: the original ones with the town halls
 * that were eligible then (from the lowest eligible to the highest) and the starters of the ranking.
 */
export function legacyRules(minEligibleTownHall: number | null, maxTownHall: number | null, starters: number): SelectionRules {
  const lineup = legacyLineup(starters);
  if (minEligibleTownHall === null || maxTownHall === null) return { ...DEFAULT_RULES, lineup };
  const townHalls: number[] = [];
  for (let level = minEligibleTownHall; level <= maxTownHall; level++) townHalls.push(level);
  return { ...DEFAULT_RULES, lineup, eligibility: { ...DEFAULT_RULES.eligibility, townHalls } };
}

/** The line-up of a ranking frozen before it was part of the rules: 15 + 3 or 30 + 5. */
export function legacyLineup(starters: number): SelectionRules['lineup'] {
  const size: LineupStarters = starters === 30 ? 30 : 15;
  return { starters: size, reserves: DEFAULT_RESERVES[size] };
}
