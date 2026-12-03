import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody } from '@/lib/validation/parse';
import { updateSiteSchema } from '@/modules/site/site.schemas';
import { updateSiteIdentity } from '@/modules/site/site.service';

/** `PATCH /api/v1/admin/site` `{ name?, shortName? }` (ADMIN only): changes the names of the site. */
export const PATCH = apiHandler<object, unknown, true>(
  { apiName: ApiName.SITE_ADMIN, roles: [UserRole.ADMIN] },
  async ({ request }) => {
    const input = await parseBody(request, updateSiteSchema);
    return { result: await updateSiteIdentity(input), messages: [{ key: MessageKey.SITE_UPDATED }] };
  },
);

export const OPTIONS = preflight;
