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
  lineupSizeSchema,
  saveRulesSchema,
  selectionQuerySchema,
} from '@/modules/cwl/cwl-selection.schemas';
import { CwlExclusionResult, CwlRankingPreview, CwlSelection, CwlSelectionRules, CwlSelectionRulesState, CwlSelectionView } from '../models/selection';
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
      'The selection of a season (the open one by default): one per CWL season, open (live ranking, administrators and the leader of the main clan exclude players) until one of them closes it or the CWL of its season starts, then frozen; closing it opens the next season. Current members of every clan of the alliance ranked to pick the Clan War League line-up (on equal score: higher town hall, then higher league, then higher role): 15 or 30 starters and 3 or 5 reserves among the eligible players (not excluded, meeting the eligibility of the rules). The score (0–100) follows the rules set by administrators and the leader of the main clan (`rules`, see `GET /cwl/selection/rules`): last CWL, other commendations, regular wars, heroes, town hall, league, minus the penalties. Excluded players keep their place and take no slot.',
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
      'Closes the open selection: its ranking is frozen as it is now, a draft of the line-up announcement is prepared (when that kind is on) and the selection of the next season opens. The body is optional: with a `lineup`, the given players become the starters and reserves and the other eligible players go to the bench (ranks and scores do not change; each moved player keeps the ranking\'s place in `automaticStatus`); reopening the selection drops these changes with the frozen ranking. The backend closes it by itself when the CWL of the season starts.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    params: seasonPath,
    body: requestPart(closeSelectionSchema, {
      lineup: {
        description:
          'The line-up picked by hand: `starters` (as many as the size picked for the selection, 15 or 30: see `lineup-size`) and `reserves` (any number, none too), player tags among the eligible players of the ranking (not excluded, town hall high enough), each once. The closed selection\'s `reserves` become the number picked. Left out or `null`: the ranking\'s.',
        example: { starters: ['#2PP', '#8QJ0'], reserves: ['#9YL2'] },
      },
    }),
    responses: { 200: { description: 'The closed selection.', result: CwlSelection, messages: [K.CWL_SELECTION_CLOSED] } },
    errors: { 400: [K.PERIOD_IS_NOT_VALID, K.PLAYER_TAG_IS_NOT_VALID, K.CWL_LINEUP_NOT_VALID], 404: [K.CWL_SELECTION_NOT_FOUND], 409: [K.CWL_SELECTION_NOT_OPEN] },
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
      'Saves the rules: the open selection follows them at once, closed ones keep theirs. Valid only with at least one town hall picked, a cap of the missed-attack penalty not below the penalty of one attack, and when the most points a player can get add up to exactly 100 (CWL commendations with the best tier of Guerriero/Campione/Leggenda, CWL performance, other commendations, regular wars, heroes, town hall when two or more are picked, best league). A save that changes nothing leaves no trace in the history.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    body: requestPart(z.object({ rules: CwlSelectionRules, restoredDefaults: saveRulesSchema.shape.restoredDefaults }), {
      rules: { description: 'The rules (see the `CwlSelectionRules` model).' },
      restoredDefaults: { description: '`true` when the rules are the originals put back ("Restore the originals"): marked so in the history.', example: false },
    }),
    responses: { 200: { description: 'The rules saved, with their history.', result: CwlSelectionRulesState, messages: [K.CWL_RULES_SAVED] } },
    errors: { 400: [K.CWL_RULES_TOTAL_NOT_100, K.CWL_RULES_TOWN_HALL_REQUIRED, K.CWL_RULES_PENALTY_CAP_TOO_LOW] },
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
    errors: { 400: [K.CWL_RULES_TOTAL_NOT_100, K.CWL_RULES_TOWN_HALL_REQUIRED, K.CWL_RULES_PENALTY_CAP_TOO_LOW] },
  },
  {
    method: 'PUT',
    path: '/cwl/selection/{season}/lineup-size',
    operationId: 'setCwlLineupSize',
    tag: 'CWL',
    summary: 'Pick the size of the CWL line-up',
    description:
      'Picks the size of the line-up of the open selection: 15 starters and 3 reserves, or 30 starters and 5 reserves (the sizes of a CWL war). The ranking follows at once (`starters`, `reserves` and each player\'s `status`); the selections of the next seasons start with the same size.',
    access: 'chief',
    rateLimit: ApiName.ADMIN,
    params: seasonPath,
    body: requestPart(lineupSizeSchema, {
      starters: { description: 'Starters of the line-up: `15` (3 reserves) or `30` (5 reserves).', example: 30 },
    }),
    responses: { 200: { description: 'The selection with its new size.', result: CwlSelection, messages: [K.CWL_LINEUP_SIZE_CHANGED] } },
    errors: { 400: [K.PERIOD_IS_NOT_VALID, K.CWL_LINEUP_SIZE_NOT_VALID], 404: [K.CWL_SELECTION_NOT_FOUND], 409: [K.CWL_SELECTION_NOT_OPEN] },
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
