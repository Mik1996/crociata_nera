import { z } from 'zod';
import {
  CLAN_ROLES,
  GRADED_BONUS_COMMENDATIONS,
  LEAGUE_BAND_KEYS,
  SINGLE_BONUS_COMMENDATIONS,
} from '@/modules/cwl/cwl-selection.config';
import { dateTime, model, month, nullableDateTime, tag } from './common';

const points = (description: string) => z.number().describe(description);

const untilRevoked = z
  .boolean()
  .describe('`true`: for every season until an administrator takes the player back; `false`: for the selection of one season.');

export const CwlExclusion = model(
  'CwlExclusion',
  'Exclusion of a player from the CWL line-up, decided by an administrator.',
  z.strictObject({
    reason: z.string().nullable().describe('Why the player is excluded; `null` when not given.'),
    untilRevoked,
    excludedBy: z.string().describe('Username of the administrator.'),
    excludedAt: dateTime('When the player was excluded.'),
  }),
);

const placeFields = {
  squad: z.enum(['main', 'overflow']).describe("Line-up: the main clan's (`main`) or the overflow clan's (`overflow`)."),
  status: z.enum(['starter', 'reserve']).describe('Starter or reserve.'),
  reason: z.string().nullable().describe('Why the player is forced there; `null` when not given.'),
  untilRevoked,
  excludedBy: z.string().describe('Username of the administrator who forced the place.'),
  excludedAt: dateTime('When the place was forced.'),
};

export const CwlForcedPlace = model(
  'CwlForcedPlace',
  'Place of a line-up a player is forced into by an administrator, taken before the ranking fills the others.',
  z.strictObject(placeFields),
);

export const CwlForcedPlaceResult = model(
  'CwlForcedPlaceResult',
  'A player just forced into a place of a line-up.',
  z.strictObject({ tag: tag('Player.'), ...placeFields }),
);

export const CwlExclusionResult = model(
  'CwlExclusionResult',
  'A player just excluded from the CWL line-up.',
  z.strictObject({
    tag: tag('Player.'),
    reason: z.string().nullable().describe('Why the player is excluded; `null` when not given.'),
    untilRevoked,
    excludedBy: z.string().describe('Username of the administrator.'),
    excludedAt: dateTime('When the player was excluded.'),
  }),
);


const int = (description: string) => z.number().int().describe(description);
const share = (description: string) => z.number().int().min(0).max(100).describe(description);
const gradedBonus = z
  .strictObject({
    bronze: int('Points of a bronze medal.'),
    silver: int('Points of a silver medal.'),
    gold: int('Points of a gold medal.'),
    maxCount: int('Medals counted at most (the best ones, one per period).'),
  })
  .describe('Points of a graded commendation.');
const singleBonus = z
  .strictObject({ points: int('Points of each medal.'), maxCount: int('Medals counted at most.') })
  .describe('Points of a one-off commendation.');

export const CwlSelectionRules = model(
  'CwlSelectionRules',
  'Settings of the CWL line-up selection, set by administrators and the leader of the main clan: the size of the line-up and the rules of the ranking. Points are whole numbers, shares percentages of the part they split; the most points a player can get add up to 100.',
  z.strictObject({
    lineup: z
      .strictObject({
        starters: z.union([z.literal(15), z.literal(30)]).describe('Starters: 15 or 30 (a CWL war is 15 or 30 a side).'),
        reserves: int('Reserves after the starters: 0 to 35 with 15 starters, 0 to 20 with 30 (at most 50 players together).'),
      })
      .describe("Size of the main clan's line-up: the first eligible players start, the next ones are reserves."),
    overflow: z
      .strictObject({
        enabled: z.boolean().describe('On: the clan with the `cwlOverflow` role gets a line-up of its own.'),
        starters: z.union([z.literal(15), z.literal(30)]).describe('Its starters: 15 or 30.'),
        reserves: int('Its reserves (at most 50 players together).'),
        townHalls: z.array(z.number().int().min(1)).describe('Town hall levels whose players may take a slot in it (at least one when on); they may overlap the main clan\'s.'),
        priority: z
          .enum(['mainReserves', 'overflowStarters'])
          .describe("Filled after the main clan's starters: `mainReserves` (the main clan's reserves, then the overflow clan's starters) or `overflowStarters` (the other way round)."),
      })
      .describe("Line-up of the overflow clan, from the best players the main clan's line-up leaves."),
    eligibility: z
      .strictObject({
        townHalls: z.array(z.number().int().min(1)).describe("Town hall levels whose players may take a slot in the main clan's line-up; they also decide the town hall points."),
        minWarAttacks: int('Attacks (1 or 2) needed in every regular war of the window played to be eligible, with at least one war played (0: no minimum).'),
        warPreferenceIn: z.boolean().describe('Only players whose war preference is "in" (an unread preference does not exclude).'),
        maxCwlMissedAttacks: z.number().int().nullable().describe('Most league attacks missed in the last CWL to stay eligible; `null`: no limit.'),
      })
      .describe('Who may take a slot.'),
    attackQuality: z.strictObject({ starsShare: share('Share of the stars in the quality of an attack; the rest is destruction.') }).describe('Quality of an attack.'),
    cwl: z
      .strictObject({
        allAttacks: int('Points of Certezza di Lega (`cwlAllAttacks`).'),
        striker: z
          .strictObject({ bronze: int('Guerriero di Lega.'), silver: int('Campione di Lega.'), gold: int('Leggenda della Lega.') })
          .describe('Points of each tier of `cwlStriker` (only the tier earned counts).'),
        performance: int('Most points of the stars per attack and destruction of the league attacks.'),
        fullConfidenceAttacks: int('League attacks needed for the performance to count in full (0: never scaled down).'),
      })
      .describe('Last CWL.'),
    commendations: z
      .strictObject({
        ...Object.fromEntries(GRADED_BONUS_COMMENDATIONS.map((type) => [type, gradedBonus])),
        ...Object.fromEntries(SINGLE_BONUS_COMMENDATIONS.map((type) => [type, singleBonus])),
      })
      .describe('Other commendations earned in the window of the wars.'),
    war: z
      .strictObject({
        points: int('Most points of the regular wars.'),
        windowDays: int('Days of regular wars counted.'),
        qualityShare: share('Share of the quality of the attacks; the rest is the attacks used.'),
        fullConfidenceAttacks: int('Attacks needed for the score to count in full (0: never scaled down).'),
      })
      .describe('Regular wars.'),
    heroes: z
      .strictObject({ points: int('Most points of the heroes.'), levelsShare: share('Share of the hero levels; the rest is the equipped equipment.') })
      .describe('Heroes.'),
    townHall: z.strictObject({ points: int('Points to the highest of the town halls picked, only with two or more picked.') }).describe('Town hall.'),
    league: z
      .strictObject(Object.fromEntries(LEAGUE_BAND_KEYS.map((band) => [band, int(`Points of ${band === 'lower' ? 'the leagues below Dragon League 28 and no league' : band}.`)])))
      .describe('Points of each home village league (negative: a penalty).'),
    penalties: z
      .strictObject({
        missedAttack: int('Points lost for each league attack missed in the last CWL.'),
        missedAttacksMax: int('Most points lost for missed league attacks.'),
        newcomer: int('Points lost by a new arrival.'),
        newcomerDays: int('Days in the clans of the alliance below which a player is a new arrival.'),
        newcomerRoles: z.array(z.enum(CLAN_ROLES)).describe('Roles penalised as new arrivals.'),
      })
      .describe('Penalties.'),
  }),
);

export const CwlSelectionRulesState = model(
  'CwlSelectionRulesState',
  'The rules of the CWL line-up ranking with the original ones and the history of the changes.',
  z.strictObject({
    rules: CwlSelectionRules,
    defaults: CwlSelectionRules.describe('The original rules.'),
    updatedAt: nullableDateTime('Last save; `null` while the original rules were never changed.'),
    updatedBy: z.string().nullable().describe('Username of who saved them last; `null` while never changed.'),
    history: z
      .array(
        z.strictObject({
          changedBy: z.string().describe('Username.'),
          changedAt: dateTime('When.'),
          restoredDefaults: z.boolean().describe('The original rules put back.'),
          changes: z
            .array(
              z.strictObject({
                path: z.string().describe('Value changed, as `war.points` or `league.legend1`.'),
                from: z.unknown().describe('Value before.'),
                to: z.unknown().describe('Value after.'),
              }),
            )
            .describe('Values changed.'),
        }),
      )
      .describe('Last saves, newest first.'),
    overflowClanTag: tag('The clan the overflow line-up is for (role `cwlOverflow`).')
      .nullable()
      .describe('The clan the overflow line-up is for (role `cwlOverflow`); `null` when no clan has the role.'),
  }),
);

export const SelectionPlayer = model(
  'CwlSelectionPlayer',
  'A current member of a clan of the alliance in the ranking for the Clan War League line-up.',
  z.strictObject({
    rank: z.number().int().min(1).describe('Position in the ranking (1 = best).'),
    tag: tag('Player.'),
    name: z.string().describe('In-game name.'),
    clanTag: tag('Clan of the alliance the player is in.'),
    role: z.string().nullable().describe('Clan role: `member`, `admin` (elder), `coLeader` or `leader`; `null` when unknown.'),
    league: z
      .strictObject({
        id: z.number().int().describe('League id (`leagueTier`): higher ids are higher leagues.'),
        name: z.string().describe('League name, in English.'),
        iconUrl: z.string().nullable().describe('Official icon; `null` when not known.'),
      })
      .nullable()
      .describe('Home village league; `null` when unknown or unranked.'),
    townHallLevel: z.number().int().nullable().describe('Town hall level; `null` when unknown.'),
    eligible: z.boolean().describe('Meets the eligibility of the rules for a line-up (town hall picked and the other conditions), and not excluded.'),
    status: z
      .enum(['starter', 'reserve', 'bench', 'ineligible', 'excluded'])
      .describe(
        '`starter` or `reserve` of the line-up in `squad`, `bench` (other eligible), `ineligible` (see `ineligibleReason`) or `excluded` (by an administrator; keeps its place in the ranking, takes no slot).',
      ),
    squad: z
      .enum(['main', 'overflow'])
      .nullable()
      .describe("Line-up of a starter or reserve: the main clan's or the overflow clan's; `null` for the others."),
    squads: z
      .array(z.enum(['main', 'overflow']))
      .describe('Line-ups the player may take a slot in (empty when ineligible).'),
    ineligibleReason: z
      .enum(['townHall', 'warAttacks', 'warPreference', 'cwlMissed'])
      .nullable()
      .describe(
        'Why the player cannot take a slot in any line-up: town hall picked by none, too few attacks in the regular wars, war preference "out", too many league attacks missed in the last CWL; `null` when eligible for one (exclusions aside).',
      ),
    score: z.number().min(0).max(100).describe('Total score, 0–100: the parts of `breakdown` added up, never below 0.'),
    breakdown: z
      .strictObject({
        cwlCommendations: points('Commendations of the last CWL (Certezza di Lega, Guerriero / Campione / Leggenda di Lega).'),
        cwlPerformance: points('Stars per attack and destruction in the league wars of the last CWL.'),
        commendations: points('Other commendations earned in the window of the wars.'),
        war: points('Regular wars of the window; with the points of the CWL too for who was not in the last CWL (see `war.maxPoints`).'),
        heroes: points('Hero levels and equipped hero equipment.'),
        townHall: points('Points of the highest of the town halls picked, else 0.'),
        league: points('Home village league, as the rules give it (negative too).'),
        missedAttacks: points('Penalty for the league attacks missed in the last CWL (≤ 0).'),
        activity: points('Penalty for a new arrival in the clans of the alliance (≤ 0).'),
      })
      .describe('Parts of the score.'),
    war: z
      .strictObject({
        wars: z.number().int().describe('Regular wars played in the window, in any clan of the alliance.'),
        attacksUsed: z.number().int().describe('Attacks done.'),
        attacksAvailable: z.number().int().describe('Attacks available.'),
        averageStarsPerAttack: z.number().describe('Average stars per attack done.'),
        averageDestruction: z.number().describe('Average destruction per attack done (%).'),
        maxPoints: z.number().int().describe('Most points of the regular wars: those of the rules, plus those of the last CWL for who was not in it.'),
      })
      .describe('Regular wars of the window.'),
    cwl: z
      .strictObject({
        clanTag: tag('Clan of the alliance the player fought the CWL with.'),
        allAttacks: z.boolean().describe('Earned `cwlAllAttacks` (Certezza di Lega).'),
        striker: z.enum(['gold', 'silver', 'bronze']).nullable().describe('Tier of `cwlStriker` earned; `null` for none.'),
        wars: z.number().int().describe('League wars in the line-up.'),
        attacks: z.number().int().describe('League attacks done.'),
        missed: z.number().int().describe('League attacks missed.'),
        averageStarsPerAttack: z.number().describe('Average stars per league attack.'),
        averageDestruction: z.number().describe('Average destruction per league attack (%).'),
      })
      .nullable()
      .describe('The last CWL; `null` when the player was not in its line-up.'),
    heroes: z
      .strictObject({
        levels: z.number().describe('Hero levels against the highest of the game (%).'),
        equipment: z.number().describe('Equipped hero equipment against its highest level (%).'),
      })
      .nullable()
      .describe('Heroes; `null` while the player profile was never read.'),
    activity: z
      .strictObject({
        joinedAt: nullableDateTime('When the player joined the clans of the alliance; `null` when unknown.'),
        newcomer: z.boolean().describe('A new arrival as the rules say (roles and days in the clans of the alliance).'),
      })
      .describe('Activity.'),
    exclusion: CwlExclusion.nullable().describe('Exclusion by an administrator or the leader of the main clan; `null` when not excluded.'),
    forced: CwlForcedPlace.nullable().describe(
      'Place forced by an administrator or the leader of the main clan (the player takes it when its line-up is in the rules and has room, and none is picked by hand); `null`: the ranking decides.',
    ),
    automaticStatus: z
      .enum(['starter', 'reserve', 'bench'])
      .nullable()
      .describe('Closed selections: the place the ranking gave, when the player was moved by hand (`status` is the place chosen); `null` otherwise.'),
    automaticSquad: z
      .enum(['main', 'overflow'])
      .nullable()
      .describe('The line-up the ranking gave, with `automaticStatus`; `null` when not moved or when it gave none.'),
  }),
);

export const CwlSelection = model(
  'CwlSelection',
  'The selection of a season for the Clan War League line-up: the ranking of the members of the clans of the alliance, best first (players with an eligible town hall by score; ties: town hall, league, role; then the others), live while the selection is open, frozen once closed.',
  z.strictObject({
    season: month('Season of the CWL the selection is for, `YYYY-MM`.'),
    state: z.enum(['open', 'closed']).describe('`open`: live ranking, players can be excluded; `closed`: the ranking frozen when it was closed.'),
    signupStart: dateTime('First day of the season (UTC): the CWL sign-ups open then, the selection should be closed by it.'),
    closedAt: nullableDateTime('When it was closed; `null` while open.'),
    closedBy: z.string().nullable().describe('Username of who closed it (administrator or leader of the main clan); `null` while open or when closed automatically.'),
    closedAutomatically: z.boolean().describe('Closed by the backend when the CWL of the season started.'),
    canReopen: z.boolean().describe('Closed, its CWL not started yet and no later season closed: it can be opened again.'),
    editableLineups: z
      .array(z.enum(['main', 'overflow']))
      .describe("Line-ups of a closed selection that can still be changed (their clan's CWL has not started); empty while open."),
    seasons: z
      .array(z.strictObject({ season: month('Season, `YYYY-MM`.'), state: z.enum(['open', 'closed']).describe('State of its selection.') }))
      .describe('Every selection, most recent first.'),
    generatedAt: dateTime('When the ranking was computed (closed: when it was closed).'),
    starters: z.number().int().describe('Starters of the line-up: 15 or 30, from the rules (`lineup.starters`).'),
    reserves: z.number().int().describe('Reserves: as many as the rules say (`lineup.reserves`), or as many as picked by hand.'),
    overflow: z
      .strictObject({
        clanTag: tag('The overflow clan (role `cwlOverflow`).'),
        starters: z.number().int().describe('Its starters: 15 or 30 (`rules.overflow.starters`).'),
        reserves: z.number().int().describe('Its reserves: as many as the rules say, or as many as picked by hand.'),
      })
      .nullable()
      .describe("The overflow clan's line-up; `null` when off or when no clan has the `cwlOverflow` role."),
    rules: CwlSelectionRules.describe('The rules the ranking was computed with (closed: those of its closing).'),
    rulesUpdatedAt: nullableDateTime('When those rules were last saved; `null`: the original rules.'),
    cwlSeason: month('Season, `YYYY-MM`.').nullable().describe('Last ended CWL season of the clans of the alliance; `null` if none was saved.'),
    warWindow: z
      .strictObject({
        from: dateTime('Start of the window.'),
        days: z.number().int().describe('Length of the window in days.'),
        wars: z.number().int().describe('Regular wars of the clans of the alliance ended in the window.'),
      })
      .describe('Regular wars counted.'),
    players: z.array(SelectionPlayer).describe('Current members, best first.'),
  }),
);

export const CwlSelectionView = model(
  'CwlSelectionView',
  'A selection as read by a member of the clans of the alliance, with what the caller may do besides reading.',
  CwlSelection.extend({
    permissions: z
      .strictObject({
        manage: z
          .boolean()
          .describe('Closes and reopens the selections and excludes players: administrators and the leader of the main clan.'),
        export: z
          .boolean()
          .describe('Downloads and shares the line-up (PDF, pictures): administrators, leaders and co-leaders of the clans of the alliance.'),
        lineups: z
          .array(z.enum(['main', 'overflow']))
          .describe("Line-ups the caller may pick by hand (`PUT /cwl/selection/{season}/lineup`): both for administrators and the leader of the main clan, the overflow clan's for its leader."),
      })
      .describe('What the caller may do besides reading.'),
  }),
);

export const CwlRankingPreview = model(
  'CwlRankingPreview',
  'The ranking of the open selection computed with rules not saved yet (nothing is saved).',
  CwlSelection.omit({
    season: true,
    state: true,
    signupStart: true,
    closedAt: true,
    closedBy: true,
    closedAutomatically: true,
    canReopen: true,
    editableLineups: true,
    seasons: true,
  }),
);
