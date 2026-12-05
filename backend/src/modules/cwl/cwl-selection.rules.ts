import { CommendationTier } from '@/modules/commendations/commendation-rules';
import {
  BonusCommendation,
  cwlMaxPoints,
  GradedBonus,
  leagueBandOf,
  SelectionRules,
  SingleBonus,
  topTownHall,
  townHallCounts,
} from './cwl-selection.config';

/**
 * Ranking used to pick the Clan War League line-up: the best eligible players as starters and the
 * next ones as reserves. Pure functions: the service (`cwl-selection.service.ts`) reads the data, the
 * rules come from administrators and the leader of the main clan (`cwl-selection.config.ts`, the
 * original ones in `DEFAULT_RULES`).
 *
 * Score out of 100 (the most points of the parts add up to 100), minus the penalties, never below 0:
 * - last CWL (in any clan of the alliance): its commendations, `cwlAllAttacks` (Certezza di Lega) and
 *   the tier of `cwlStriker` (Guerriero / Campione / Leggenda di Lega), and the stars per attack and
 *   destruction of its league attacks. Who was not in the last CWL gets these points in the regular
 *   wars instead ({@link warPointsFor}), so can still reach 100;
 * - other commendations earned in the window of the wars (each medal up to a number of times);
 * - regular wars of the window (in any clan of the alliance): quality of the attacks and attacks used;
 * - heroes: hero levels and equipped hero equipment against the highest levels of the game;
 * - town hall: a bonus for the highest of the town halls picked, when two or more are;
 * - league: points of the home village league (negative ones too);
 * - penalties: league attacks missed in the last CWL, new arrivals with the roles picked.
 *
 * On equal score: higher town hall first, then the higher league (`leagueTier`), then the higher role
 * (leader, co-leader, elder, member).
 *
 * Candidates: the current members of every clan of the alliance.
 * Eligible: a town hall picked, the other conditions of the rules met, and not excluded by an
 * administrator. Excluded players keep their place in the ranking but take no slot.
 */

/**
 * Sizes of the line-up an administrator or the leader of the main clan picks for a selection: the
 * starters (a CWL war of 15 or 30 a side) and the reserves that come with them.
 */
export const LINEUP_SIZES = { 15: 3, 30: 5 } as const;
export type LineupSize = keyof typeof LINEUP_SIZES;
export const DEFAULT_LINEUP_SIZE: LineupSize = 15;

export type SelectionStatus = 'starter' | 'reserve' | 'bench' | 'ineligible' | 'excluded';

/** Why a player cannot take a slot (exclusions aside). */
export type IneligibleReason = 'townHall' | 'warAttacks' | 'warPreference' | 'cwlMissed';

export interface WarTotals {
  wars: number;
  attacksUsed: number;
  attacksAvailable: number;
  stars: number;
  totalDestruction: number;
  /** Fewest attacks used in one of the wars (0 to 2; 0 without wars). */
  fewestAttacks: number;
}

/** A player in the last CWL: where, league wars in the line-up, attacks, commendations. */
export interface LastCwl {
  /** Clan of the alliance the player fought the CWL with. */
  clanTag: string;
  wars: number;
  attacks: number;
  stars: number;
  totalDestruction: number;
  allAttacks: boolean;
  striker: CommendationTier | null;
}

export interface Level {
  name: string;
  level: number;
  maxLevel: number;
}

export interface Exclusion {
  reason: string | null;
  /** For every season until an administrator takes the player back; else for this selection only. */
  untilRevoked: boolean;
  excludedBy: string;
  excludedAt: string;
}

/** Home village league (`leagueTier`): the id orders the leagues from lowest to highest. */
export interface League {
  id: number;
  name: string;
  iconUrl: string | null;
}

/** A commendation earned in the window of the wars (period key: one medal per period counts). */
export interface EarnedCommendation {
  type: string;
  tier: CommendationTier | null;
  periodKey: string;
}

export interface SelectionCandidate {
  tag: string;
  name: string;
  /** Clan of the alliance the player is in. */
  clanTag: string;
  role: string | null;
  /** `null` when unknown or unranked. */
  league: League | null;
  townHallLevel: number | null;
  /** War preference of the profile; `null` while never read. */
  warPreference: 'in' | 'out' | null;
  /** Regular wars of the window. */
  war: WarTotals;
  /** `null`: not in the line-up of the last CWL. */
  cwl: LastCwl | null;
  /** Commendations earned in the window of the wars (those of the CWL left aside). */
  commendations: EarnedCommendation[];
  /** Home village heroes and the equipment they wear; `null` while the profile was never read. */
  heroes: Level[] | null;
  equipment: Level[] | null;
  /** When the player (last) joined the clans of the alliance; `null` when unknown. */
  joinedAt: Date | null;
  exclusion: Exclusion | null;
}

/** What the clan looks like, for the parts that compare players. */
export interface SelectionContext {
  now: Date;
  /** Highest level of each home village hero (from the game), for the heroes nobody has yet too. */
  heroMaxLevels: Map<string, number>;
}

export interface ScoreBreakdown {
  cwlCommendations: number;
  cwlPerformance: number;
  /** Other commendations earned in the window of the wars. */
  commendations: number;
  /** Up to the points of the wars, or with the CWL points too for who was not in the last CWL. */
  war: number;
  heroes: number;
  townHall: number;
  /** Negative too, when the league takes points away. */
  league: number;
  /** Negative or 0. */
  missedAttacks: number;
  /** Negative or 0. */
  activity: number;
}

export interface SelectionRow {
  rank: number;
  tag: string;
  name: string;
  clanTag: string;
  role: string | null;
  league: League | null;
  townHallLevel: number | null;
  eligible: boolean;
  status: SelectionStatus;
  /** Why the player cannot take a slot; `null` when eligible (or only excluded). */
  ineligibleReason: IneligibleReason | null;
  score: number;
  breakdown: ScoreBreakdown;
  war: {
    wars: number;
    attacksUsed: number;
    attacksAvailable: number;
    averageStarsPerAttack: number;
    averageDestruction: number;
    /** Most points of the regular wars for this player (more without the last CWL). */
    maxPoints: number;
  };
  /** The last CWL; `null` when not in its line-up. */
  cwl: {
    clanTag: string;
    allAttacks: boolean;
    striker: CommendationTier | null;
    wars: number;
    attacks: number;
    missed: number;
    averageStarsPerAttack: number;
    averageDestruction: number;
  } | null;
  /** Percentages of the highest levels; `null` while the profile was never read. */
  heroes: { levels: number; equipment: number } | null;
  activity: { joinedAt: string | null; newcomer: boolean };
  exclusion: Exclusion | null;
  /**
   * The place the ranking gave, when whoever closed the selection changed it by hand
   * ({@link applyLineup}); `null` otherwise.
   */
  automaticStatus: SelectionStatus | null;
}

const DAY_MS = 86_400_000;
const round = (value: number, decimals = 1) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/** Share of a part that counts with `done` of the `needed` attacks (all of it with `needed` 0). */
function confidence(done: number, needed: number): number {
  return needed > 0 ? Math.min(1, done / needed) : 1;
}

/** Quality of attacks, 0–1: stars per attack and destruction. */
export function attackQuality(stars: number, totalDestruction: number, attacks: number, rules: SelectionRules): number {
  if (!attacks) return 0;
  const starsShare = rules.attackQuality.starsShare / 100;
  return starsShare * (stars / attacks / 3) + (1 - starsShare) * (totalDestruction / attacks / 100);
}

/** Commendations of the last CWL: Certezza di Lega and the tier of `cwlStriker` earned. */
export function cwlCommendationScore(cwl: LastCwl | null, rules: SelectionRules): number {
  if (!cwl) return 0;
  const striker = cwl.striker ? (rules.cwl.striker[cwl.striker] ?? 0) : 0;
  return (cwl.allAttacks ? rules.cwl.allAttacks : 0) + striker;
}

/** League attacks of the last CWL, scaled down below the attacks needed for full confidence. */
export function cwlPerformanceScore(cwl: LastCwl | null, rules: SelectionRules): number {
  if (!cwl?.attacks) return 0;
  const quality = attackQuality(cwl.stars, cwl.totalDestruction, cwl.attacks, rules);
  return rules.cwl.performance * quality * confidence(cwl.attacks, rules.cwl.fullConfidenceAttacks);
}

/** League attacks missed in the last CWL. */
export function missedAttacks(cwl: LastCwl | null): number {
  return cwl ? Math.max(0, cwl.wars - cwl.attacks) : 0;
}

/** Penalty (≤ 0) for the league attacks missed in the last CWL. */
export function missedAttacksPenalty(cwl: LastCwl | null, rules: SelectionRules): number {
  const { missedAttack, missedAttacksMax } = rules.penalties;
  return -Math.min(missedAttacksMax, missedAttacks(cwl) * missedAttack);
}

/** Most points of the regular wars: with the CWL points too for who was not in the last CWL. */
export function warPointsFor(cwl: LastCwl | null, rules: SelectionRules): number {
  return cwl ? rules.war.points : rules.war.points + cwlMaxPoints(rules);
}

/** Regular wars, 0–`maxPoints`. */
export function warScore(war: WarTotals, maxPoints: number, rules: SelectionRules): number {
  if (!war.attacksUsed || !war.attacksAvailable) return 0;
  const quality = attackQuality(war.stars, war.totalDestruction, war.attacksUsed, rules);
  const participation = Math.min(1, war.attacksUsed / war.attacksAvailable);
  const qualityShare = rules.war.qualityShare / 100;
  return (
    maxPoints *
    (qualityShare * quality + (1 - qualityShare) * participation) *
    confidence(war.attacksUsed, rules.war.fullConfidenceAttacks)
  );
}

/**
 * Hero levels against the highest of the game (heroes not unlocked count 0), and equipped
 * equipment against its highest level. `null` when the profile was never read.
 */
export function heroRatios(
  heroes: Level[] | null,
  equipment: Level[] | null,
  heroMaxLevels: Map<string, number>,
): { levels: number; equipment: number } | null {
  if (!heroes) return null;
  const maxTotal = [...heroMaxLevels.values()].reduce((sum, max) => sum + max, 0);
  const levels = heroes.reduce((sum, h) => sum + Math.min(h.level, heroMaxLevels.get(h.name) ?? h.maxLevel), 0);
  const items = (equipment ?? []).filter((e) => e.maxLevel > 0);
  return {
    levels: maxTotal ? Math.min(1, levels / maxTotal) : 0,
    equipment: items.length ? items.reduce((sum, e) => sum + Math.min(1, e.level / e.maxLevel), 0) / items.length : 0,
  };
}

/** Heroes, 0–the points of the heroes. */
export function heroScore(ratios: { levels: number; equipment: number } | null, rules: SelectionRules): number {
  if (!ratios) return 0;
  const levelsShare = rules.heroes.levelsShare / 100;
  return rules.heroes.points * (levelsShare * ratios.levels + (1 - levelsShare) * ratios.equipment);
}

/** Home village league: the points of its band (leagues below Dragon League 28 and no league: `lower`). */
export function leagueScore(league: League | null, rules: SelectionRules): number {
  return rules.league[leagueBandOf(league?.id)];
}

function bonusPoints(bonus: GradedBonus | SingleBonus, tier: CommendationTier | null): number {
  if ('points' in bonus) return bonus.points;
  return tier ? bonus[tier] : 0;
}

/**
 * Other commendations earned in the window of the wars: each medal its points, one per period (the
 * best tier), the best ones of a commendation counted up to its `maxCount`.
 */
export function commendationScore(earned: EarnedCommendation[], rules: SelectionRules): number {
  const byType = new Map<BonusCommendation, Map<string, number>>();
  for (const award of earned) {
    if (!(award.type in rules.commendations)) continue;
    const type = award.type as BonusCommendation;
    const points = bonusPoints(rules.commendations[type], award.tier);
    const periods = byType.get(type) ?? new Map<string, number>();
    periods.set(award.periodKey, Math.max(periods.get(award.periodKey) ?? 0, points));
    byType.set(type, periods);
  }
  let total = 0;
  for (const [type, periods] of byType) {
    const best = [...periods.values()].sort((a, b) => b - a).slice(0, rules.commendations[type].maxCount);
    total += best.reduce((sum, points) => sum + points, 0);
  }
  return total;
}

/** A player with one of the roles picked, in the clans of the alliance for fewer days than the rules say. */
export function isNewcomer(c: SelectionCandidate, now: Date, rules: SelectionRules): boolean {
  const { newcomerRoles, newcomerDays } = rules.penalties;
  if (!c.role || !(newcomerRoles as string[]).includes(c.role)) return false;
  return !!c.joinedAt && now.getTime() - c.joinedAt.getTime() < newcomerDays * DAY_MS;
}

/** Why a candidate cannot take a slot; `null` when eligible (exclusions aside). */
export function ineligibleReason(c: SelectionCandidate, rules: SelectionRules): IneligibleReason | null {
  const { townHalls, minWarAttacks, warPreferenceIn, maxCwlMissedAttacks } = rules.eligibility;
  if (c.townHallLevel === null || !townHalls.includes(c.townHallLevel)) return 'townHall';
  // At least `minWarAttacks` in every regular war of the window played (and at least one war played).
  if (minWarAttacks > 0 && (c.war.wars === 0 || c.war.fewestAttacks < minWarAttacks)) return 'warAttacks';
  if (warPreferenceIn && c.warPreference === 'out') return 'warPreference';
  if (maxCwlMissedAttacks !== null && missedAttacks(c.cwl) > maxCwlMissedAttacks) return 'cwlMissed';
  return null;
}

/** The parts of the score of a candidate. */
export function scoreBreakdown(c: SelectionCandidate, context: SelectionContext, rules: SelectionRules): ScoreBreakdown {
  const top = topTownHall(rules);
  return {
    cwlCommendations: cwlCommendationScore(c.cwl, rules),
    cwlPerformance: cwlPerformanceScore(c.cwl, rules),
    commendations: commendationScore(c.commendations, rules),
    war: warScore(c.war, warPointsFor(c.cwl, rules), rules),
    heroes: heroScore(heroRatios(c.heroes, c.equipment, context.heroMaxLevels), rules),
    townHall: townHallCounts(rules) && c.townHallLevel === top ? rules.townHall.points : 0,
    league: leagueScore(c.league, rules),
    missedAttacks: missedAttacksPenalty(c.cwl, rules),
    activity: isNewcomer(c, context.now, rules) ? -rules.penalties.newcomer : 0,
  };
}

/** Order of the clan roles on equal score, town hall and league (`admin` is the elder); unknown last. */
export const ROLE_ORDER: readonly string[] = ['leader', 'coLeader', 'admin', 'member'];

function roleRank(role: string | null): number {
  const index = role ? ROLE_ORDER.indexOf(role) : -1;
  return index === -1 ? ROLE_ORDER.length : index;
}

/**
 * Ranks the candidates: eligible players first, by score, then town hall, then league, then role
 * (leader, co-leader, elder, member), then name; the first `size` not excluded are starters (15 by
 * default, or 30), the next ones reserves ({@link LINEUP_SIZES}).
 */
export function rankCandidates(
  candidates: SelectionCandidate[],
  context: SelectionContext,
  rules: SelectionRules,
  size: LineupSize = DEFAULT_LINEUP_SIZE,
): SelectionRow[] {
  const starters = size;
  const reserves = LINEUP_SIZES[size];
  const scored = candidates.map((c) => {
    const breakdown = scoreBreakdown(c, context, rules);
    const total = Object.values(breakdown).reduce((sum, part) => sum + part, 0);
    return { candidate: c, reason: ineligibleReason(c, rules), breakdown, score: Math.max(0, Math.min(100, total)) };
  });
  scored.sort(
    (a, b) =>
      Number(!b.reason) - Number(!a.reason) ||
      b.score - a.score ||
      (b.candidate.townHallLevel ?? 0) - (a.candidate.townHallLevel ?? 0) ||
      (b.candidate.league?.id ?? 0) - (a.candidate.league?.id ?? 0) ||
      roleRank(a.candidate.role) - roleRank(b.candidate.role) ||
      a.candidate.name.localeCompare(b.candidate.name),
  );
  let slotsTaken = 0;
  return scored.map(({ candidate: c, reason, breakdown, score }, index): SelectionRow => {
    let status: SelectionStatus;
    if (c.exclusion) status = 'excluded';
    else if (reason) status = 'ineligible';
    else {
      slotsTaken += 1;
      status = slotsTaken <= starters ? 'starter' : slotsTaken <= starters + reserves ? 'reserve' : 'bench';
    }
    const ratios = heroRatios(c.heroes, c.equipment, context.heroMaxLevels);
    return {
      rank: index + 1,
      tag: c.tag,
      name: c.name,
      clanTag: c.clanTag,
      role: c.role,
      league: c.league,
      townHallLevel: c.townHallLevel,
      eligible: !reason && !c.exclusion,
      status,
      ineligibleReason: reason,
      score: round(score),
      breakdown: {
        cwlCommendations: round(breakdown.cwlCommendations),
        cwlPerformance: round(breakdown.cwlPerformance),
        commendations: round(breakdown.commendations),
        war: round(breakdown.war),
        heroes: round(breakdown.heroes),
        townHall: round(breakdown.townHall),
        league: round(breakdown.league),
        missedAttacks: round(breakdown.missedAttacks),
        activity: round(breakdown.activity),
      },
      war: {
        wars: c.war.wars,
        attacksUsed: c.war.attacksUsed,
        attacksAvailable: c.war.attacksAvailable,
        averageStarsPerAttack: c.war.attacksUsed ? round(c.war.stars / c.war.attacksUsed, 2) : 0,
        averageDestruction: c.war.attacksUsed ? round(c.war.totalDestruction / c.war.attacksUsed) : 0,
        maxPoints: warPointsFor(c.cwl, rules),
      },
      cwl: c.cwl
        ? {
            clanTag: c.cwl.clanTag,
            allAttacks: c.cwl.allAttacks,
            striker: c.cwl.striker,
            wars: c.cwl.wars,
            attacks: c.cwl.attacks,
            missed: missedAttacks(c.cwl),
            averageStarsPerAttack: c.cwl.attacks ? round(c.cwl.stars / c.cwl.attacks, 2) : 0,
            averageDestruction: c.cwl.attacks ? round(c.cwl.totalDestruction / c.cwl.attacks) : 0,
          }
        : null,
      heroes: ratios ? { levels: round(ratios.levels * 100), equipment: round(ratios.equipment * 100) } : null,
      activity: { joinedAt: c.joinedAt?.toISOString() ?? null, newcomer: isNewcomer(c, context.now, rules) },
      exclusion: c.exclusion,
      automaticStatus: null,
    };
  });
}

/** Starters and reserves picked by hand at the closing of a selection (player tags). */
export interface ManualLineup {
  starters: string[];
  reserves: string[];
}

/** Statuses that take or may take a slot: the only ones a manual line-up moves between. */
const SLOT_STATUSES: readonly SelectionStatus[] = ['starter', 'reserve', 'bench'];

/**
 * The ranking with the line-up picked by hand: the given players become starters and reserves, the
 * other eligible players go to the bench; ranks and scores do not change, and every moved row keeps
 * the place the ranking gave it in `automaticStatus`. `null` when the line-up is not valid: starters
 * not as many as the size picked for the selection (`size`: 15 or 30, {@link LINEUP_SIZES}), a player
 * listed twice, or a player who is not in the ranking or not eligible (town hall too low, excluded).
 * Reserves are as many as wanted, none too.
 */
export function applyLineup(rows: SelectionRow[], lineup: ManualLineup, size: LineupSize = DEFAULT_LINEUP_SIZE): SelectionRow[] | null {
  const { starters, reserves } = lineup;
  if (starters.length !== size) return null;
  const picked = new Map<string, SelectionStatus>([
    ...starters.map((tag) => [tag, 'starter'] as const),
    ...reserves.map((tag) => [tag, 'reserve'] as const),
  ]);
  if (picked.size !== starters.length + reserves.length) return null;
  const eligible = new Set(rows.filter((r) => SLOT_STATUSES.includes(r.status)).map((r) => r.tag));
  if ([...picked.keys()].some((tag) => !eligible.has(tag))) return null;
  return rows.map((row) => {
    if (!eligible.has(row.tag)) return row;
    const status = picked.get(row.tag) ?? 'bench';
    return status === row.status ? row : { ...row, status, automaticStatus: row.status };
  });
}
