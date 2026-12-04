import { z } from 'zod';
import { MessageKey } from '@/lib/http/message-key';
import { MAX_SITE_TEXT, SITE_LANGUAGES, SITE_TEXT_KEYS } from './site-texts';
import { MAX_SITE_NAME, MAX_SITE_SHORT_NAME, SITE_IMAGE_SLOTS } from './site.model';

const name = (max: number) =>
  z
    .string({ error: MessageKey.INVALID_FIELD })
    .trim()
    .min(2, { error: MessageKey.INVALID_FIELD })
    .max(max, { error: MessageKey.INVALID_FIELD });

const text = z.string({ error: MessageKey.INVALID_FIELD }).trim().max(MAX_SITE_TEXT, { error: MessageKey.INVALID_FIELD });
/** The rewritten texts of one language, by key (`SITE_TEXT_KEYS`). */
const languageTexts = z.partialRecord(z.enum(SITE_TEXT_KEYS), text);

/** `PATCH /admin/site`: the fields sent change, the others stay. */
export const updateSiteSchema = z.strictObject({
  name: name(MAX_SITE_NAME).optional(),
  shortName: name(MAX_SITE_SHORT_NAME).optional(),
  /** Every rewritten text: replaces the saved ones (an empty text goes back to the translation file). */
  texts: z.partialRecord(z.enum(SITE_LANGUAGES), languageTexts).optional(),
});

/** `{slot}` of `/admin/site/images/{slot}`. */
export const siteImagePathSchema = z.object({ slot: z.enum(SITE_IMAGE_SLOTS, { error: MessageKey.INVALID_FIELD }) });
