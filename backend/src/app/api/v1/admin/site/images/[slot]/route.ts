import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { validate } from '@/lib/validation/parse';
import { parseClanImageForm } from '@/modules/clans/clans.schemas';
import { siteImagePathSchema } from '@/modules/site/site.schemas';
import { deleteSiteImage, setSiteImage } from '@/modules/site/site.service';

/**
 * `PUT /api/v1/admin/site/images/{slot}` (ADMIN only), `multipart/form-data` with `image`: a new
 * picture of the site (its logo, from which the icons are drawn, or the mascots together).
 */
export const PUT = apiHandler<{ slot: string }, unknown, true>(
  { apiName: ApiName.SITE_ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, params }) => {
    const { slot } = validate(siteImagePathSchema, params);
    const image = await parseClanImageForm(request);
    return { result: await setSiteImage(slot, image), messages: [{ key: MessageKey.CLAN_IMAGE_SAVED }] };
  },
);

/** `DELETE /api/v1/admin/site/images/{slot}` (ADMIN only): removes a picture of the site. */
export const DELETE = apiHandler<{ slot: string }, unknown, true>(
  { apiName: ApiName.SITE_ADMIN, roles: [UserRole.ADMIN] },
  async ({ params }) => {
    const { slot } = validate(siteImagePathSchema, params);
    return { result: await deleteSiteImage(slot), messages: [{ key: MessageKey.CLAN_IMAGE_REMOVED }] };
  },
);

export const OPTIONS = preflight;
