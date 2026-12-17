import { z } from 'zod';
import { MessageKey } from '@/lib/http/message-key';
import { AUTOMATIC_KINDS } from './announcement.model';
import { ANNOUNCEMENT_CAPTION_LIMIT, captionLength } from './announcement-caption';
import { ANNOUNCEMENT_LANGUAGES, DEFAULT_ANNOUNCEMENT_LANGUAGE } from './announcement-texts';
import { allianceClanTags } from '@/lib/coc/alliance-clans';
import { WAR_CALL_TYPES } from './announcement-data';

/** `?lang=`: language of the captions and pictures (the post goes out in it); Italian by default. */
export const languageQuerySchema = z.object({
  lang: z.enum(ANNOUNCEMENT_LANGUAGES, { error: MessageKey.INVALID_FIELD }).default(DEFAULT_ANNOUNCEMENT_LANGUAGE),
});

/** Path parameter `{page}` of a picture: 1 to 10 (Telegram groups at most 10 pictures). */
export const imageParamsSchema = z.object({
  id: z.string(),
  page: z
    .string()
    .regex(/^([1-9]|10)$/, { error: MessageKey.INVALID_FIELD })
    .transform(Number),
});

/** New caption of a draft (`**text**` is bold); `null` goes back to the generated one. */
export const updateAnnouncementSchema = z.object({
  caption: z
    .string({ error: MessageKey.INVALID_FIELD })
    .trim()
    .min(1, { error: MessageKey.INVALID_FIELD })
    .refine((caption) => captionLength(caption) <= ANNOUNCEMENT_CAPTION_LIMIT, { error: MessageKey.CAPTION_IS_TOO_LONG })
    .nullable(),
});

/** Kinds of announcement turned on or off (the ones left out stay as they are). */
export const updateAnnouncementSettingsSchema = z.object({
  kinds: z
    .array(
      z.object({
        kind: z.enum(AUTOMATIC_KINDS, { error: MessageKey.INVALID_FIELD }).describe('Kind of announcement.'),
        enabled: z.boolean({ error: MessageKey.INVALID_FIELD }).describe('`true`: drafts of the kind are prepared.'),
        autoPublish: z
          .array(
            z.object({
              clanTag: z
                .string({ error: MessageKey.INVALID_FIELD })
                .regex(/^#[0-9A-Z]{3,15}$/, { error: MessageKey.INVALID_FIELD })
                .describe('Tag of the clan.'),
              language: z
                .enum(ANNOUNCEMENT_LANGUAGES, { error: MessageKey.INVALID_FIELD })
                .nullable()
                .describe('The new drafts of the clan publish by themselves in this language; `null`: they wait for an administrator.'),
            }),
            { error: MessageKey.INVALID_FIELD },
          )
          .max(50, { error: MessageKey.INVALID_FIELD })
          .optional()
          .describe('Automatic publication of the kind for the clans to change; those left out stay as they are.'),
      }),
      { error: MessageKey.INVALID_FIELD },
    )
    .min(1, { error: MessageKey.INVALID_FIELD }),
});

/** Most drafts discarded in one request. */
export const MAX_DISCARDED_AT_ONCE = 100;

/** Drafts to discard together. */
export const discardAnnouncementsSchema = z.object({
  ids: z
    .array(z.string({ error: MessageKey.INVALID_FIELD }).max(64, { error: MessageKey.INVALID_FIELD }), { error: MessageKey.INVALID_FIELD })
    .min(1, { error: MessageKey.INVALID_FIELD })
    .max(MAX_DISCARDED_AT_ONCE, { error: MessageKey.INVALID_FIELD }),
});

/** Longest words of an administrator in a war call (the caption adds title, day, time and hashtags). */
export const WAR_CALL_MESSAGE_LIMIT = 700;
/** Longest opponent name (a clan name of the game is at most 15 characters; room for a note). */
export const WAR_CALL_OPPONENT_LIMIT = 50;

/** An instant with its offset (`2026-12-06T20:00:00.000Z`), as a `Date`. */
const instant = z.iso.datetime({ offset: true, error: MessageKey.INVALID_FIELD }).transform((value) => new Date(value));

/** Optional text: trimmed, empty or missing becomes `null`. */
const optionalText = (max: number, tooLong: MessageKey) =>
  z
    .string({ error: MessageKey.INVALID_FIELD })
    .trim()
    .refine((text) => captionLength(text) <= max, { error: tooLong })
    .nullish()
    .transform((text) => text || null);

/** What an administrator writes in a war call. */
export const warCallSchema = z.object({
  clanTag: z.string({ error: MessageKey.INVALID_FIELD }).refine((tag) => allianceClanTags().includes(tag), MessageKey.INVALID_FIELD),
  startsAt: instant,
  warType: z.enum(WAR_CALL_TYPES, { error: MessageKey.INVALID_FIELD }).default('regular'),
  opponent: optionalText(WAR_CALL_OPPONENT_LIMIT, MessageKey.INVALID_FIELD),
  message: optionalText(WAR_CALL_MESSAGE_LIMIT, MessageKey.CAPTION_IS_TOO_LONG),
});
export type WarCallInput = z.output<typeof warCallSchema>;

/** A new war call: its fields, the buttons, and optionally when it publishes by itself. */
export const createWarCallSchema = warCallSchema.extend({
  rsvpButtons: z.boolean({ error: MessageKey.INVALID_FIELD }).default(false),
  scheduledAt: instant.nullish().transform((at) => at ?? null),
});

/** When a draft publishes by itself; `null`: by hand only. */
export const scheduleAnnouncementSchema = z.object({
  at: instant.nullable(),
});

/** The "I'm in / I'm out" buttons of a war call on or off. */
export const rsvpButtonsSchema = z.object({
  enabled: z.boolean({ error: MessageKey.INVALID_FIELD }),
});
