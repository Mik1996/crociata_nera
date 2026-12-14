import { z } from 'zod';
import { ApiName } from '@/lib/http/api-name';
import { MessageKey as K } from '@/lib/http/message-key';
import { listCwlSeasonsQuerySchema } from '@/modules/cwl/cwl.schemas';
import { listDonationSeasonsQuerySchema } from '@/modules/donations/donations.schemas';
import { listRaidSeasonsQuerySchema } from '@/modules/raids/raids.schemas';
import { ClanRecords, CurrentCommendations, PlayerRecord } from '../models/players';
import { CwlSeasonDetail, CwlSeasonSummary, DonationSeason, LatestLegendSeason, RaidSeason } from '../models/seasons';
import {
  closeSelectionSchema,
  excludePlayerSchema,
  placePlayerSchema,
  saveRulesSchema,
  selectionQuerySchema,
  updateLineupSchema,
} from '@/modules/cwl/cwl-selection.schemas';
import { CwlExclusionResult, CwlForcedPlaceResult, CwlRankingPreview, CwlSelection, CwlSelectionRules, CwlSelectionRulesState, CwlSelectionView } from '../models/selection';
import { ApiOperation, requestPart, withClanQuery } from '../operation';

const seasonPath = requestPart(z.object({ season: z.string() }), {
  season: { description: 'Season of the selection, `YYYY-MM`.', example: '2026-12' },
});

const exclusionPath = requestPart(z.object({ tag: z.string() }), {
  tag: { description: 'Player tag without `#` (or with `#` encoded as `%23`).', example: 'ABC123' },
});

export const CLAN_OPERATIONS: ApiOperation[] = [
  {
    method: 'GET',
    path: '/cwl/selection',
    operationId: 'getCwlSelection',
    tag: 'CWL',
    summary: 'Get the selection of the Clan War League line-up',
    description:
      'The selection of a season (the open one by default): one per CWL season, open (live ranking, administrators and the leader of the main clan exclude players) until one of them closes it or the CWL of its season starts, then frozen; closing it opens the next season. Current members of every clan of the alliance ranked to pick the Clan War League line-up (on equal score: higher town hall, then higher league, then higher role): as many starters (15 or 30) and reserves as the rules say (`rules.lineup`) among the eligible players (not excluded, meeting the eligibility of the rules); when the overflow line-up is on (`rules.overflow`, a clan with the `cwlOverflow` role: `overflow`), its starters and reserves come from the best players left among those of its own town halls (after the main clan\'s starters; the main clan\'s reserves before or after its starters as `rules.overflow.priority` says). Each player is in one line-up at most (`squad`). The score (0–100) follows the rules set by administrators and the leader of the main clan (`rules`, see `GET /cwl/selection/rules`): last CWL, other commendations, regular wars, heroes, town hall, league, minus the penalties. Excluded players keep their place and take no slot.',
    access: 'clan',
    rateLimit: ApiName.WARS_READ,
    query: requestPart(selectionQuerySchema, { season: { description: 'Season of the selection, `YYYY-MM` (default: the open one).', example: '2026-12' } }),
    responses: { 200: { description: 'The selection.', result: CwlSelectionView } },
    errors: { 400: [K.PERIOD_IS_NOT_VALID], 404: [K.CWL_SELECTION_NOT_FOUND] },
  },
  {
    method: 'POST',
    path: '/cwl/selection/{season}/close',
    operationId: 'closeCwlSelection',
    tag: 'CWL',
    summary: 'Close the selection of the CWL line-up',
    description:
      'Closes the open selection: its ranking is frozen as it is now, a draft of the line-up announcement of each clan is prepared (when that kind is on) and the selection of the next season opens. The body is optional: with a `lineup` (main clan) or an `overflowLineup` (overflow clan), the given players become the starters and reserves of that line-up, a line-up left out is filled from the ranking with the players left, and the other eligible players go to the bench (ranks and scores do not change; each moved player keeps the ranking\'s place in `automaticStatus` and `automaticSquad`); reopening the selection drops these changes with the frozen ranking. Every line-up must end up with as many starters as the rules say (15 or 30 each), else `ERROR.CWL_LINEUP_INCOMPLETE` (too few eligible players: change the rules first). The backend closes it by itself, as it is, when the CWL of the season starts.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    params: seasonPath,
    body: requestPart(closeSelectionSchema, {
      lineup: {
        description:
          'The line-up picked by hand: `starters` (as many as the rules of the selection say, 15 or 30: `rules.lineup.starters`) and `reserves` (any number, none too), player tags among the players of the ranking that take a slot (not excluded nor ineligible; any line-up, whatever its town halls), each once. The closed selection\'s `reserves` become the number picked. Left out or `null`: the ranking\'s.',
        example: { starters: ['#2PP', '#8QJ0'], reserves: ['#9YL2'] },
      },
      overflowLineup: {
        description:
          'The overflow clan\'s line-up picked by hand, like `lineup`: as many starters as `rules.overflow.starters`, among the players not excluded nor ineligible (any town hall: a player of the main clan\'s town halls may be moved here too) and not in the main clan\'s line-up. Left out or `null`: the ranking\'s, from the players the main clan\'s line-up leaves.',
        example: { starters: ['#QL0'], reserves: [] },
      },
    }),
    responses: { 200: { description: 'The closed selection.', result: CwlSelection, messages: [K.CWL_SELECTION_CLOSED] } },
    errors: { 400: [K.PERIOD_IS_NOT_VALID, K.PLAYER_TAG_IS_NOT_VALID, K.CWL_LINEUP_NOT_VALID, K.CWL_LINEUP_INCOMPLETE], 404: [K.CWL_SELECTION_NOT_FOUND], 409: [K.CWL_SELECTION_NOT_OPEN] },
  },
  {
    method: 'GET',
    path: '/cwl/selection/rules',
    operationId: 'getCwlSelectionRules',
    tag: 'CWL',
    summary: 'Get the rules of the CWL line-up ranking',
    description:
      'The rules the open selection is ranked with, the original ones ("Restore the originals") and the history of the changes (last 30 saves, newest first). The rules are not tied to a season: a closed selection keeps those of its closing.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    responses: { 200: { description: 'The rules.', result: CwlSelectionRulesState } },
  },
  {
    method: 'PUT',
    path: '/cwl/selection/rules',
    operationId: 'saveCwlSelectionRules',
    tag: 'CWL',
    summary: 'Save the rules of the CWL line-up ranking',
    description:
      'Saves the settings (line-up size and ranking rules): the open selection follows them at once, closed ones keep theirs. Valid only with 15 or 30 starters and at most 50 starters and reserves together, at least one town hall picked, a cap of the missed-attack penalty not below the penalty of one attack, and when the most points a player can get add up to exactly 100 (CWL commendations with the best tier of Guerriero/Campione/Leggenda, CWL performance, other commendations, regular wars, heroes, town hall when two or more are picked, best league). A save that changes nothing leaves no trace in the history.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    body: requestPart(z.object({ rules: CwlSelectionRules, restoredDefaults: saveRulesSchema.shape.restoredDefaults }), {
      rules: { description: 'The rules (see the `CwlSelectionRules` model).' },
      restoredDefaults: { description: '`true` when the rules are the originals put back ("Restore the originals"): marked so in the history.', example: false },
    }),
    responses: { 200: { description: 'The rules saved, with their history.', result: CwlSelectionRulesState, messages: [K.CWL_RULES_SAVED] } },
    errors: { 400: [K.CWL_RULES_TOTAL_NOT_100, K.CWL_RULES_TOWN_HALL_REQUIRED, K.CWL_RULES_PENALTY_CAP_TOO_LOW, K.CWL_LINEUP_SIZE_NOT_VALID, K.CWL_RULES_TOO_MANY_RESERVES] },
  },
  {
    method: 'POST',
    path: '/cwl/selection/rules/preview',
    operationId: 'previewCwlSelectionRules',
    tag: 'CWL',
    summary: 'Try rules on the CWL line-up ranking',
    description: 'The ranking of the open selection computed with the given rules, to compare before saving them; nothing is saved. Same validation as the save.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    body: requestPart(z.object({ rules: CwlSelectionRules }), { rules: { description: 'The rules to try (see the `CwlSelectionRules` model).' } }),
    responses: { 200: { description: 'The ranking with those rules.', result: CwlRankingPreview } },
    errors: { 400: [K.CWL_RULES_TOTAL_NOT_100, K.CWL_RULES_TOWN_HALL_REQUIRED, K.CWL_RULES_PENALTY_CAP_TOO_LOW, K.CWL_LINEUP_SIZE_NOT_VALID, K.CWL_RULES_TOO_MANY_RESERVES] },
  },
  {
    method: 'PUT',
    path: '/cwl/selection/{season}/lineup',
    operationId: 'updateCwlLineup',
    tag: 'CWL',
    summary: 'Pick again a line-up of a closed CWL selection',
    description:
      'Changes one line-up of a closed selection while its clan\'s CWL has not started (`editableLineups`): the given players become its starters and reserves, the players left out go to the bench, the other line-up stays as it is. The draft of its announcement not published yet is prepared again. The main clan\'s line-up: administrators and the leader of the main clan; the overflow clan\'s: them and the leader of the overflow clan (`permissions.lineups` of `GET /cwl/selection`).',
    access: 'clan',
    rateLimit: ApiName.ADMIN,
    params: seasonPath,
    body: requestPart(updateLineupSchema, {
      squad: '`main`: the main clan\'s line-up; `overflow`: the overflow clan\'s.',
      starters: { description: 'Tags of the starters: as many as the line-up has (`starters`, `overflow.starters`), among the players eligible for it and not in the other line-up.', example: ['#2PP', '#8QJ0'] },
      reserves: { description: 'Tags of the reserves, any number (none too), with the same conditions.', example: ['#9YL2'] },
    }),
    responses: { 200: { description: 'The selection with the line-up changed.', result: CwlSelection, messages: [K.CWL_LINEUP_SAVED] } },
    errors: {
      400: [K.PERIOD_IS_NOT_VALID, K.PLAYER_TAG_IS_NOT_VALID, K.CWL_LINEUP_NOT_VALID],
      403: [K.CWL_LINEUP_ACCESS_REQUIRED],
      404: [K.CWL_SELECTION_NOT_FOUND],
      409: [K.CWL_SELECTION_NOT_CLOSED, K.CWL_LINEUP_LOCKED],
    },
  },
  {
    method: 'POST',
    path: '/cwl/selection/{season}/reopen',
    operationId: 'reopenCwlSelection',
    tag: 'CWL',
    summary: 'Open a closed selection of the CWL line-up again',
    description:
      'Opens a closed selection again while its CWL has not started and no later season was closed: the frozen ranking goes, the selection of the next season waits (its exclusions are kept), the line-up drafts not published yet are dropped.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    params: seasonPath,
    responses: { 200: { description: 'The selection, open again.', result: CwlSelection, messages: [K.CWL_SELECTION_REOPENED] } },
    errors: {
      400: [K.PERIOD_IS_NOT_VALID],
      404: [K.CWL_SELECTION_NOT_FOUND],
      409: [K.CWL_SELECTION_NOT_CLOSED, K.CWL_SELECTION_CANNOT_REOPEN],
    },
  },
  {
    method: 'PUT',
    path: '/cwl/selection/exclusions/{tag}',
    operationId: 'excludeCwlPlayer',
    tag: 'CWL',
    summary: 'Exclude a player from the CWL line-up',
    description:
      'Excludes a current member of a clan of the alliance from the line-up of the open selection, or of every season until revoked, with an optional reason (excluding again replaces reason and duration). The player stays in the ranking, marked as excluded, and takes no slot.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    params: exclusionPath,
    body: requestPart(excludePlayerSchema, {
      reason: { description: 'Why the player is excluded (at most 200 characters).', example: 'Away for the whole season' },
      untilRevoked: '`true`: excluded from every season until taken back; `false` (default): from the open selection only.',
    }),
    responses: { 200: { description: 'The exclusion.', result: CwlExclusionResult, messages: [K.PLAYER_EXCLUDED] } },
    errors: { 400: [K.PLAYER_TAG_IS_NOT_VALID, K.EXCLUSION_REASON_IS_TOO_LONG], 404: [K.PLAYER_NOT_FOUND] },
  },
  {
    method: 'DELETE',
    path: '/cwl/selection/exclusions/{tag}',
    operationId: 'readmitCwlPlayer',
    tag: 'CWL',
    summary: 'Take a player back into the CWL line-up',
    description: 'Removes the exclusion of a player from the open selection (and the one until revoked); nothing changes if the player was not excluded.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    params: exclusionPath,
    responses: { 200: { description: 'The player is no longer excluded.', result: null, messages: [K.PLAYER_READMITTED] } },
    errors: { 400: [K.PLAYER_TAG_IS_NOT_VALID] },
  },
  {
    method: 'PUT',
    path: '/cwl/selection/placements/{tag}',
    operationId: 'placeCwlPlayer',
    tag: 'CWL',
    summary: 'Force a player into a place of a CWL line-up',
    description:
      'Forces a current member of a clan of the alliance into a place of a line-up of the open selection (starter or reserve of the main or the overflow clan, whatever their town halls), or of every season until revoked, with an optional reason. The ranking gives forced players their place before filling the others (in the order of the ranking, as many as the place has). Replaces an exclusion or another forced place of the player. 400 `CWL_PLACE_NOT_VALID` for a line-up or place the rules do not have (overflow line-up off, no reserves) or an ineligible player; 409 `CWL_PLACE_FULL` when other players are already forced into every slot of that place.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    params: exclusionPath,
    body: requestPart(placePlayerSchema, {
      squad: { description: "Line-up: the main clan's (`main`) or the overflow clan's (`overflow`).", example: 'main' },
      status: { description: 'Starter or reserve.', example: 'starter' },
      reason: { description: 'Why the player is forced there (at most 200 characters).', example: 'Needed for the hardest bases' },
      untilRevoked: '`true`: in every season until taken back; `false` (default): in the open selection only.',
    }),
    responses: { 200: { description: 'The forced place.', result: CwlForcedPlaceResult, messages: [K.PLAYER_PLACED] } },
    errors: {
      400: [K.PLAYER_TAG_IS_NOT_VALID, K.EXCLUSION_REASON_IS_TOO_LONG, K.CWL_PLACE_NOT_VALID],
      404: [K.PLAYER_NOT_FOUND],
      409: [K.CWL_PLACE_FULL],
    },
  },
  {
    method: 'DELETE',
    path: '/cwl/selection/placements/{tag}',
    operationId: 'unplaceCwlPlayer',
    tag: 'CWL',
    summary: 'Let the ranking place a player again',
    description:
      'Removes the forced place (or the exclusion) of a player from the open selection and the one until revoked: the ranking decides their place again. Nothing changes for a player without either.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    params: exclusionPath,
    responses: { 200: { description: 'The ranking places the player again.', result: null, messages: [K.PLAYER_PLACEMENT_REMOVED] } },
    errors: { 400: [K.PLAYER_TAG_IS_NOT_VALID] },
  },
  {
    method: 'GET',
    path: '/cwl/seasons',
    operationId: 'listCwlSeasons',
    tag: 'CWL',
    summary: 'List Clan War League seasons',
    description: 'Saved Clan War League seasons of a clan of the alliance (the main clan by default), most recent first.',
    access: 'clan',
    rateLimit: ApiName.WARS_READ,
    query: withClanQuery(requestPart(listCwlSeasonsQuerySchema, { limit: 'Most seasons returned, 1–36 (default 12).' })),
    responses: { 200: { description: 'Saved seasons.', result: z.array(CwlSeasonSummary) } },
  },
  {
    method: 'GET',
    path: '/cwl/seasons/{season}',
    operationId: 'getCwlSeason',
    tag: 'CWL',
    summary: 'Get a Clan War League season',
    description:
      'The group (8 clans, 7 rounds) and every war of a season of a clan of the alliance (the main clan by default), in the formats of the Clash of Clans API: standings and player statistics stay available after the API forgets the season.',
    access: 'clan',
    rateLimit: ApiName.WARS_READ,
    query: withClanQuery(),
    params: requestPart(z.object({ season: z.string() }), {
      season: { description: 'Season, `YYYY-MM`.', example: '2026-11' },
    }),
    responses: { 200: { description: 'The season.', result: CwlSeasonDetail } },
    errors: { 404: [K.CWL_SEASON_NOT_FOUND] },
  },
  {
    method: 'GET',
    path: '/raids/seasons',
    operationId: 'listRaidSeasons',
    tag: 'Raids',
    summary: 'List Raid Weekends',
    description:
      'Saved Raid Weekends of a clan of the alliance (the main clan by default), most recent first, in the format of `GET /clans/{tag}/capitalraidseasons`, with the members also for past weekends.',
    access: 'clan',
    rateLimit: ApiName.WARS_READ,
    query: withClanQuery(requestPart(listRaidSeasonsQuerySchema, { limit: 'Most weekends returned, 1–52 (default 10).' })),
    responses: { 200: { description: 'Saved weekends.', result: z.array(RaidSeason) } },
  },
  {
    method: 'GET',
    path: '/donations/seasons',
    operationId: 'listDonationSeasons',
    tag: 'Donations',
    summary: 'List donations by season',
    description:
      'Game seasons, most recent first (the one in progress included), with the troops donated by each player as counted by the backend.',
    access: 'clan',
    rateLimit: ApiName.WARS_READ,
    query: requestPart(listDonationSeasonsQuerySchema, { limit: 'Most seasons returned, 1–36 (default 12).' }),
    responses: { 200: { description: 'Seasons with their donations.', result: z.array(DonationSeason) } },
  },
  {
    method: 'GET',
    path: '/legends/seasons/latest',
    operationId: 'getLatestLegendSeason',
    tag: 'Players',
    summary: 'Get the last Legend League season',
    description:
      'The last processed Legend League season with the members of the alliance who ended it among the first 10,000 of the world (the `legendTop` commendation); `null` before the first one.',
    access: 'clan',
    rateLimit: ApiName.WARS_READ,
    responses: { 200: { description: 'The season, or `null`.', result: LatestLegendSeason.nullable() } },
  },
  {
    method: 'GET',
    path: '/commendations/current',
    operationId: 'getCurrentCommendations',
    tag: 'Players',
    summary: 'Get the commendations held now',
    description:
      "The commendations held now by the players of the clans of the alliance: the last completed month, the one-off war medals of the wars ended in it and in the month in progress, the last ended Raid Weekend and Clan War League season of each clan, the game season in progress and the last Legend League season. Read from the awards saved when each period closed.",
    access: 'clan',
    rateLimit: ApiName.WARS_READ,
    responses: { 200: { description: 'The commendations held now.', result: CurrentCommendations } },
  },
  {
    method: 'GET',
    path: '/players/{tag}',
    operationId: 'getPlayer',
    tag: 'Players',
    summary: 'Get a player',
    description:
      'A saved player of the clan (current or former) with the data last read from Clash of Clans and the commendations earned.',
    access: 'clan',
    rateLimit: ApiName.WARS_READ,
    params: requestPart(z.object({ tag: z.string() }), {
      tag: { description: 'Player tag with `#` encoded as `%23`.', example: '%23ABC123' },
    }),
    responses: { 200: { description: 'The player.', result: PlayerRecord } },
    errors: { 404: [K.PLAYER_NOT_FOUND] },
  },
  {
    method: 'GET',
    path: '/clan/records',
    operationId: 'getClanRecords',
    tag: 'Clan',
    summary: 'Get the clan records',
    description:
      'All-time records of the clan: perfect wars, win streak, highest Clan War League, best positions in the country rankings, most Clan Capital trophies. Public: shown on the welcome page.',
    access: 'public',
    rateLimit: ApiName.CLAN_RECORDS,
    responses: { 200: { description: 'The records.', result: ClanRecords } },
  },
];
