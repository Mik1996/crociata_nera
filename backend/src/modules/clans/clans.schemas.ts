import { z } from 'zod';
import { ApiError, throwException } from '@/lib/http/api-error';
import { MessageKey } from '@/lib/http/message-key';
import { playerTagParam } from '@/modules/auth/auth.schemas';
import { MAX_CLAN_IMAGE_BYTES } from './clan-image';
import { CLAN_IMAGE_SLOTS, CLAN_LOOKS, CLAN_SLUG, ClanRole, HEX_COLOR } from './clan.model';

/** Clan tag in a URL path or a body: `ABC123`, `#abc123` or `%23ABC123` → `#ABC123` (same alphabet as players). */
export const clanTag = playerTagParam;

const slug = z
  .string({ error: MessageKey.INVALID_FIELD })
  .trim()
  .toLowerCase()
  .min(2, { error: MessageKey.INVALID_FIELD })
  .max(24, { error: MessageKey.INVALID_FIELD })
  .regex(CLAN_SLUG, { error: MessageKey.INVALID_FIELD });

const color = z.string().trim().toLowerCase().regex(HEX_COLOR, { error: MessageKey.INVALID_FIELD });
const colors = z.strictObject({
  base: color.describe("The clan's own colour, `#rrggbb`."),
  accent: color.describe('Colour of its details, `#rrggbb`.'),
});
const look = z.enum(CLAN_LOOKS, { error: MessageKey.INVALID_FIELD });
const roles = z.array(z.enum(Object.values(ClanRole) as [ClanRole, ...ClanRole[]], { error: MessageKey.INVALID_FIELD })).max(5);

/** A `custom` look needs its two colours. */
const customNeedsColors = (input: { look?: string; colors?: unknown }) => input.look !== 'custom' || !!input.colors;

/** `POST /admin/clans`: a clan to follow. */
export const createClanSchema = z
  .strictObject({ tag: clanTag, slug, look, colors: colors.nullable().optional(), roles: roles.default([]) })
  .refine(customNeedsColors, { error: MessageKey.INVALID_FIELD, path: ['colors'] });
export type CreateClanInput = z.output<typeof createClanSchema>;

/** `PATCH /admin/clans/{tag}`: the fields sent change, the others stay. */
export const updateClanSchema = z.strictObject({
  slug: slug.optional(),
  look: look.optional(),
  colors: colors.nullable().optional(),
  roles: roles.optional(),
});
export type UpdateClanInput = z.output<typeof updateClanSchema>;

/** `PUT /admin/clans/order`: every clan but the main one, in the new order. */
export const reorderClansSchema = z.strictObject({ tags: z.array(clanTag).min(1).max(50) });

/** `GET /admin/clans/lookup?tag=`: a clan of the game, before adding it. */
export const lookupClanQuerySchema = z.object({ tag: clanTag });

/** `{tag}` of the clan routes. */
export const clanTagPathSchema = z.object({ tag: clanTag });

/** `{tag}/images/{slot}`. */
export const clanImagePathSchema = z.object({ tag: clanTag, slot: z.enum(CLAN_IMAGE_SLOTS, { error: MessageKey.INVALID_FIELD }) });

/** Room for the multipart boundaries on top of the picture. */
const FORM_OVERHEAD_BYTES = 16 * 1024;

/**
 * Reads the `multipart/form-data` body of a picture (field `image`). Oversized uploads are refused
 * from `Content-Length` before the body is read (413).
 */
export async function parseClanImageForm(request: Request): Promise<Buffer> {
  const length = Number(request.headers.get('content-length'));
  if (length > MAX_CLAN_IMAGE_BYTES + FORM_OVERHEAD_BYTES) imageTooLarge();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, [{ key: MessageKey.INVALID_FORM_DATA }]);
  }
  const file = form.get('image');
  if (typeof file !== 'object' || file === null || file.size === 0) {
    throw new ApiError(400, [{ key: MessageKey.IMAGE_SHOULD_NOT_BE_EMPTY, field: 'image' }]);
  }
  if (file.size > MAX_CLAN_IMAGE_BYTES) imageTooLarge();
  return Buffer.from(await file.arrayBuffer());
}

function imageTooLarge(): never {
  return throwException(413, [{ key: MessageKey.IMAGE_IS_TOO_LARGE, params: { max: MAX_CLAN_IMAGE_BYTES / 1024 / 1024 }, field: 'image' }]);
}
