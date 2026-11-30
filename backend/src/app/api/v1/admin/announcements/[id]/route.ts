import { UserRole } from '@/lib/auth/user-role';
import { apiHandler } from '@/lib/http/api-handler';
import { ApiName } from '@/lib/http/api-name';
import { preflight } from '@/lib/http/cors';
import { MessageKey } from '@/lib/http/message-key';
import { parseBody, parseQuery } from '@/lib/validation/parse';
import { languageQuerySchema, updateAnnouncementSchema } from '@/modules/announcements/announcements.schemas';
import { getAnnouncement, updateCaption } from '@/modules/announcements/announcements.service';

/**
 * `GET /api/v1/admin/announcements/{id}?lang=` (ADMIN only): a whole announcement, with its caption
 * (generated ones in `lang`) and how many pictures it has.
 */
export const GET = apiHandler<{ id: string }, unknown, true>(
  { apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, params }) => ({
    result: await getAnnouncement(params.id, parseQuery(request, languageQuerySchema).lang),
  }),
);

/**
 * `PATCH /api/v1/admin/announcements/{id}` `{ caption }` (ADMIN only): changes the caption of a draft
 * (`null`: back to the generated one).
 */
export const PATCH = apiHandler<{ id: string }, unknown, true>(
  { apiName: ApiName.ADMIN, roles: [UserRole.ADMIN] },
  async ({ request, params }) => {
    const { lang } = parseQuery(request, languageQuerySchema);
    const { caption } = await parseBody(request, updateAnnouncementSchema);
    return { result: await updateCaption(params.id, caption, lang), messages: [{ key: MessageKey.ANNOUNCEMENT_UPDATED }] };
  },
);

export const OPTIONS = preflight;
