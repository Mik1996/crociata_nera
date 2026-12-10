import { z } from 'zod';
import { cocDate } from '@/lib/coc/coc-date';
import { MessageKey } from '@/lib/http/message-key';
import { ANNOUNCEMENT_LANGUAGES } from '../announcements/announcement-texts';
import { ALERT_KINDS } from './alert.model';
import { MAX_RAID_REMINDER_HOURS, MAX_WAR_REMINDER_HOURS } from './alert-settings.service';

/** `PUT /admin/alerts/settings`: what changes, at least one field. */
export const updateAlertSettingsSchema = z
  .object({
    language: z.enum(ANNOUNCEMENT_LANGUAGES, { error: MessageKey.INVALID_FIELD }).optional(),
    warReminderHours: z.number({ error: MessageKey.INVALID_FIELD }).int().min(1).max(MAX_WAR_REMINDER_HOURS).optional(),
    raidReminderHours: z.number({ error: MessageKey.INVALID_FIELD }).int().min(1).max(MAX_RAID_REMINDER_HOURS).optional(),
    switches: z
      .array(
        z.object({
          kind: z.enum(ALERT_KINDS, { error: MessageKey.INVALID_FIELD }).describe('Kind of alert.'),
          clanTag: z
            .string({ error: MessageKey.INVALID_FIELD })
            .regex(/^#[0-9A-Z]{3,15}$/, { error: MessageKey.INVALID_FIELD })
            .describe('Tag of the clan.'),
          enabled: z.boolean({ error: MessageKey.INVALID_FIELD }).describe('The alert goes out for the clan.'),
        }),
      )
      .max(500)
      .optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { error: MessageKey.INVALID_FIELD });

const count = z.number().int().min(0).catch(0).default(0);

const raidMemberSchema = z.object({
  tag: z.string(),
  name: z.string(),
  attacks: count,
  attackLimit: count,
  bonusAttackLimit: count,
  capitalResourcesLooted: count,
});
export type RaidMember = z.output<typeof raidMemberSchema>;

/** An item of `GET /clans/{tag}/capitalraidseasons`, the parts the alerts read. */
export const raidViewSchema = z.object({
  state: z.string(),
  startTime: cocDate,
  endTime: cocDate,
  capitalTotalLoot: count,
  totalAttacks: count,
  enemyDistrictsDestroyed: count,
  offensiveReward: count,
  defensiveReward: count,
  members: z.array(raidMemberSchema).optional(),
  /** The enemy capitals attacked: a raid is completed when every district of the capital fell. */
  attackLog: z
    .array(z.object({ districtCount: count, districtsDestroyed: count }))
    .catch([])
    .default([]),
});
export type RaidView = z.output<typeof raidViewSchema>;

/** `GET /clans/{tag}/currentwar/leaguegroup`, the parts the alerts read. */
export const leagueGroupSchema = z.object({
  state: z.string(),
  season: z.string(),
  clans: z.array(z.object({ tag: z.string(), name: z.string(), clanLevel: z.number().optional() })),
  rounds: z.array(z.object({ warTags: z.array(z.string()) })),
});
export type LeagueGroup = z.output<typeof leagueGroupSchema>;

/** Members of `GET /clans/{tag}`: who can still raid. */
export const clanMembersSchema = z.object({
  members: z.number().int().optional(),
  memberList: z.array(z.object({ tag: z.string(), name: z.string() })).catch([]).default([]),
});

/** `POST /admin/alerts/samples`: the clan whose samples are sent (default: the main clan). */
export const alertSamplesSchema = z.object({
  clanTag: z
    .string({ error: MessageKey.INVALID_FIELD })
    .regex(/^#[0-9A-Z]{3,15}$/, { error: MessageKey.INVALID_FIELD })
    .optional()
    .describe('Tag of an active clan of the alliance; the main clan when left out.'),
});
