import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { validate } from '@/lib/validation/parse';
import { clanImagePathSchema, parseClanImageForm } from '@/modules/clans/clans.schemas';
import { deleteClanImage, setClanImage } from '@/modules/clans/clans.service';

/**
 * `PUT /api/v1/admin/clans/{tag}/images/{slot}` (ADMIN only), `multipart/form-data` with `image`: a new
 * picture of a clan (crest or a pose of its mascot), checked and re-encoded as WebP.
 */
export const PUT = apiHandler<{ tag: string; slot: string }, unknown, true>(
  { apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, params }) => {
    const { tag, slot } = validate(clanImagePathSchema, params);
    const image = await parseClanImageForm(request);
    return { result: await setClanImage(tag, slot, image), messages: [{ key: MessageKey.CLAN_IMAGE_SAVED }] };
  },
);

/** `DELETE /api/v1/admin/clans/{tag}/images/{slot}` (ADMIN only): removes a picture of a clan. */
export const DELETE = apiHandler<{ tag: string; slot: string }, unknown, true>(
  { apiName: ApiName.CLANS_ADMIN, roles: [UserRole.ADMIN] },
  async ({ params }) => {
    const { tag, slot } = validate(clanImagePathSchema, params);
    return { result: await deleteClanImage(tag, slot), messages: [{ key: MessageKey.CLAN_IMAGE_REMOVED }] };
  },
);

export const OPTIONS = preflight;
