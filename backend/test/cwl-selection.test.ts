import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as me } from '@/app/api/v1/auth/me/route';
import { POST as closeRoute } from '@/app/api/v1/cwl/selection/[season]/close/route';
import { POST as reopenRoute } from '@/app/api/v1/cwl/selection/[season]/reopen/route';
import { DELETE as readmit, PUT as exclude } from '@/app/api/v1/cwl/selection/exclusions/[tag]/route';
import { GET as selectionPlayers } from '@/app/api/v1/cwl/selection/players/route';
import { GET as getSelection } from '@/app/api/v1/cwl/selection/route';
import { POST as previewRules } from '@/app/api/v1/cwl/selection/rules/preview/route';
import { GET as getRules, PUT as putRules } from '@/app/api/v1/cwl/selection/rules/route';
import { AnnouncementModel } from '@/modules/announcements/announcement.model';
import { updateAnnouncementSettings } from '@/modules/announcements/announcement-settings.service';
import { CwlExclusionModel } from '@/modules/cwl/cwl-exclusion.model';
import { CwlSelectionModel } from '@/modules/cwl/cwl-selection.model';
import {
  closeSelection,
  ensureOpenSelection,
  excludePlayer,
  getCwlSelection,
  nextSeason,
  previewRanking,
  seasonOf,
  syncCwlSelections,
} from '@/modules/cwl/cwl-selection.service';
import { signAccessToken } from '@/lib/auth/tokens';
import { UserRole } from '@/lib/auth/user-role';
import { allianceChiefTags, allianceLeaderTags, resetClanAccessCache } from '@/modules/access/clan-access.service';
import { ClanRosterModel } from '@/modules/access/clan-roster.model';
import { UserModel } from '@/modules/auth/user.model';
import { CommendationAwardModel } from '@/modules/commendations/commendation-award.model';
import { syncMembers } from '@/modules/commendations/commendation-sync.service';
import { COMMENDATION_IDS } from '@/modules/commendations/commendation-rules';
import { PlayerModel } from '@/modules/commendations/player.model';
import { PROFILE_RETRY_MS, PROFILE_TTL_MS, PROFILES_PER_RUN, syncPlayerProfiles } from '@/modules/commendations/player-profile-sync.service';
import {
  applyLineup,
  commendationScore,
  cwlCommendationScore,
  cwlPerformanceScore,
  heroRatios,
  heroScore,
  ineligibleReason,
  leagueScore,
  LastCwl,
  missedAttacksPenalty,
  rankCandidates,
  SelectionCandidate,
  SelectionContext,
  warPointsFor,
  warScore,
} from '@/modules/cwl/cwl-selection.rules';
import { DEFAULT_RULES, maxScore, SelectionRules } from '@/modules/cwl/cwl-selection.config';
import { CwlSelectionRulesModel } from '@/modules/cwl/cwl-selection-rules.model';
import { migrateLineupIntoRules } from '@/modules/cwl/cwl-selection-rules.service';
import { CwlSeasonModel } from '@/modules/cwl/cwl.model';
import { syncWars } from '@/modules/wars/war-sync.service';
import { mockCocApi } from './coc-mock';
import { call, cocWar, seedAllianceRosters } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DAY = 86_400_000;
const NOW = new Date('2026-11-14T12:00:00Z');
const NERA = '#2J8JVVCLC';
const ROSSA = '#2JU8RPR2G';
const NO_WAR = { wars: 0, attacksUsed: 0, attacksAvailable: 0, stars: 0, totalDestruction: 0, fewestAttacks: 0 };
const FLAWLESS_WAR = { wars: 4, attacksUsed: 8, attacksAvailable: 8, stars: 24, totalDestruction: 800, fewestAttacks: 2 };
const CONTEXT: SelectionContext = { now: NOW, heroMaxLevels: new Map() };

/** The original rules with other values (`eligibility.townHalls` of the players of these tests: 16 and 17). */
function rulesWith(overrides: { [K in keyof SelectionRules]?: Partial<SelectionRules[K]> } = {}): SelectionRules {
  const rules = structuredClone(DEFAULT_RULES);
  rules.eligibility.townHalls = [16, 17];
  for (const [key, value] of Object.entries(overrides)) Object.assign(rules[key as keyof SelectionRules], value);
  return rules;
}
const RULES = rulesWith();

// The players of these tests have town halls 16 and 17: those are the eligible ones.
beforeEach(async () => {
  await CwlSelectionRulesModel.create({ rules: RULES, updatedBy: 'test' });
});

function lastCwl(overrides: Partial<LastCwl> = {}): LastCwl {
  return { clanTag: NERA, wars: 7, attacks: 7, stars: 21, totalDestruction: 700, allAttacks: true, striker: 'gold', ...overrides };
}

function candidate(tag: string, townHallLevel: number | null, overrides: Partial<SelectionCandidate> = {}): SelectionCandidate {
  return {
    tag,
    name: tag,
    clanTag: NERA,
    role: 'member',
    league: null,
    townHallLevel,
    warPreference: null,
    war: NO_WAR,
    cwl: null,
    commendations: [],
    heroes: null,
    equipment: null,
    joinedAt: null,
    exclusion: null,
    ...overrides,
  };
}

/** A user created straight in the database and its access token. */
async function register(username: string, playerTags: string[] = [], roles: UserRole[] = [UserRole.USER]) {
  const user = await UserModel.create({
    email: `${username}@x.io`,
    username,
    usernameKey: username,
    passwordHash: 'x',
    roles,
    playerTags,
  });
  return (await signAccessToken({ sub: user._id.toString(), roles })).token;
}

const admin = () => register('boss', [], [UserRole.USER, UserRole.ADMIN]);

const MAXED_HEROES = { heroes: [{ name: 'Barbarian King', level: 100, maxLevel: 100 }], equipment: [{ name: 'Rage Vial', level: 18, maxLevel: 18 }] };

describe('CWL line-up scores', () => {
  it('starts from the original rules, whose most points add up to 100', () => {
    expect(maxScore(DEFAULT_RULES)).toBe(100);
    expect(DEFAULT_RULES.eligibility.townHalls).toEqual([18, 19]);
    // With one town hall only, its points leave the total: the rules must give them elsewhere.
    expect(maxScore({ ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, townHalls: [19] } })).toBe(90);
    // The best band of the league counts; all negative: none.
    expect(maxScore(rulesWith({ league: { legend1: 8 } }))).toBe(103);
    const negative = Object.fromEntries(Object.keys(DEFAULT_RULES.league).map((band) => [band, -2]));
    expect(maxScore(rulesWith({ league: negative }))).toBe(95);
    // A commendation counts its best medal as many times as allowed.
    expect(
      maxScore(rulesWith({ commendations: { ...DEFAULT_RULES.commendations, perfectWar: { points: 2, maxCount: 3 }, donor: { bronze: 1, silver: 2, gold: 4, maxCount: 2 } } })),
    ).toBe(114);
  });

  it('gives the points of the CWL commendations as the rules say: Certezza and the tier earned', () => {
    expect(cwlCommendationScore(lastCwl(), RULES)).toBe(12);
    expect(cwlCommendationScore(null, RULES)).toBe(0);
    const tier = (striker: LastCwl['striker']) => cwlCommendationScore(lastCwl({ allAttacks: false, striker }), RULES);
    expect([tier('gold'), tier('silver'), tier('bronze'), tier(null)]).toEqual([7, 5, 3, 0]);
    expect(cwlCommendationScore(lastCwl({ striker: null }), RULES)).toBe(5);
    const custom = rulesWith({ cwl: { allAttacks: 2, striker: { bronze: 1, silver: 4, gold: 10 } } });
    expect(cwlCommendationScore(lastCwl(), custom)).toBe(12);
    expect(cwlCommendationScore(lastCwl({ allAttacks: false, striker: 'silver' }), custom)).toBe(4);
  });

  it('scales the CWL performance down below the attacks needed, unless that is 0', () => {
    expect(cwlPerformanceScore(lastCwl(), RULES)).toBeCloseTo(13);
    expect(cwlPerformanceScore(lastCwl({ stars: 7, totalDestruction: 350 }), RULES)).toBeLessThan(13 / 2);
    expect(cwlPerformanceScore(lastCwl({ attacks: 1, stars: 3, totalDestruction: 100 }), RULES)).toBeCloseTo(13 / 3);
    expect(cwlPerformanceScore(lastCwl({ attacks: 1, stars: 3, totalDestruction: 100 }), rulesWith({ cwl: { fullConfidenceAttacks: 0 } }))).toBeCloseTo(13);
    expect(cwlPerformanceScore(null, RULES)).toBe(0);
  });

  it('weighs stars and destruction of an attack as the rules say', () => {
    // 2 stars and 100%: 80% stars → 0.8 × 2/3 + 0.2 × 1.
    const twoStars = lastCwl({ attacks: 7, stars: 14, totalDestruction: 700 });
    expect(cwlPerformanceScore(twoStars, RULES)).toBeCloseTo(13 * (0.8 * (2 / 3) + 0.2));
    expect(cwlPerformanceScore(twoStars, rulesWith({ attackQuality: { starsShare: 100 } }))).toBeCloseTo(13 * (2 / 3));
    expect(cwlPerformanceScore(twoStars, rulesWith({ attackQuality: { starsShare: 0 } }))).toBeCloseTo(13);
  });

  it('penalises the league attacks missed in the last CWL, up to the cap', () => {
    expect(missedAttacksPenalty(lastCwl(), RULES)).toBeCloseTo(0);
    expect(missedAttacksPenalty(lastCwl({ attacks: 5 }), RULES)).toBe(-6);
    expect(missedAttacksPenalty(lastCwl({ attacks: 0 }), RULES)).toBe(-15);
    expect(missedAttacksPenalty(lastCwl({ attacks: 5 }), rulesWith({ penalties: { missedAttack: 4, missedAttacksMax: 6 } }))).toBe(-6);
    expect(missedAttacksPenalty(lastCwl({ attacks: 6 }), rulesWith({ penalties: { missedAttack: 4, missedAttacksMax: 6 } }))).toBe(-4);
    expect(missedAttacksPenalty(null, RULES)).toBeCloseTo(0);
  });

  it('gives the CWL points to the regular wars of who was not in the last CWL', () => {
    expect(warPointsFor(lastCwl(), RULES)).toBe(40);
    expect(warPointsFor(null, RULES)).toBe(65);
    expect(warPointsFor(null, rulesWith({ cwl: { performance: 3 }, war: { points: 50 } }))).toBe(65);
    expect(warScore(NO_WAR, 40, RULES)).toBe(0);
    expect(warScore(FLAWLESS_WAR, 40, RULES)).toBeCloseTo(40);
    expect(warScore(FLAWLESS_WAR, 65, RULES)).toBeCloseTo(65);
    expect(warScore({ ...FLAWLESS_WAR, attacksAvailable: 16 }, 40, RULES)).toBeLessThan(warScore(FLAWLESS_WAR, 40, RULES));
    expect(warScore({ ...FLAWLESS_WAR, stars: 16 }, 40, RULES)).toBeLessThan(warScore(FLAWLESS_WAR, 40, RULES));
    expect(warScore({ wars: 1, attacksUsed: 2, attacksAvailable: 2, stars: 6, totalDestruction: 200, fewestAttacks: 2 }, 40, RULES)).toBeCloseTo(10);
  });

  it('splits the wars between quality and attacks used, and scales them down as the rules say', () => {
    const half = { wars: 4, attacksUsed: 4, attacksAvailable: 8, stars: 12, totalDestruction: 400, fewestAttacks: 1 };
    // 75% quality (perfect) + 25% attacks used (half), with 4 of 8 attacks needed.
    expect(warScore(half, 40, RULES)).toBeCloseTo(40 * (0.75 + 0.25 * 0.5) * 0.5);
    expect(warScore(half, 40, rulesWith({ war: { qualityShare: 100 } }))).toBeCloseTo(40 * 0.5);
    expect(warScore(half, 40, rulesWith({ war: { fullConfidenceAttacks: 0 } }))).toBeCloseTo(40 * (0.75 + 0.125));
    expect(warScore(half, 40, rulesWith({ war: { fullConfidenceAttacks: 4 } }))).toBeCloseTo(40 * (0.75 + 0.125));
  });

  it('lets a perfect player reach 100, with or without the last CWL', () => {
    const maxLevels = new Map([['Barbarian King', 100]]);
    const league = { id: 105_000_036, name: 'Legend I', iconUrl: null };
    const rows = rankCandidates(
      [
        candidate('#CWL', 17, { cwl: lastCwl(), war: FLAWLESS_WAR, league, ...MAXED_HEROES }),
        candidate('#NOCWL', 17, { war: FLAWLESS_WAR, league, ...MAXED_HEROES }),
      ],
      { ...CONTEXT, heroMaxLevels: maxLevels },
      RULES,
    );
    expect(rows.map((r) => r.score)).toEqual([100, 100]);
    expect(rows.find((r) => r.tag === '#NOCWL')).toMatchObject({ cwl: null, war: { maxPoints: 65 }, breakdown: { war: 65, cwlCommendations: 0 } });
  });

  it('gives each league the points of the rules, negative ones too', () => {
    const league = (id: number, rules = RULES) => leagueScore({ id, name: `${id}`, iconUrl: null }, rules);
    expect(leagueScore(null, RULES)).toBe(0);
    expect(league(105_000_000)).toBe(0); // Unranked
    expect(league(105_000_030)).toBe(0); // Dragon League 30
    expect(league(105_000_031)).toBe(1); // Electro League 31
    expect(league(105_000_032)).toBe(2);
    expect(league(105_000_033)).toBe(3);
    expect(league(105_000_034)).toBe(4); // Legend III
    expect(league(105_000_035)).toBe(5); // Legend II
    expect(league(105_000_036)).toBe(5); // Legend I
    const custom = rulesWith({ league: { lower: -5, dragon28: -2, dragon29: 1, legend1: 6 } });
    expect(league(105_000_020, custom)).toBe(-5);
    expect(leagueScore(null, custom)).toBe(-5);
    expect(league(105_000_028, custom)).toBe(-2);
    expect(league(105_000_029, custom)).toBe(1);
    expect(league(105_000_036, custom)).toBe(6);
    // A league above Legend I (added by the game) counts as Legend I.
    expect(league(105_000_037, custom)).toBe(6);
  });

  it('compares heroes and equipment with the highest levels of the game, split as the rules say', () => {
    const maxLevels = new Map([
      ['Barbarian King', 100],
      ['Archer Queen', 100],
    ]);
    expect(heroRatios(null, null, maxLevels)).toBeNull();
    expect(heroScore(null, RULES)).toBe(0);
    const maxed = heroRatios(
      [
        { name: 'Barbarian King', level: 100, maxLevel: 100 },
        { name: 'Archer Queen', level: 100, maxLevel: 100 },
      ],
      [{ name: 'Giant Gauntlet', level: 27, maxLevel: 27 }],
      maxLevels,
    );
    expect(maxed).toEqual({ levels: 1, equipment: 1 });
    expect(heroScore(maxed, RULES)).toBeCloseTo(20);
    // A hero not unlocked counts 0; half-levelled equipment counts half.
    const partial = heroRatios([{ name: 'Barbarian King', level: 50, maxLevel: 100 }], [{ name: 'Rage Vial', level: 9, maxLevel: 18 }], maxLevels);
    expect(partial).toEqual({ levels: 0.25, equipment: 0.5 });
    expect(heroScore(partial, rulesWith({ heroes: { points: 30, levelsShare: 50 } }))).toBeCloseTo(30 * (0.5 * 0.25 + 0.5 * 0.5));
  });

  it('counts the other commendations: one medal per period, the best ones up to the most allowed', () => {
    const rules = rulesWith({
      commendations: {
        ...DEFAULT_RULES.commendations,
        perfectWar: { points: 2, maxCount: 2 },
        donor: { bronze: 1, silver: 2, gold: 3, maxCount: 1 },
      },
    });
    const earned = [
      { type: 'perfectWar', tier: null, periodKey: 'war:1' },
      { type: 'perfectWar', tier: null, periodKey: 'war:2' },
      { type: 'perfectWar', tier: null, periodKey: 'war:3' },
      // Donor tiers go up during a season: only the best of the period counts.
      { type: 'donor', tier: 'bronze' as const, periodKey: 'donations:2026-10' },
      { type: 'donor', tier: 'silver' as const, periodKey: 'donations:2026-10' },
      // Commendations without points, or of the CWL, add nothing here.
      { type: 'fortress', tier: null, periodKey: 'war:1' },
      { type: 'cwlStriker', tier: 'gold' as const, periodKey: 'cwl:2026-10' },
    ];
    expect(commendationScore(earned, rules)).toBe(2 * 2 + 2);
    expect(commendationScore(earned, RULES)).toBe(0);
  });

  it('gives the town hall points to the highest town hall picked, only with two or more picked', () => {
    const rows = rankCandidates([candidate('#TOP', 17), candidate('#LOW', 16)], CONTEXT, RULES);
    const byTag = new Map(rows.map((r) => [r.tag, r]));
    expect(byTag.get('#TOP')!.breakdown.townHall).toBe(10);
    expect(byTag.get('#LOW')!.breakdown.townHall).toBe(0);
    const single = rankCandidates([candidate('#TOP', 17)], CONTEXT, rulesWith({ eligibility: { townHalls: [17] } }));
    expect(single[0]!.breakdown.townHall).toBe(0);
    // The highest picked, not the highest of the clans.
    const picked = rankCandidates([candidate('#MAX', 18), candidate('#TOP', 17)], CONTEXT, RULES);
    expect(picked.find((r) => r.tag === '#MAX')).toMatchObject({ status: 'ineligible', ineligibleReason: 'townHall', breakdown: { townHall: 0 } });
    expect(picked.find((r) => r.tag === '#TOP')!.breakdown.townHall).toBe(10);
  });

  it('penalises new arrivals with the roles and days of the rules', () => {
    const recently = new Date(NOW.getTime() - 3 * DAY);
    const candidates = [
      candidate('#NEW', 17, { joinedAt: recently }),
      candidate('#OLD', 17, { joinedAt: new Date(NOW.getTime() - 100 * DAY) }),
      // Elders and above who come back are not new.
      candidate('#CO', 17, { role: 'coLeader', joinedAt: recently }),
      candidate('#ELD', 17, { role: 'admin', joinedAt: recently }),
    ];
    const byTag = new Map(rankCandidates(candidates, CONTEXT, RULES).map((r) => [r.tag, r]));
    expect(byTag.get('#NEW')!.activity).toMatchObject({ newcomer: true });
    expect(byTag.get('#NEW')!.breakdown.activity).toBe(-5);
    expect(byTag.get('#OLD')!.breakdown.activity).toBe(0);
    for (const tag of ['#CO', '#ELD']) {
      expect(byTag.get(tag)!.activity).toMatchObject({ newcomer: false });
      expect(byTag.get(tag)!.breakdown.activity).toBe(0);
    }
    const custom = rulesWith({ penalties: { newcomer: 8, newcomerDays: 2, newcomerRoles: ['member', 'admin'] } });
    const customByTag = new Map(
      rankCandidates([...candidates, candidate('#ELD1', 17, { role: 'admin', joinedAt: new Date(NOW.getTime() - DAY) })], CONTEXT, custom).map((r) => [
        r.tag,
        r,
      ]),
    );
    // 3 days ago is no longer new with 2 days; an elder of yesterday is.
    expect(customByTag.get('#NEW')!.breakdown.activity).toBe(0);
    expect(customByTag.get('#ELD1')!.breakdown.activity).toBe(-8);
  });

  it('makes eligible only the players who meet every condition of the rules', () => {
    const rules = rulesWith({ eligibility: { townHalls: [16, 17], minWarAttacks: 2, warPreferenceIn: true, maxCwlMissedAttacks: 1 } });
    const fine = { war: FLAWLESS_WAR, warPreference: 'in' as const, cwl: lastCwl({ attacks: 6 }) };
    expect(ineligibleReason(candidate('#OK', 17, fine), rules)).toBeNull();
    expect(ineligibleReason(candidate('#TH', 15, fine), rules)).toBe('townHall');
    expect(ineligibleReason(candidate('#NOTH', null, fine), rules)).toBe('townHall');
    // Both attacks in every war played: one war with a single attack is enough to miss it.
    expect(ineligibleReason(candidate('#FEW', 17, { ...fine, war: { ...FLAWLESS_WAR, attacksUsed: 7, fewestAttacks: 1 } }), rules)).toBe('warAttacks');
    // No war played in the window: nothing to show.
    expect(ineligibleReason(candidate('#NOWAR', 17, { ...fine, war: NO_WAR }), rules)).toBe('warAttacks');
    // At least one attack per war: a war with one attack passes, a war without any does not.
    const one = rulesWith({ eligibility: { ...rules.eligibility, minWarAttacks: 1 } });
    expect(ineligibleReason(candidate('#ONE', 17, { ...fine, war: { ...FLAWLESS_WAR, attacksUsed: 5, fewestAttacks: 1 } }), one)).toBeNull();
    expect(ineligibleReason(candidate('#ZERO', 17, { ...fine, war: { ...FLAWLESS_WAR, attacksUsed: 6, fewestAttacks: 0 } }), one)).toBe('warAttacks');
    expect(ineligibleReason(candidate('#OUT', 17, { ...fine, warPreference: 'out' }), rules)).toBe('warPreference');
    // A preference never read does not exclude.
    expect(ineligibleReason(candidate('#UNREAD', 17, { ...fine, warPreference: null }), rules)).toBeNull();
    expect(ineligibleReason(candidate('#MISS', 17, { ...fine, cwl: lastCwl({ attacks: 5 }) }), rules)).toBe('cwlMissed');
    // Not in the last CWL: nothing missed.
    expect(ineligibleReason(candidate('#NOCWL', 17, { ...fine, cwl: null }), rules)).toBeNull();
    // The original rules ask for none of these.
    expect(ineligibleReason(candidate('#OUT', 17, { warPreference: 'out', cwl: lastCwl({ attacks: 0 }) }), RULES)).toBeNull();
  });

  it('breaks an exact tie with the league, then the role', () => {
    const league = (id: number) => ({ id, name: `League ${id}`, iconUrl: null });
    const rows = rankCandidates(
      [
        candidate('#AAA', 17, { name: 'Aaron', role: 'leader', league: league(105000010) }),
        candidate('#BBB', 17, { name: 'Bea', role: 'member', league: league(105000020) }),
        candidate('#CCC', 17, { name: 'Cleo', role: 'coLeader', league: null }),
        candidate('#DDD', 17, { name: 'Dan', role: 'member', league: league(105000010) }),
        // A higher score still comes first, whatever the league.
        candidate('#FFF', 17, { name: 'Finn', role: 'member', league: null, war: FLAWLESS_WAR }),
      ],
      CONTEXT,
      RULES,
    );
    // Leagues first (higher id first, unknown last), then the role among equal leagues.
    expect(rows.map((r) => r.tag)).toEqual(['#FFF', '#BBB', '#AAA', '#DDD', '#CCC']);
    expect(rows[1]!.league).toEqual(league(105000020));
  });

  it('breaks an exact tie with the role: leader, co-leader, elder, member', () => {
    const rows = rankCandidates(
      [
        candidate('#AAA', 17, { name: 'Aaron', role: 'member' }),
        candidate('#BBB', 17, { name: 'Bea', role: 'admin' }),
        candidate('#CCC', 17, { name: 'Cleo', role: 'leader' }),
        candidate('#DDD', 17, { name: 'Dan', role: 'coLeader' }),
        candidate('#EEE', 17, { name: 'Eve', role: null }),
        // A higher score still comes first, whatever the role.
        candidate('#FFF', 17, { name: 'Finn', role: 'member', war: FLAWLESS_WAR }),
      ],
      CONTEXT,
      RULES,
    );
    expect(rows.map((r) => r.tag)).toEqual(['#FFF', '#CCC', '#DDD', '#BBB', '#AAA', '#EEE']);
  });

  it('picks 15 starters and 3 reserves among the highest town halls, skipping the excluded players', () => {
    const exclusion = { reason: 'Away', untilRevoked: false, excludedBy: 'boss', excludedAt: NOW.toISOString() };
    const candidates = [
      candidate('#OLD', 15, { cwl: lastCwl(), war: FLAWLESS_WAR }),
      candidate('#BEST', 17, { cwl: lastCwl(), war: FLAWLESS_WAR, exclusion }),
      ...Array.from({ length: 20 }, (_, i) =>
        candidate(`#P${String(i).padStart(2, '0')}`, i % 2 ? 17 : 16, {
          war: { wars: 2, attacksUsed: 4, attacksAvailable: 4, stars: Math.min(12, i), totalDestruction: 300, fewestAttacks: 2 },
        }),
      ),
      candidate('#NOTH', null),
    ];
    const rows = rankCandidates(candidates, CONTEXT, RULES);
    expect(rows.map((r) => r.rank)).toEqual(rows.map((_, i) => i + 1));
    // The excluded player keeps its place (first) but takes no slot.
    expect(rows[0]).toMatchObject({ tag: '#BEST', status: 'excluded', eligible: false, exclusion });
    expect(rows.filter((r) => r.status === 'starter')).toHaveLength(15);
    expect(rows.filter((r) => r.status === 'reserve')).toHaveLength(3);
    expect(rows.filter((r) => r.status === 'bench')).toHaveLength(2);
    expect(rows.slice(-2).map((r) => [r.tag, r.status])).toEqual([
      ['#OLD', 'ineligible'],
      ['#NOTH', 'ineligible'],
    ]);
    const scores = rows.slice(0, -2).map((r) => r.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });
});

describe('size of the line-up', () => {
  it('takes as many starters and reserves as the rules say, none too', () => {
    const candidates = Array.from({ length: 60 }, (_, i) => candidate(`#S${String(i).padStart(2, '0')}`, 17));
    const counts = (lineup: SelectionRules['lineup']) => {
      const list = rankCandidates(candidates, CONTEXT, rulesWith({ lineup })).map((r) => r.status);
      return [list.filter((s) => s === 'starter').length, list.filter((s) => s === 'reserve').length];
    };
    expect(counts({ starters: 15, reserves: 3 })).toEqual([15, 3]);
    expect(counts({ starters: 30, reserves: 5 })).toEqual([30, 5]);
    expect(counts({ starters: 15, reserves: 0 })).toEqual([15, 0]);
    expect(counts({ starters: 15, reserves: 35 })).toEqual([15, 35]);
    expect(counts({ starters: 30, reserves: 20 })).toEqual([30, 20]);
  });
});

describe('line-up picked by hand', () => {
  const rows = rankCandidates(
    [
      ...Array.from({ length: 19 }, (_, i) => candidate(`#P${String(i).padStart(2, '0')}`, 17, { war: { ...FLAWLESS_WAR, stars: 24 - i } })),
      candidate('#LOW', 15),
      candidate('#OUT', 17, { exclusion: { reason: null, untilRevoked: false, excludedBy: 'x', excludedAt: NOW.toISOString() } }),
    ],
    CONTEXT,
    RULES,
  );
  const tags = (status: string) => rows.filter((r) => r.status === status).map((r) => r.tag);

  it('moves players between starters, reserves and bench, keeping ranks and the ranking\'s place', () => {
    const starters = tags('starter');
    const moved = applyLineup(rows, { starters: [...starters.slice(1), '#P18'], reserves: [starters[0]!] }, 15)!;
    const row = (tag: string) => moved.find((r) => r.tag === tag)!;
    expect(row('#P18')).toMatchObject({ status: 'starter', automaticStatus: 'bench' });
    expect(row(starters[0]!)).toMatchObject({ status: 'reserve', automaticStatus: 'starter', rank: 1 });
    // Reserves not listed go to the bench; the others stay as they were.
    expect(tags('reserve').map((t) => row(t).status)).toEqual(['bench', 'bench', 'bench']);
    expect(row('#LOW')).toMatchObject({ status: 'ineligible', automaticStatus: null });
    expect(row('#OUT')).toMatchObject({ status: 'excluded', automaticStatus: null });
    expect(moved.map((r) => r.rank)).toEqual(rows.map((r) => r.rank));
  });

  it('keeps the ranking as it is for its own line-up', () => {
    expect(applyLineup(rows, { starters: tags('starter'), reserves: tags('reserve') }, 15)).toEqual(rows);
  });

  it('takes as many starters as the size of the selection and any number of reserves, none too', () => {
    const many = rankCandidates(
      Array.from({ length: 40 }, (_, i) => candidate(`#M${String(i).padStart(2, '0')}`, 17, { war: { ...FLAWLESS_WAR, stars: 40 - i } })),
      CONTEXT,
      RULES,
    );
    const thirtyTags = { starters: many.slice(0, 30).map((r) => r.tag), reserves: [] };
    // 30 starters only for a line-up of 30, 15 only for one of 15.
    expect(applyLineup(many, thirtyTags, 15)).toBeNull();
    expect(applyLineup(many, { starters: many.slice(0, 15).map((r) => r.tag), reserves: [] }, 30)).toBeNull();
    const thirty = applyLineup(many, thirtyTags, 30)!;
    expect(thirty.filter((r) => r.status === 'starter')).toHaveLength(30);
    expect(thirty.filter((r) => r.status === 'reserve')).toHaveLength(0);
    const reserves = applyLineup(many, { starters: many.slice(0, 15).map((r) => r.tag), reserves: many.slice(15, 25).map((r) => r.tag) }, 15)!;
    expect(reserves.filter((r) => r.status === 'reserve')).toHaveLength(10);
    expect(applyLineup(rows, { starters: tags('starter'), reserves: [] }, 15)!.filter((r) => r.status === 'reserve')).toHaveLength(0);
  });

  it('refuses starters other than the size, duplicates and players without a slot', () => {
    const starters = tags('starter');
    expect(applyLineup(rows, { starters: [...starters, '#P18'], reserves: [] }, 15)).toBeNull();
    expect(applyLineup(rows, { starters: starters.slice(1), reserves: [] }, 15)).toBeNull();
    expect(applyLineup(rows, { starters, reserves: [starters[0]!] }, 15)).toBeNull();
    expect(applyLineup(rows, { starters: [...starters.slice(1), '#LOW'], reserves: [] }, 15)).toBeNull();
    expect(applyLineup(rows, { starters: [...starters.slice(1), '#OUT'], reserves: [] }, 15)).toBeNull();
    expect(applyLineup(rows, { starters: [...starters.slice(1), '#NOBODY'], reserves: [] }, 15)).toBeNull();
  });
});

describe('GET /cwl/selection', () => {
  it('is read by every member of the clans of the alliance, with what each may do besides reading', async () => {
    await seedAllianceRosters(['#MEMBER'], ['#LEADER'], ['#CHIEF']);
    const outsider = await register('outsider', ['#ELSEWHERE']);
    const member = await register('member', ['#MEMBER']);
    const leader = await register('leader', ['#LEADER']);
    const chief = await register('chief', ['#CHIEF']);

    expect((await call(getSelection)).status).toBe(401);
    const denied = await call(getSelection, { token: outsider });
    expect(denied.status).toBe(403);
    expect(denied.body.messages).toEqual([{ key: 'ERROR.CLAN_ACCESS_REQUIRED' }]);
    const permissions = async (token: string) => {
      const reply = await call(getSelection, { token });
      expect(reply.status).toBe(200);
      return reply.body.result.permissions;
    };
    // Members read only; leaders and co-leaders also export; the leader of Crociata Nera decides.
    expect(await permissions(member)).toEqual({ manage: false, export: false });
    expect(await permissions(leader)).toEqual({ manage: false, export: true });
    expect(await permissions(chief)).toEqual({ manage: true, export: true });
    expect(await permissions(await admin())).toEqual({ manage: true, export: true });

    expect((await call(me, { token: member })).body.result.leaderAccess).toBe(false);
    expect((await call(me, { token: leader })).body.result.leaderAccess).toBe(true);
  });

  it('reads the leaders and co-leaders from the member lists of the clans', async () => {
    resetClanAccessCache();
    mockCocApi({
      '/clans/%232J8JVVCLC': {
        body: {
          memberList: [
            { tag: '#l1', role: 'leader' },
            { tag: '#C2', role: 'coLeader' },
            { tag: '#E3', role: 'admin' },
            { tag: '#M4', role: 'member' },
          ],
        },
      },
      '/clans/%232JU8RPR2G': {
        body: {
          memberList: [
            { tag: '#R0', role: 'leader' },
            { tag: '#R1', role: 'coLeader' },
          ],
        },
      },
      '/clans/%232RRYUGQYJ': { body: { memberList: [] } },
    });
    expect(await allianceLeaderTags()).toEqual(new Set(['#L1', '#C2', '#R0', '#R1']));
    // Only the leader of Crociata Nera decides the line-up (not its co-leaders, nor the other clans' leaders).
    expect(await allianceChiefTags()).toEqual(new Set(['#L1']));
    expect(await ClanRosterModel.findOne({ clanTag: NERA }).lean()).toMatchObject({ chiefTags: ['#L1'] });
  });

  it('reads the member list again when the saved one does not know the leader yet', async () => {
    resetClanAccessCache();
    // Saved before the leader was kept: fresh, but without `chiefTags`.
    await ClanRosterModel.collection.insertOne({ clanTag: NERA, memberTags: ['#L1'], leaderTags: ['#L1'], syncedAt: new Date() });
    const coc = mockCocApi({
      '/clans/%232J8JVVCLC': { body: { memberList: [{ tag: '#L1', role: 'leader' }] } },
      '/clans/%232JU8RPR2G': { body: { memberList: [] } },
      '/clans/%232RRYUGQYJ': { body: { memberList: [] } },
    });
    expect(await allianceChiefTags()).toEqual(new Set(['#L1']));
    expect(coc).toHaveBeenCalledTimes(3);
  });


  it('ranks the members of every clan of the alliance on the last CWL of any clan, recent wars, heroes and town hall', async () => {
    await seedAllianceRosters([], ['#LEADER']);
    const token = await register('leader', ['#LEADER']);
    const now = new Date();
    await PlayerModel.create([
      {
        tag: '#AAA111',
        name: 'Alice',
        role: 'member',
        clanTag: NERA,
        townHallLevel: 16,
        inClan: true,
        heroes: [{ name: 'Barbarian King', level: 50, maxLevel: 100 }],
        equipment: [{ name: 'Rage Vial', level: 18, maxLevel: 18 }],
      },
      { tag: '#AAA222', name: 'Bob', role: 'coLeader', clanTag: NERA, townHallLevel: 15, inClan: true },
      {
        tag: '#CCC333',
        name: 'Carol',
        role: 'member',
        clanTag: NERA,
        townHallLevel: 17,
        inClan: true,
        heroes: [{ name: 'Barbarian King', level: 100, maxLevel: 100 }],
        equipment: [],
      },
      {
        tag: '#RED444',
        name: 'Red',
        role: 'member',
        clanTag: ROSSA,
        townHallLevel: 17,
        inClan: true,
        league: { id: 105000034, name: 'Legend III', iconUrl: 'https://x.io/legend.png' },
      },
      { tag: '#OLD555', name: 'Gone', role: 'member', clanTag: NERA, townHallLevel: 17, inClan: false },
    ]);
    const leagueWar = (clanTag: string, members: { tag: string; attacks?: { stars: number; destructionPercentage: number }[] }[]) => ({
      warTag: `#W${Math.random()}`,
      state: 'warEnded',
      war: { state: 'warEnded', clan: { tag: clanTag, members }, opponent: { tag: '#ENEMY', members: [] } },
    });
    // Last CWL: Carol fought it with Crociata Rossa, Alice with Nera (one attack missed).
    await CwlSeasonModel.create([
      {
        season: '2026-10',
        clanTag: ROSSA,
        state: 'ended',
        lastSyncedAt: now,
        wars: [
          leagueWar(ROSSA, [{ tag: '#CCC333', attacks: [{ stars: 3, destructionPercentage: 100 }] }]),
          leagueWar(ROSSA, [{ tag: '#CCC333', attacks: [{ stars: 2, destructionPercentage: 80 }] }]),
        ],
      },
      {
        season: '2026-10',
        clanTag: NERA,
        state: 'ended',
        lastSyncedAt: now,
        wars: [leagueWar(NERA, [{ tag: '#AAA111' }])],
      },
      // An older season does not count.
      { season: '2026-09', clanTag: NERA, state: 'ended', lastSyncedAt: now, wars: [leagueWar(NERA, [{ tag: '#AAA222', attacks: [{ stars: 3, destructionPercentage: 100 }] }])] },
      // A season still in progress does not count.
      { season: '2026-11', clanTag: NERA, state: 'inWar', lastSyncedAt: now },
    ]);
    for (const [periodKey, tag, type, tier] of [
      [`cwl:2026-10@${ROSSA}`, '#CCC333', 'cwlStriker', 'gold'],
      ['cwl:2026-09', '#AAA222', 'cwlStriker', 'gold'],
    ] as const) {
      await CommendationAwardModel.create({
        periodKey,
        playerTag: tag,
        playerName: tag,
        commendationId: COMMENDATION_IDS[type][tier],
        type,
        tier,
        awardedAt: now,
      });
    }
    // A regular war of Crociata Rossa ended yesterday: Alice used 1 of her 2 attacks (3 stars, 100%).
    const coc = (date: Date) => date.toISOString().replace(/[-:]/g, '');
    mockCocApi({
      '/currentwar': {
        body: cocWar({
          state: 'warEnded',
          preparationStartTime: coc(new Date(now.getTime() - 3 * DAY)),
          startTime: coc(new Date(now.getTime() - 2 * DAY)),
          endTime: coc(new Date(now.getTime() - DAY)),
          clan: { ...cocWar().clan, tag: ROSSA, name: 'Crociata Rossa' },
        }),
      },
      '/warlog': { status: 403, body: { reason: 'accessDenied' } },
    });
    await syncWars(now, ROSSA);

    const res = await call(getSelection, { token });
    expect(res.status).toBe(200);
    const result = res.body.result;
    expect(result).toMatchObject({
      starters: 15,
      reserves: 3,
      rules: { eligibility: { townHalls: [16, 17] } },
      cwlSeason: '2026-10',
      warWindow: { days: 90, wars: 1 },
    });
    // Every clan of the alliance: Red is in Crociata Rossa; Gone has left.
    expect(result.players.map((p: { tag: string }) => p.tag)).toEqual(['#CCC333', '#AAA111', '#RED444', '#AAA222']);
    const [carol, alice, red, bob] = result.players;
    expect(red).toMatchObject({
      clanTag: ROSSA,
      status: 'starter',
      league: { id: 105000034, name: 'Legend III', iconUrl: 'https://x.io/legend.png' },
      breakdown: { townHall: 10, league: 4 },
    });
    expect(carol).toMatchObject({ clanTag: NERA, league: null });
    expect(carol).toMatchObject({
      rank: 1,
      status: 'starter',
      heroes: { levels: 100, equipment: 0 },
      cwl: { clanTag: ROSSA, allAttacks: false, striker: 'gold', wars: 2, attacks: 2, missed: 0, averageStarsPerAttack: 2.5, averageDestruction: 90 },
      war: { maxPoints: 40 },
      breakdown: { townHall: 10, missedAttacks: 0, cwlCommendations: 7 },
    });
    expect(carol.breakdown.cwlPerformance).toBeGreaterThan(0);
    expect(alice).toMatchObject({
      status: 'starter',
      heroes: { levels: 50, equipment: 100 },
      cwl: { clanTag: NERA, wars: 1, attacks: 0, missed: 1, striker: null },
      breakdown: { townHall: 0, missedAttacks: -3, cwlCommendations: 0, cwlPerformance: 0 },
      war: { wars: 1, attacksUsed: 1, attacksAvailable: 2, averageStarsPerAttack: 3, averageDestruction: 100, maxPoints: 40 },
      exclusion: null,
    });
    expect(alice.breakdown.war).toBeGreaterThan(0);
    // Bob: town hall 15, too low; his gold is from an older season; not in the last CWL; profile never read.
    expect(bob).toMatchObject({ eligible: false, status: 'ineligible', heroes: null, cwl: null, war: { maxPoints: 65 } });

    // Attacks needed in every regular war: Alice used 1 of 2 in hers; Carol played none in the window.
    const boss = await admin();
    const reasons = async (minWarAttacks: number) => {
      const preview = await call(previewRules, { token: boss, body: { rules: rulesWith({ eligibility: { ...RULES.eligibility, minWarAttacks } }) } });
      expect(preview.status).toBe(200);
      return Object.fromEntries(preview.body.result.players.map((p: { tag: string; ineligibleReason: string | null }) => [p.tag, p.ineligibleReason]));
    };
    expect(await reasons(1)).toMatchObject({ '#AAA111': null, '#CCC333': 'warAttacks' });
    expect(await reasons(2)).toMatchObject({ '#AAA111': 'warAttacks', '#CCC333': 'warAttacks' });
  });
});

describe('exclusions from the CWL line-up', () => {
  it('are for administrators and the leader of Crociata Nera, and show in the ranking', async () => {
    await seedAllianceRosters([], ['#LEADER'], ['#CHIEF']);
    const leader = await register('leader', ['#LEADER']);
    const token = await register('chief', ['#CHIEF']);
    await PlayerModel.create([
      { tag: '#AAA111', name: 'Alice', clanTag: NERA, townHallLevel: 17, inClan: true },
      { tag: '#BBB222', name: 'Bob', townHallLevel: 17, inClan: true },
      { tag: '#RED333', name: 'Red', clanTag: ROSSA, townHallLevel: 17, inClan: true },
    ]);

    const body = { reason: '  Away all month  ' };
    const denied = await call(exclude, { token: leader, params: { tag: 'AAA111' }, body });
    expect(denied.status).toBe(403);
    expect(denied.body.messages).toEqual([{ key: 'ERROR.CHIEF_ACCESS_REQUIRED' }]);
    expect((await call(readmit, { token: leader, params: { tag: 'AAA111' } })).status).toBe(403);

    const excluded = await call(exclude, { token, params: { tag: 'aaa111' }, body });
    expect(excluded.status).toBe(200);
    expect(excluded.body.result).toMatchObject({ tag: '#AAA111', reason: 'Away all month', untilRevoked: false, excludedBy: 'chief' });
    expect(excluded.body.messages).toEqual([{ key: 'SUCCESS.PLAYER_EXCLUDED' }]);

    let ranking = (await call(getSelection, { token: leader })).body.result.players;
    const alice = ranking.find((p: { tag: string }) => p.tag === '#AAA111');
    expect(alice).toMatchObject({ status: 'excluded', eligible: false, exclusion: { reason: 'Away all month', excludedBy: 'chief' } });
    expect(ranking.find((p: { tag: string }) => p.tag === '#BBB222').status).toBe('starter');

    // Excluding again replaces the reason; no reason is fine.
    expect((await call(exclude, { token, params: { tag: '%23AAA111' }, body: {} })).body.result.reason).toBeNull();

    const back = await call(readmit, { token, params: { tag: 'AAA111' } });
    expect(back.status).toBe(200);
    expect(back.body.messages).toEqual([{ key: 'SUCCESS.PLAYER_READMITTED' }]);
    ranking = (await call(getSelection, { token: leader })).body.result.players;
    expect(ranking.find((p: { tag: string }) => p.tag === '#AAA111')).toMatchObject({ status: 'starter', exclusion: null });
    // Taking back a player who is not excluded changes nothing.
    expect((await call(readmit, { token, params: { tag: 'AAA111' } })).status).toBe(200);
  });

  it('refuse players outside the clan, invalid tags and long reasons', async () => {
    const token = await admin();
    await PlayerModel.create({ tag: '#GONE11', name: 'Gone', townHallLevel: 17, inClan: false });
    await PlayerModel.create({ tag: '#RED111', name: 'Red', clanTag: ROSSA, townHallLevel: 17, inClan: true });
    expect((await call(exclude, { token, params: { tag: 'GONE11' }, body: {} })).status).toBe(404);
    // Members of the other clans of the alliance are candidates too.
    expect((await call(exclude, { token, params: { tag: 'RED111' }, body: {} })).status).toBe(200);
    expect((await call(exclude, { token, params: { tag: 'NOPE11' }, body: {} })).status).toBe(404);
    const invalid = await call(exclude, { token, params: { tag: 'x' }, body: {} });
    expect(invalid.status).toBe(400);
    expect(invalid.body.messages).toContainEqual(expect.objectContaining({ key: 'ERROR.PLAYER_TAG_IS_NOT_VALID' }));
    await PlayerModel.create({ tag: '#AAA111', name: 'Alice', townHallLevel: 17, inClan: true });
    const long = await call(exclude, { token, params: { tag: 'AAA111' }, body: { reason: 'x'.repeat(201) } });
    expect(long.status).toBe(400);
    expect(long.body.messages).toContainEqual(expect.objectContaining({ key: 'ERROR.EXCLUSION_REASON_IS_TOO_LONG' }));
  });
});

describe('selections by season', () => {
  /** Players for a line-up: 18 of town hall 17 in Nera (16 starters + reserves), one in Rossa. */
  async function seedPlayers() {
    await PlayerModel.create([
      ...Array.from({ length: 18 }, (_, i) => ({
        tag: `#P${String(i).padStart(3, '0')}`,
        name: `Player ${i}`,
        clanTag: NERA,
        townHallLevel: 17,
        inClan: true,
      })),
      { tag: '#RED001', name: 'Red', clanTag: ROSSA, townHallLevel: 17, inClan: true, ...MAXED_HEROES },
    ]);
  }

  it('opens the season after the last CWL started, and moves on when it is closed', async () => {
    const now = new Date('2026-11-22T10:00:00Z');
    expect(seasonOf(now)).toBe('2026-11');
    expect(nextSeason('2026-12')).toBe('2027-01');
    // No CWL of November yet: November is open.
    expect(await ensureOpenSelection(now)).toBe('2026-11');
    // November's CWL started: its selection is closed by the scheduler and December opens.
    await CwlSeasonModel.create({ season: '2026-11', clanTag: NERA, state: 'inWar', lastSyncedAt: now });
    expect(await syncCwlSelections(now)).toEqual(['2026-11']);
    const november = await CwlSelectionModel.findOne({ season: '2026-11' }).lean();
    expect(november).toMatchObject({ state: 'closed', closedBy: null, closedAutomatically: true });
    expect(await ensureOpenSelection(now)).toBe('2026-12');
    // Nothing else to close.
    expect(await syncCwlSelections(now)).toEqual([]);

    const december = await getCwlSelection(undefined, now);
    expect(december).toMatchObject({
      season: '2026-12',
      state: 'open',
      signupStart: '2026-12-01T00:00:00.000Z',
      closedAt: null,
      canReopen: false,
      seasons: [
        { season: '2026-12', state: 'open' },
        { season: '2026-11', state: 'closed' },
      ],
    });
  });

  it('never makes selections for the seasons before the first one', async () => {
    const now = new Date('2026-11-22T10:00:00Z');
    await CwlSeasonModel.create([
      { season: '2026-10', clanTag: NERA, state: 'ended', lastSyncedAt: now },
      { season: '2026-11', clanTag: NERA, state: 'ended', lastSyncedAt: now },
    ]);
    expect(await syncCwlSelections(now)).toEqual([]);
    expect((await CwlSelectionModel.find().lean()).map((s) => [s.season, s.state])).toEqual([['2026-12', 'open']]);
    // An open selection whose CWL never came (no sign-up) is dropped when its month is over.
    expect(await ensureOpenSelection(new Date('2027-01-05T10:00:00Z'))).toBe('2027-01');
    expect((await CwlSelectionModel.find().lean()).map((s) => s.season)).toEqual(['2027-01']);
  });

  it('closes by the leader of Crociata Nera: the ranking is frozen, the line-up drafted, the next season opened', async () => {
    await seedAllianceRosters(['#MEMBER'], ['#LEADER'], ['#CHIEF']);
    const member = await register('member', ['#MEMBER']);
    const leader = await register('leader', ['#LEADER']);
    const token = await register('chief', ['#CHIEF']);
    await seedPlayers();
    const season = (await call(getSelection, { token: member })).body.result.season as string;

    for (const denied of [member, leader]) {
      const reply = await call(closeRoute, { token: denied, params: { season } });
      expect(reply.status).toBe(403);
      expect(reply.body.messages).toEqual([{ key: 'ERROR.CHIEF_ACCESS_REQUIRED' }]);
    }
    expect((await call(closeRoute, { token, params: { season: 'nope' } })).status).toBe(400);
    expect((await call(closeRoute, { token, params: { season: '2020-01' } })).status).toBe(404);

    const closed = await call(closeRoute, { token, params: { season } });
    expect(closed.status).toBe(200);
    expect(closed.body.messages).toEqual([{ key: 'SUCCESS.CWL_SELECTION_CLOSED' }]);
    expect(closed.body.result).toMatchObject({ season, state: 'closed', closedBy: 'chief', closedAutomatically: false, canReopen: true });
    expect(closed.body.result.players).toHaveLength(19);
    const again = await call(closeRoute, { token, params: { season } });
    expect(again.status).toBe(409);
    expect(again.body.messages).toEqual([{ key: 'ERROR.CWL_SELECTION_NOT_OPEN' }]);

    // The next season is open now; the closed one keeps its ranking.
    await PlayerModel.create({ tag: '#NEW001', name: 'Newcomer', clanTag: NERA, townHallLevel: 17, inClan: true });
    const open = (await call(getSelection, { token: leader })).body.result;
    expect(open).toMatchObject({ season: nextSeason(season), state: 'open' });
    expect(open.players).toHaveLength(20);
    const frozen = await call(getSelection, { token: leader, path: `/api/v1/cwl/selection?season=${season}` });
    expect(frozen.body.result).toMatchObject({ season, state: 'closed' });
    expect(frozen.body.result.players).toHaveLength(19);
    // Every member reads the closed ones too.
    const reserves = await call(selectionPlayers, { token: member, path: `/api/v1/cwl/selection/players?season=${season}&status=reserve` });
    expect(reserves.status).toBe(200);
    expect(reserves.body.result.items).toHaveLength(3);
    expect((await call(getSelection, { token: leader, path: '/api/v1/cwl/selection?season=2020-01' })).status).toBe(404);

    // The draft of the announcement: the 15 starters and 3 reserves, Red from Crociata Rossa among them.
    const draft = await AnnouncementModel.findOne({ kind: 'lineup' }).lean();
    expect(draft).toMatchObject({ state: 'draft', clanTag: NERA, subject: season });
    const data = draft!.data as { starters: { name: string; clanTag: string; townHallLevel: number }[]; reserves: unknown[]; season: string };
    expect(data.season).toBe(season);
    expect(data.starters).toHaveLength(15);
    expect(data.reserves).toHaveLength(3);
    expect(data.starters[0]).toEqual({ name: 'Red', townHallLevel: 17, clanTag: ROSSA });
  });

  it('closes with a line-up picked by hand, dropped when the selection is opened again', async () => {
    await seedAllianceRosters([], [], ['#CHIEF']);
    const token = await register('chief', ['#CHIEF']);
    await seedPlayers();
    const now = new Date();
    const season = await ensureOpenSelection(now);
    const live = (await getCwlSelection(season, now)).players;
    const tags = (status: string) => live.filter((p) => p.status === status).map((p) => p.tag);
    const [starters, reserves, [bench]] = [tags('starter'), tags('reserve'), tags('bench')];
    // The bench player becomes a starter, the last starter a reserve, the last reserve goes to the bench.
    const lineup = { starters: [...starters.slice(0, 14), bench!], reserves: [starters[14]!, ...reserves.slice(0, 2)] };

    const close = (body: unknown) => call(closeRoute, { token, params: { season }, body });
    for (const wrong of [
      { lineup: { starters: [...starters, bench], reserves: [] } },
      { lineup: { starters: [starters[0], starters[0]], reserves: [] } },
      { lineup: { starters: starters.slice(1), reserves: [] } },
      { lineup: { starters, reserves: [starters[0]] } },
      { lineup: { starters: ['#NOBODY'], reserves: [] } },
    ]) {
      const reply = await close(wrong);
      expect(reply.status).toBe(400);
      expect(reply.body.messages.map((m: { key: string }) => m.key)).toEqual(['ERROR.CWL_LINEUP_NOT_VALID']);
    }
    expect((await close({ lineup: { starters: ['nope'], reserves: [] } })).status).toBe(400);
    expect(await CwlSelectionModel.exists({ season, state: 'open' })).not.toBeNull();

    const closed = await close({ lineup });
    expect(closed.status).toBe(200);
    const byTag = new Map((closed.body.result.players as { tag: string; status: string; automaticStatus: string | null; rank: number }[]).map((p) => [p.tag, p]));
    expect(byTag.get(bench!)).toMatchObject({ status: 'starter', automaticStatus: 'bench' });
    expect(byTag.get(starters[14]!)).toMatchObject({ status: 'reserve', automaticStatus: 'starter' });
    expect(byTag.get(reserves[2]!)).toMatchObject({ status: 'bench', automaticStatus: 'reserve' });
    expect(byTag.get(starters[0]!)).toMatchObject({ status: 'starter', automaticStatus: null, rank: 1 });
    expect(closed.body.result).toMatchObject({ starters: 15, reserves: 3 });
    // The draft of the announcement follows the line-up picked by hand.
    const draft = await AnnouncementModel.findOne({ kind: 'lineup' }).lean();
    const data = draft!.data as { starters: { name: string }[]; reserves: { name: string }[] };
    expect(data.starters.map((p) => p.name)).toContain(live.find((p) => p.tag === bench)!.name);
    expect(data.reserves.map((p) => p.name)).toContain(live.find((p) => p.tag === starters[14])!.name);

    // Opened again: the ranking's line-up is back.
    await call(reopenRoute, { token, params: { season } });
    const again = (await getCwlSelection(season)).players;
    expect(again.find((p) => p.tag === bench)).toMatchObject({ status: 'bench', automaticStatus: null });
    expect(again.every((p) => p.automaticStatus === null)).toBe(true);
  });

  it('reads a ranking frozen before manual line-ups as moved by nobody', async () => {
    await seedPlayers();
    const now = new Date();
    const season = await ensureOpenSelection(now);
    await closeSelection(season, null, now);
    await CwlSelectionModel.collection.updateOne({ season }, { $unset: { 'ranking.players.$[].automaticStatus': '' } });
    expect((await getCwlSelection(season)).players.every((p) => p.automaticStatus === null)).toBe(true);
  });

  it('follows the size of the line-up of the settings, and a closed selection keeps its own', async () => {
    await seedAllianceRosters(['#MEMBER'], [], ['#CHIEF']);
    const member = await register('member', ['#MEMBER']);
    const token = await register('chief', ['#CHIEF']);
    await PlayerModel.create(
      Array.from({ length: 40 }, (_, i) => ({ tag: `#Q${String(i).padStart(3, '0')}`, name: `Q ${i}`, clanTag: NERA, townHallLevel: 17, inClan: true })),
    );
    const now = new Date();
    const season = await ensureOpenSelection(now);
    const setLineup = (starters: number, reserves: number) =>
      call(putRules, { token, body: { rules: rulesWith({ lineup: { starters: starters as 15 | 30, reserves } }) } });
    const count = (players: { status: string }[], status: string) => players.filter((p) => p.status === status).length;

    expect((await setLineup(30, 5)).status).toBe(200);
    // Every member reads it.
    const thirty = (await call(getSelection, { token: member })).body.result;
    expect(thirty).toMatchObject({ starters: 30, reserves: 5, rules: { lineup: { starters: 30, reserves: 5 } } });
    expect(count(thirty.players, 'starter')).toBe(30);
    expect(count(thirty.players, 'reserve')).toBe(5);

    // Closing by hand takes as many starters as the size: 15 are refused, 30 go.
    const starters = (n: number) => (thirty.players as { tag: string }[]).slice(0, n).map((p) => p.tag);
    const byHand = (n: number) => call(closeRoute, { token, params: { season }, body: { lineup: { starters: starters(n), reserves: [] } } });
    const refused = await byHand(15);
    expect(refused.status).toBe(400);
    expect(refused.body.messages).toEqual([{ key: 'ERROR.CWL_LINEUP_NOT_VALID' }]);
    const closedByHand = await byHand(30);
    expect(closedByHand.status).toBe(200);
    expect(closedByHand.body.result).toMatchObject({ starters: 30, reserves: 0 });

    // Closed: new settings reach the next season only.
    await setLineup(15, 0);
    expect(await getCwlSelection(season, now)).toMatchObject({ state: 'closed', starters: 30, reserves: 0 });
    const next = await getCwlSelection(undefined, now);
    expect(next).toMatchObject({ season: nextSeason(season), starters: 15, reserves: 0 });
    expect(count(next.players, 'reserve')).toBe(0);

    // Opened again: the settings of now.
    await call(reopenRoute, { token, params: { season } });
    const reopened = await getCwlSelection(season, now);
    expect(reopened).toMatchObject({ state: 'open', starters: 15, reserves: 0 });
    expect(count(reopened.players, 'starter')).toBe(15);
  });

  it('read a ranking frozen before the size of the line-up joined the rules with the size it had', async () => {
    await seedPlayers();
    const now = new Date();
    const season = await ensureOpenSelection(now);
    await closeSelection(season, null, now);
    await CwlSelectionModel.collection.updateOne({ season }, { $unset: { 'ranking.rules.lineup': '' }, $set: { 'ranking.starters': 30, 'ranking.reserves': 5 } });
    expect((await getCwlSelection(season, now)).rules.lineup).toEqual({ starters: 30, reserves: 5 });
  });

  it('opens a closed selection again until its CWL starts', async () => {
    await seedAllianceRosters([], ['#LEADER']);
    const leader = await register('leader', ['#LEADER']);
    const token = await admin();
    await seedPlayers();
    const now = new Date();
    const season = await ensureOpenSelection(now);
    await closeSelection(season, null, now);
    expect(await AnnouncementModel.countDocuments({ kind: 'lineup', state: 'draft' })).toBe(1);

    expect((await call(reopenRoute, { token: leader, params: { season } })).status).toBe(403);
    const back = await call(reopenRoute, { token, params: { season } });
    expect(back.status).toBe(200);
    expect(back.body.messages).toEqual([{ key: 'SUCCESS.CWL_SELECTION_REOPENED' }]);
    expect(back.body.result).toMatchObject({ season, state: 'open', closedAt: null });
    // The next season waits; the unpublished draft goes.
    expect(await CwlSelectionModel.exists({ season: nextSeason(season) })).toBeNull();
    expect(await AnnouncementModel.countDocuments({ kind: 'lineup' })).toBe(0);
    const notClosed = await call(reopenRoute, { token, params: { season } });
    expect(notClosed.status).toBe(409);
    expect(notClosed.body.messages).toEqual([{ key: 'ERROR.CWL_SELECTION_NOT_CLOSED' }]);

    // Closed again (a new draft), then its CWL starts: no way back.
    await closeSelection(season, null, new Date(now.getTime() + 1000));
    expect(await AnnouncementModel.countDocuments({ kind: 'lineup', state: 'draft' })).toBe(1);
    await CwlSeasonModel.create({ season, clanTag: NERA, state: 'preparation', lastSyncedAt: now });
    const late = await call(reopenRoute, { token, params: { season } });
    expect(late.status).toBe(409);
    expect(late.body.messages).toEqual([{ key: 'ERROR.CWL_SELECTION_CANNOT_REOPEN' }]);
    expect((await getCwlSelection(season)).canReopen).toBe(false);
  });

  it('prepares no draft while the line-up announcements are turned off', async () => {
    await seedPlayers();
    await updateAnnouncementSettings([{ kind: 'lineup', enabled: false }]);
    const now = new Date();
    await closeSelection(await ensureOpenSelection(now), null, now);
    expect(await AnnouncementModel.countDocuments({ kind: 'lineup' })).toBe(0);
  });

  it('keeps an exclusion for its season only, unless it lasts until revoked', async () => {
    await seedPlayers();
    const adminUser = await UserModel.create({
      email: 'boss@x.io',
      username: 'boss',
      usernameKey: 'boss',
      passwordHash: 'x',
      roles: [UserRole.USER, UserRole.ADMIN],
    });
    const now = new Date('2026-11-22T10:00:00Z');
    const season = await ensureOpenSelection(now);
    const id = adminUser._id.toString();
    await excludePlayer('#P000', { reason: 'Away', untilRevoked: false }, id, now);
    await excludePlayer('#P001', { reason: 'Alt account', untilRevoked: true }, id, now);
    // An exclusion saved before selections had seasons lasts until revoked.
    await CwlExclusionModel.create({ playerTag: '#P002', reason: null, excludedBy: 'old', excludedAt: now });
    const status = async (s?: string) =>
      Object.fromEntries((await getCwlSelection(s, now)).players.map((p) => [p.tag, [p.status, p.exclusion?.untilRevoked ?? null]]));

    let open = await status();
    expect(open['#P000']).toEqual(['excluded', false]);
    expect(open['#P001']).toEqual(['excluded', true]);
    expect(open['#P002']).toEqual(['excluded', true]);

    await closeSelection(season, null, now);
    open = await status();
    expect(open['#P000']![0]).not.toBe('excluded');
    expect(open['#P001']![0]).toBe('excluded');
    // The closed selection keeps them as they were.
    expect((await status(season))['#P000']).toEqual(['excluded', false]);

    // Changing the duration replaces the exclusion.
    await excludePlayer('#P001', { reason: null, untilRevoked: false }, id, now);
    expect(await CwlExclusionModel.countDocuments({ playerTag: '#P001' })).toBe(1);
    expect((await status())['#P001']).toEqual(['excluded', false]);
  });
});

describe('data for the line-up', () => {
  it('reads the heroes and their equipment from the profiles, a few per run', async () => {
    await PlayerModel.create([
      { tag: '#AAA111', name: 'Alice', inClan: true },
      { tag: '#OLD222', name: 'Gone', inClan: false },
      { tag: '#ERR333', name: 'Broken', inClan: true },
    ]);
    const coc = mockCocApi({
      '/players/%23AAA111': {
        body: {
          heroes: [
            {
              name: 'Barbarian King',
              level: 90,
              maxLevel: 100,
              village: 'home',
              equipment: [{ name: 'Rage Vial', level: 10, maxLevel: 18, village: 'home' }],
            },
            { name: 'Battle Machine', level: 30, maxLevel: 35, village: 'builderBase' },
          ],
          warPreference: 'out',
        },
      },
      '/players/%23ERR333': { status: 503, body: { reason: 'inMaintenance' } },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await syncPlayerProfiles(NOW)).toEqual({ refreshed: 1, failed: 1 });
    expect(await PlayerModel.findOne({ tag: '#AAA111' }).lean()).toMatchObject({
      heroes: [{ name: 'Barbarian King', level: 90, maxLevel: 100 }],
      equipment: [{ name: 'Rage Vial', level: 10, maxLevel: 18 }],
      warPreference: 'out',
      profileSyncedAt: NOW,
    });
    expect(coc).toHaveBeenCalledTimes(2);

    // Read again only after a while, the failed one too.
    coc.mockClear();
    await syncPlayerProfiles(new Date(NOW.getTime() + 60_000));
    expect(coc).not.toHaveBeenCalled();
    await syncPlayerProfiles(new Date(NOW.getTime() + PROFILE_RETRY_MS));
    expect(coc).toHaveBeenCalledTimes(1); // the failed one only
    expect(PROFILES_PER_RUN).toBeGreaterThan(0);
  });

  it('lets the other players go first while a profile keeps failing', async () => {
    await PlayerModel.create([
      ...Array.from({ length: PROFILES_PER_RUN }, (_, i) => ({ tag: `#ERR${i}`, name: `Broken ${i}`, inClan: true })),
      { tag: '#AAA111', name: 'Alice', inClan: true, profileSyncedAt: new Date(NOW.getTime() - PROFILE_TTL_MS - 1) },
    ]);
    // Only Alice's profile can be read (the others answer 404).
    mockCocApi({ '/players/%23AAA111': { body: { heroes: [] } } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await syncPlayerProfiles(NOW)).toEqual({ refreshed: 0, failed: PROFILES_PER_RUN });
    expect(await syncPlayerProfiles(new Date(NOW.getTime() + 60_000))).toEqual({ refreshed: 1, failed: 0 });
  });

  it('remembers when a player joined (or came back to) the clan', async () => {
    const bob = { tag: '#AAA222', name: 'Bob' };
    let members = [{ tag: '#AAA111', name: 'Alice' }, bob];
    mockCocApi({
      '/clans/%232J8JVVCLC': () => ({ body: { memberList: members } }),
      '/goldpass/seasons/current': { status: 404, body: {} },
    });
    await PlayerModel.create({ tag: '#AAA111', name: 'Alice', inClan: true, joinedAt: null });
    const first = new Date('2026-11-01T00:00:00Z');
    await syncMembers(first);
    // Already in the clan before joins were tracked: unknown.
    expect((await PlayerModel.findOne({ tag: '#AAA111' }).lean())!.joinedAt).toBeNull();

    members = [bob];
    await syncMembers(new Date('2026-11-05T00:00:00Z'));
    members = [{ tag: '#AAA111', name: 'Alice' }, bob];
    const back = new Date('2026-11-10T00:00:00Z');
    await syncMembers(back);
    expect((await PlayerModel.findOne({ tag: '#AAA111' }).lean())!.joinedAt).toEqual(back);
    await syncMembers(new Date('2026-11-12T00:00:00Z'));
    expect((await PlayerModel.findOne({ tag: '#AAA111' }).lean())!.joinedAt).toEqual(back);
  });
});

describe('rules of the ranking', () => {
  async function seedRanked() {
    await PlayerModel.create([
      { tag: '#TH17A', name: 'Ada', role: 'member', clanTag: NERA, townHallLevel: 17, inClan: true, warPreference: 'out' },
      { tag: '#TH16B', name: 'Bea', role: 'member', clanTag: NERA, townHallLevel: 16, inClan: true },
      { tag: '#TH15C', name: 'Cid', role: 'member', clanTag: ROSSA, townHallLevel: 15, inClan: true },
    ]);
  }

  it('are read and saved by administrators and the leader of Crociata Nera only', async () => {
    await seedAllianceRosters(['#MEMBER'], ['#LEADER'], ['#CHIEF']);
    const member = await register('member', ['#MEMBER']);
    const leader = await register('leader', ['#LEADER']);
    const chief = await register('chief', ['#CHIEF']);
    const boss = await admin();
    for (const token of [member, leader]) {
      expect((await call(getRules, { token })).status).toBe(403);
      expect((await call(putRules, { token, body: { rules: RULES } })).status).toBe(403);
      expect((await call(previewRules, { token, body: { rules: RULES } })).status).toBe(403);
    }
    expect((await call(getRules)).status).toBe(401);
    for (const token of [chief, boss]) expect((await call(getRules, { token })).status).toBe(200);
  });

  it('start from the original rules and keep a history of who changed what', async () => {
    await CwlSelectionRulesModel.deleteMany({});
    const boss = await admin();
    const first = await call(getRules, { token: boss });
    expect(first.body.result).toMatchObject({ rules: DEFAULT_RULES, defaults: DEFAULT_RULES, updatedAt: null, updatedBy: null, history: [] });

    const changed = structuredClone(DEFAULT_RULES);
    changed.war.points = 35;
    changed.league.legend1 = 10;
    changed.eligibility.townHalls = [19, 17, 18, 19];
    const saved = await call(putRules, { token: boss, body: { rules: changed } });
    expect(saved.status).toBe(200);
    expect(saved.body.messages).toEqual([{ key: 'SUCCESS.CWL_RULES_SAVED' }]);
    expect(saved.body.result).toMatchObject({
      rules: { war: { points: 35 }, league: { legend1: 10 }, eligibility: { townHalls: [17, 18, 19] } },
      updatedBy: 'boss',
      history: [
        {
          changedBy: 'boss',
          restoredDefaults: false,
          changes: [
            { path: 'eligibility.townHalls', from: [18, 19], to: [17, 18, 19] },
            { path: 'war.points', from: 40, to: 35 },
            { path: 'league.legend1', from: 5, to: 10 },
          ],
        },
      ],
    });

    // The same rules again: nothing to record.
    await call(putRules, { token: boss, body: { rules: changed } });
    // Back to the originals.
    const restored = await call(putRules, { token: boss, body: { rules: DEFAULT_RULES, restoredDefaults: true } });
    expect(restored.body.result.rules).toEqual(DEFAULT_RULES);
    expect(restored.body.result.history.map((h: { restoredDefaults: boolean }) => h.restoredDefaults)).toEqual([true, false]);
  });

  it('refuse rules whose most points are not 100, without town halls or with a cap below one penalty', async () => {
    const boss = await admin();
    const put = (rules: unknown) => call(putRules, { token: boss, body: { rules } });
    const notHundred = (await put({ ...DEFAULT_RULES, war: { ...DEFAULT_RULES.war, points: 41 } })).body;
    expect(notHundred.messages).toEqual([{ key: 'ERROR.CWL_RULES_TOTAL_NOT_100', field: 'rules' }]);
    // One town hall only: its 10 points must go elsewhere.
    expect((await put({ ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, townHalls: [19] } })).body.messages).toEqual([
      { key: 'ERROR.CWL_RULES_TOTAL_NOT_100', field: 'rules' },
    ]);
    expect(
      (await put({ ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, townHalls: [19] }, war: { ...DEFAULT_RULES.war, points: 50 } })).status,
    ).toBe(200);
    expect((await put({ ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, townHalls: [] } })).body.messages).toContainEqual({
      key: 'ERROR.CWL_RULES_TOWN_HALL_REQUIRED',
      field: 'rules.eligibility.townHalls',
    });
    expect((await put({ ...DEFAULT_RULES, penalties: { ...DEFAULT_RULES.penalties, missedAttack: 5, missedAttacksMax: 4 } })).body.messages).toContainEqual({
      key: 'ERROR.CWL_RULES_PENALTY_CAP_TOO_LOW',
      field: 'rules.penalties.missedAttacksMax',
    });
    expect((await put({ ...DEFAULT_RULES, war: { ...DEFAULT_RULES.war, windowDays: 2 } })).status).toBe(400);
    expect((await put({ ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, townHalls: [20] } })).status).toBe(400);
    // A regular war has two attacks per player.
    expect((await put({ ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, minWarAttacks: 3 } })).status).toBe(400);
    expect((await put({ ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, minWarAttacks: 2 } })).status).toBe(200);
    expect((await put({ ...DEFAULT_RULES, league: { ...DEFAULT_RULES.league, extra: 1 } })).status).toBe(400);
  });

  it('take 15 or 30 starters and reserves up to 50 players together', async () => {
    const boss = await admin();
    const put = (starters: unknown, reserves: unknown) => call(putRules, { token: boss, body: { rules: { ...DEFAULT_RULES, lineup: { starters, reserves } } } });
    expect((await put(16, 3)).body.messages).toEqual([{ key: 'ERROR.CWL_LINEUP_SIZE_NOT_VALID', field: 'rules.lineup.starters' }]);
    expect((await put(15, 36)).status).toBe(400);
    expect((await put(30, 21)).body.messages).toEqual([{ key: 'ERROR.CWL_RULES_TOO_MANY_RESERVES', field: 'rules.lineup.reserves' }]);
    expect((await put(15, -1)).status).toBe(400);
    expect((await put(15, 2.5)).status).toBe(400);
    for (const [starters, reserves] of [[15, 35], [30, 20], [15, 0], [30, 5]]) expect((await put(starters, reserves)).status).toBe(200);
    // Saved and recorded in the history.
    const read = (await call(getRules, { token: boss })).body.result;
    expect(read.rules.lineup).toEqual({ starters: 30, reserves: 5 });
    expect(read.history[0].changes).toHaveLength(2);
    expect(read.history[0].changes).toEqual(
      expect.arrayContaining([{ path: 'lineup.starters', from: 15, to: 30 }, { path: 'lineup.reserves', from: 0, to: 5 }]),
    );
  });

  it('rank the open selection at once, and show it to every member', async () => {
    await seedAllianceRosters(['#MEMBER'], [], ['#CHIEF']);
    const member = await register('member', ['#MEMBER']);
    const chief = await register('chief', ['#CHIEF']);
    await seedRanked();
    const before = (await call(getSelection, { token: member })).body.result;
    expect(before.rules.eligibility.townHalls).toEqual([16, 17]);
    expect(before.players.map((p: { tag: string; status: string }) => [p.tag, p.status])).toEqual([
      ['#TH17A', 'starter'],
      ['#TH16B', 'starter'],
      ['#TH15C', 'ineligible'],
    ]);

    const rules = rulesWith({ eligibility: { townHalls: [15, 16, 17], warPreferenceIn: true } });
    await call(putRules, { token: chief, body: { rules } });
    const after = (await call(getSelection, { token: member })).body.result;
    expect(after.rules.eligibility).toMatchObject({ townHalls: [15, 16, 17], warPreferenceIn: true });
    expect(after.rulesUpdatedAt).not.toBeNull();
    const byTag = new Map(after.players.map((p: { tag: string }) => [p.tag, p]));
    expect(byTag.get('#TH17A')).toMatchObject({ status: 'ineligible', ineligibleReason: 'warPreference', eligible: false });
    expect(byTag.get('#TH15C')).toMatchObject({ status: 'starter', ineligibleReason: null });
  });

  it('try rules on the open selection without saving them', async () => {
    const chief = await admin();
    await seedRanked();
    const rules = rulesWith({ eligibility: { townHalls: [15, 16, 17] }, war: { windowDays: 30 } });
    const res = await call(previewRules, { token: chief, body: { rules } });
    expect(res.status).toBe(200);
    expect(res.body.result).toMatchObject({ rules: { eligibility: { townHalls: [15, 16, 17] } }, rulesUpdatedAt: null, warWindow: { days: 30 } });
    expect(res.body.result.players.every((p: { status: string }) => p.status === 'starter')).toBe(true);
    // Nothing saved.
    expect((await CwlSelectionRulesModel.findOne().lean())!.rules).toEqual(RULES);
    expect((await call(previewRules, { token: chief, body: { rules: { ...rules, heroes: { points: 25, levelsShare: 50 } } } })).body.messages).toEqual([
      { key: 'ERROR.CWL_RULES_TOTAL_NOT_100', field: 'rules' },
    ]);
  });

  it('count the other commendations earned in the window of the wars', async () => {
    await seedRanked();
    const now = new Date();
    const award = (periodKey: string, awardedAt: Date) => ({
      periodKey,
      playerTag: '#TH16B',
      playerName: 'Bea',
      commendationId: '95000031',
      type: 'perfectWar',
      tier: null,
      awardedAt,
    });
    await CommendationAwardModel.create([
      award('war:a', new Date(now.getTime() - DAY)),
      award('war:b', new Date(now.getTime() - 2 * DAY)),
      // Before the window: does not count.
      award('war:c', new Date(now.getTime() - 100 * DAY)),
    ]);
    const rules = rulesWith({
      commendations: { ...DEFAULT_RULES.commendations, perfectWar: { points: 3, maxCount: 5 } },
      war: { points: 25 },
    });
    const ranking = await previewRanking(rules, now);
    expect(ranking.players.find((p) => p.tag === '#TH16B')!.breakdown.commendations).toBe(6);
  });

  it('stay with a closed selection, and give the original ones to a ranking frozen before them', async () => {
    const boss = await admin();
    await seedRanked();
    const now = new Date();
    const season = await ensureOpenSelection(now);
    await closeSelection(season, null, now);
    await call(putRules, { token: boss, body: { rules: rulesWith({ eligibility: { townHalls: [15, 16, 17] } }) } });
    expect((await getCwlSelection(season, now)).rules.eligibility.townHalls).toEqual([16, 17]);

    // Frozen before the rules: the town halls eligible then, the original rules otherwise.
    await CwlSelectionModel.collection.updateOne(
      { season },
      {
        $unset: { 'ranking.rules': '', 'ranking.rulesUpdatedAt': '', 'ranking.players.$[].ineligibleReason': '', 'ranking.players.$[].breakdown.commendations': '' },
        $set: { 'ranking.maxTownHall': 17, 'ranking.minEligibleTownHall': 16 },
      },
    );
    const legacy = await getCwlSelection(season, now);
    expect(legacy.rules).toEqual({ ...DEFAULT_RULES, eligibility: { ...DEFAULT_RULES.eligibility, townHalls: [16, 17] } });
    expect(legacy).not.toHaveProperty('maxTownHall');
    expect(legacy.players.find((p) => p.tag === '#TH15C')).toMatchObject({ status: 'ineligible', ineligibleReason: 'townHall' });
    expect(legacy.players.every((p) => p.breakdown.commendations === 0)).toBe(true);
  });

  it('take the size of the line-up picked on the selections, once', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const saved = async () => (await CwlSelectionRulesModel.findOne().lean())?.rules as SelectionRules | undefined;
    const select = (season: string, lineupSize: number) =>
      CwlSelectionModel.collection.insertOne({ season, state: 'closed', lineupSize, exclusions: [] });

    // Saved rules without a line-up: the size of the latest selection, with its reserves.
    await CwlSelectionRulesModel.collection.updateOne({}, { $unset: { 'rules.lineup': '' } });
    await select('2026-10', 15);
    await select('2026-11', 30);
    await migrateLineupIntoRules();
    expect((await saved())!.lineup).toEqual({ starters: 30, reserves: 5 });
    expect((await saved())!.war).toEqual(RULES.war);
    // Once: what is saved then stays.
    await CwlSelectionRulesModel.collection.updateOne({}, { $set: { 'rules.lineup': { starters: 15, reserves: 0 } } });
    await migrateLineupIntoRules();
    expect((await saved())!.lineup).toEqual({ starters: 15, reserves: 0 });

    // No saved rules: the original ones with a line-up of 30…
    await CwlSelectionRulesModel.deleteMany({});
    await migrateLineupIntoRules();
    expect(await saved()).toEqual({ ...DEFAULT_RULES, lineup: { starters: 30, reserves: 5 } });
    // …and nothing for a line-up of 15, the original one.
    await CwlSelectionRulesModel.deleteMany({});
    await CwlSelectionModel.deleteMany({});
    await select('2026-12', 15);
    await migrateLineupIntoRules();
    expect(await CwlSelectionRulesModel.countDocuments()).toBe(0);
  });

  it('fall back to the original rules when the saved ones no longer fit', async () => {
    await CwlSelectionRulesModel.updateOne({}, { $set: { 'rules.war.points': 70 } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const boss = await admin();
    expect((await call(getRules, { token: boss })).body.result).toMatchObject({ rules: DEFAULT_RULES, updatedAt: null });
  });
});
