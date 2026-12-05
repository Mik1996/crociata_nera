import { z } from 'zod';
import { MessageKey } from '@/lib/http/message-key';
import { playerTag } from '@/modules/auth/auth.schemas';
import { MONTH_REGEX } from '@/modules/wars/history.service';
import {
  CLAN_ROLES,
  GRADED_BONUS_COMMENDATIONS,
  GradedBonusCommendation,
  LEAGUE_BAND_KEYS,
  LeagueBand,
  LINEUP_STARTERS,
  MAX_LINEUP_PLAYERS,
  MAX_TOWN_HALL_LEVEL,
  maxScore,
  SelectionRules,
  SINGLE_BONUS_COMMENDATIONS,
  SingleBonusCommendation,
} from './cwl-selection.config';

/** Most reserves of a line-up picked by hand: every member of the three clans of the alliance. */
const MAX_RESERVES = 150;

export const MAX_EXCLUSION_REASON_LENGTH = 200;

/** `PUT /cwl/selection/exclusions/{tag}`: why the player is excluded (optional), and for how long. */
export const excludePlayerSchema = z.object({
  reason: z
    .string({ error: MessageKey.EXCLUSION_REASON_IS_TOO_LONG })
    .trim()
    .max(MAX_EXCLUSION_REASON_LENGTH, { error: MessageKey.EXCLUSION_REASON_IS_TOO_LONG })
    .nullish()
    .transform((value) => value || null),
  untilRevoked: z.boolean().optional().default(false),
});

const season = z.string().regex(MONTH_REGEX, { error: MessageKey.PERIOD_IS_NOT_VALID });

/** `GET /cwl/selection?season=2026-12` (and its players): the open selection when left out. */
export const selectionQuerySchema = z.object({ season: season.optional() });

/** `POST /cwl/selection/{season}/close|reopen`. */
export const selectionPathSchema = z.object({ season });

const lineupTags = (max: number) =>
  z
    .array(z.string({ error: MessageKey.PLAYER_TAG_IS_NOT_VALID }).pipe(playerTag), { error: MessageKey.CWL_LINEUP_NOT_VALID })
    .max(max, { error: MessageKey.CWL_LINEUP_NOT_VALID });

/**
 * `POST /cwl/selection/{season}/close`: the line-up picked by hand (starters and reserves among the
 * eligible players, the others to the bench); left out or `null`, the ranking's.
 */
export const closeSelectionSchema = z.object({
  lineup: z
    .object(
      {
        starters: lineupTags(Math.max(...LINEUP_STARTERS)).describe('Tags of the starters: as many as the starters of the rules (15 or 30).'),
        reserves: lineupTags(MAX_RESERVES).describe('Tags of the reserves, as many as wanted (none too).'),
      },
      { error: MessageKey.CWL_LINEUP_NOT_VALID },
    )
    .nullish()
    .transform((value) => value ?? null),
});

// --- rules of the ranking ----------------------------------------------------

/** Limits of the values of the rules: wide enough for any sensible choice, never absurd. */
export const RULE_LIMITS = {
  points: { min: 0, max: 100 },
  share: { min: 0, max: 100 },
  league: { min: -20, max: 20 },
  /** A CWL has 7 league wars: one attack each. */
  cwlAttacks: { min: 0, max: 7 },
  warAttacks: { min: 0, max: 60 },
  /** A regular war has 2 attacks per player. */
  attacksPerWar: { min: 0, max: 2 },
  windowDays: { min: 7, max: 365 },
  maxCount: { min: 1, max: 20 },
  newcomerDays: { min: 1, max: 60 },
  /** Starters and reserves together: at most the members of a clan. */
  reserves: { min: 0, max: MAX_LINEUP_PLAYERS - Math.min(...LINEUP_STARTERS) },
} as const;

const int = (limits: { min: number; max: number }) =>
  z.number({ error: MessageKey.INVALID_FIELD }).int({ error: MessageKey.INVALID_FIELD }).min(limits.min).max(limits.max);
const points = int(RULE_LIMITS.points);
const share = int(RULE_LIMITS.share);

const gradedBonus = z.strictObject({ bronze: points, silver: points, gold: points, maxCount: int(RULE_LIMITS.maxCount) });
const singleBonus = z.strictObject({ points, maxCount: int(RULE_LIMITS.maxCount) });

const commendations = z.strictObject({
  ...Object.fromEntries(GRADED_BONUS_COMMENDATIONS.map((type) => [type, gradedBonus])),
  ...Object.fromEntries(SINGLE_BONUS_COMMENDATIONS.map((type) => [type, singleBonus])),
} as Record<GradedBonusCommendation, typeof gradedBonus> & Record<SingleBonusCommendation, typeof singleBonus>);

const league = z.strictObject(
  Object.fromEntries(LEAGUE_BAND_KEYS.map((band) => [band, int(RULE_LIMITS.league)])) as Record<LeagueBand, ReturnType<typeof int>>,
);

/**
 * `PUT /cwl/selection/rules` and `POST /cwl/selection/rules/preview`: the settings of the selection
 * (line-up size and ranking rules). Valid only with at least one town hall picked, at most
 * {@link MAX_LINEUP_PLAYERS} starters and reserves, and when the most points a player can get add up to 100.
 */
export const selectionRulesSchema = z
  .strictObject({
    lineup: z
      .strictObject({
        starters: z.union([z.literal(LINEUP_STARTERS[0]), z.literal(LINEUP_STARTERS[1])], { error: MessageKey.CWL_LINEUP_SIZE_NOT_VALID }),
        reserves: int(RULE_LIMITS.reserves),
      })
      .refine((l) => l.starters + l.reserves <= MAX_LINEUP_PLAYERS, {
        error: MessageKey.CWL_RULES_TOO_MANY_RESERVES,
        path: ['reserves'],
      }),
    eligibility: z.strictObject({
      townHalls: z
        .array(int({ min: 1, max: MAX_TOWN_HALL_LEVEL }), { error: MessageKey.CWL_RULES_TOWN_HALL_REQUIRED })
        .min(1, { error: MessageKey.CWL_RULES_TOWN_HALL_REQUIRED })
        .max(MAX_TOWN_HALL_LEVEL)
        .transform((levels) => [...new Set(levels)].sort((a, b) => a - b)),
      minWarAttacks: int(RULE_LIMITS.attacksPerWar),
      warPreferenceIn: z.boolean(),
      maxCwlMissedAttacks: int(RULE_LIMITS.cwlAttacks).nullable(),
    }),
    attackQuality: z.strictObject({ starsShare: share }),
    cwl: z.strictObject({
      allAttacks: points,
      striker: z.strictObject({ bronze: points, silver: points, gold: points }),
      performance: points,
      fullConfidenceAttacks: int(RULE_LIMITS.cwlAttacks),
    }),
    commendations,
    war: z.strictObject({
      points,
      windowDays: int(RULE_LIMITS.windowDays),
      qualityShare: share,
      fullConfidenceAttacks: int(RULE_LIMITS.warAttacks),
    }),
    heroes: z.strictObject({ points, levelsShare: share }),
    townHall: z.strictObject({ points }),
    league,
    penalties: z
      .strictObject({
        missedAttack: points,
        missedAttacksMax: points,
        newcomer: points,
        newcomerDays: int(RULE_LIMITS.newcomerDays),
        newcomerRoles: z.array(z.enum(CLAN_ROLES)).transform((roles) => [...new Set(roles)]),
      })
      .refine((p) => p.missedAttacksMax >= p.missedAttack, {
        error: MessageKey.CWL_RULES_PENALTY_CAP_TOO_LOW,
        path: ['missedAttacksMax'],
      }),
  })
  .refine((rules) => maxScore(rules) === 100, { error: MessageKey.CWL_RULES_TOTAL_NOT_100 }) satisfies z.ZodType<SelectionRules>;

/** `PUT /cwl/selection/rules`: the rules, and whether they are the originals put back. */
export const saveRulesSchema = z.strictObject({
  rules: selectionRulesSchema,
  restoredDefaults: z.boolean().optional().default(false),
});

/** `POST /cwl/selection/rules/preview`: the rules to try on the open selection. */
export const previewRulesSchema = z.strictObject({ rules: selectionRulesSchema });
