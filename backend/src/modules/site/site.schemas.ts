import { z } from 'zod';
import { MessageKey } from '@/lib/http/message-key';
import { MAX_SITE_NAME, MAX_SITE_SHORT_NAME, SITE_IMAGE_SLOTS } from './site.model';

const name = (max: number) =>
  z
    .string({ error: MessageKey.INVALID_FIELD })
    .trim()
    .min(2, { error: MessageKey.INVALID_FIELD })
    .max(max, { error: MessageKey.INVALID_FIELD });

/** `PATCH /admin/site`: the fields sent change, the others stay. */
export const updateSiteSchema = z.strictObject({
  name: name(MAX_SITE_NAME).optional(),
  shortName: name(MAX_SITE_SHORT_NAME).optional(),
});

/** `{slot}` of `/admin/site/images/{slot}`. */
export const siteImagePathSchema = z.object({ slot: z.enum(SITE_IMAGE_SLOTS, { error: MessageKey.INVALID_FIELD }) });
