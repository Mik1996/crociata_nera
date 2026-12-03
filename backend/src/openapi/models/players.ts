import { z } from 'zod';
import { COMMENDATION_TIERS, COMMENDATION_TYPES } from '@/modules/commendations/commendation-rules';
import { dateTime, model, month, nullableDateTime, tag } from './common';

export const EarnedCommendation = model(
  'EarnedCommendation',
  'A commendation earned by a player. Awarded once per closed period (month, Raid Weekend, CWL season, game season) and frozen: later rule changes do not alter it.',
  z.strictObject({
    id: z.string().describe('Unique id in the catalogue, e.g. `95000003`.'),
    name: z.string().describe('`<type>-<tier>` (e.g. `champion-gold`), the type alone for a one-off commendation (also the name of the medal image).'),
    type: z.enum(COMMENDATION_TYPES as [string, ...string[]]).describe('Kind of commendation.'),
    tier: z.enum(COMMENDATION_TIERS as [string, ...string[]]).nullable().describe('Tier; `null` for a one-off commendation (single medal with its own colour).'),
    quantity: z.number().int().min(1).describe('Times earned.'),
  }),
);

export const PlayerRecord = model(
  'PlayerRecord',
  'A player of the clan (current or former) with the data last read from Clash of Clans and the commendations earned.',
  z.strictObject({
    tag: tag('Player.'),
    name: z.string().describe('In-game name.'),
    role: z.string().nullable().describe('Clan role: `member`, `admin` (elder), `coLeader` or `leader`; `null` when unknown.'),
    townHallLevel: z.number().int().nullable().describe('Town hall level; `null` when unknown.'),
    expLevel: z.number().int().nullable().describe('Experience level; `null` when unknown.'),
    trophies: z.number().int().nullable().describe('Trophies; `null` when unknown.'),
    league: z
      .strictObject({
        id: z.number().int().describe('League id.'),
        name: z.string().describe('League name (English).'),
        iconUrl: z.string().optional().describe('League icon URL.'),
      })
      .nullable()
      .describe('League tier; `null` when unknown.'),
    inClan: z.boolean().describe('`false` once the player has left the clans of the alliance.'),
    lastSeenAt: nullableDateTime('Last time the player was seen in the clan member list.'),
    commendations: z.array(EarnedCommendation).describe('Commendations earned.'),
  }),
);

const record = (description: string) =>
  z
    .strictObject({
      value: z.number().int().describe('Best value.'),
      achievedAt: nullableDateTime('When it was reached; `null` for the records set before the backend tracked them.'),
    })
    .describe(description);

export const ClanRecords = model(
  'ClanRecords',
  'All-time records of the clan. They only improve: the synchronisation saves a value when the Clash of Clans API shows a better one.',
  z.strictObject({
    perfectWars: record('Wars won with every star.'),
    warWinStreak: record('Longest series of consecutive war wins.'),
    cwlLeague: z
      .strictObject({
        id: z.number().int().describe('League id (ids grow with the rank).'),
        name: z.string().describe('League name (English), e.g. `Master League I`.'),
        achievedAt: nullableDateTime('When it was reached; `null` for the record set before the backend tracked it.'),
      })
      .describe('Highest Clan War League reached.'),
    localRank: record("Best position in the clan rankings of the clan's country (1 = first)."),
    localCapitalRank: record("Best position in the Clan Capital rankings of the clan's country."),
    capitalPoints: record('Most Clan Capital trophies.'),
  }),
);

const timeRange = (description: string) =>
  z
    .strictObject({ startTime: dateTime('Start.'), endTime: dateTime('End.') })
    .nullable()
    .describe(description);

export const CurrentCommendations = model(
  'CurrentCommendations',
  "The commendations held now by the players of the clans of the alliance (Crociata Nera, Rossa and d'Oro), read from the awards saved when each period closed, with the period of each kind (the main clan's).",
  z.strictObject({
    month: month('Last completed month (Italian time zone): the month commendations and, with the month in progress, the one-off war medals.'),
    raidWeekend: timeRange('Last ended Raid Weekend with its members (`capitalRaider`); `null` before the first.'),
    cwlSeason: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable().describe('Last ended Clan War League season, `YYYY-MM`; `null` before the first.'),
    cwlDates: timeRange('First battle day and end of the last war of that season; `null` without wars.'),
    donationSeason: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable().describe('Game season in progress, `YYYY-MM` (`donor`); `null` when unknown.'),
    donationDates: timeRange('Start and end of the game season in progress.'),
    legendSeason: z
      .strictObject({ seasonId: z.string().describe('Season id, e.g. `v2-2026-10-26T05:00:00Z`.'), endTime: dateTime('End of the season.') })
      .nullable()
      .describe('Last processed Legend League season (`legendTop`); `null` before the first.'),
    players: z
      .array(
        z
          .strictObject({
            tag: tag('Player.'),
            items: z
              .array(
                z
                  .strictObject({
                    type: z.enum(COMMENDATION_TYPES as [string, ...string[]]).describe('Kind of commendation.'),
                    tier: z.enum(COMMENDATION_TIERS as [string, ...string[]]).nullable().describe('Tier; `null` for a one-off commendation.'),
                  })
                  .describe('A commendation (one per kind, the highest tier).'),
              )
              .describe('Commendations held.'),
            warEnds: z
              .record(z.string(), z.iso.datetime())
              .describe('One-off war commendations: end of the war each one was last earned in, by kind.'),
          })
          .describe('A player with their commendations.'),
      )
      .describe('Players holding at least one commendation.'),
  }),
);
